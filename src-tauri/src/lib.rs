//! Atlas: a read-only dashboard for the Agentic workspace. This file is the Tauri command layer;
//! every command runs its work off the UI thread and returns data or an error string.

mod actions;
mod apps;
mod builds;
mod docs;
mod git;
mod markdown;
mod model;
mod scan;
mod sessions;
mod settings;
mod stack;
mod theme;
mod workspace;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::window::Color;
use tauri::{Emitter, Manager, State, Theme, WindowEvent};

use model::{ActivityCommit, CommitDiff, ProjectDetail, TextDiff, WorkspaceSummary};
use sessions::Sessions;
use settings::Settings;
use theme::{ThemedApp, Themes};

struct AppState {
    settings_path: PathBuf,
    settings: Mutex<Settings>,
}

impl AppState {
    fn root(&self) -> Result<PathBuf, String> {
        let configured = self.settings.lock().map_err(|e| e.to_string())?.workspace_root.clone();
        workspace::locate(Some(configured.as_str()).filter(|s| !s.is_empty()))
    }
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn workspace_summary(state: State<'_, AppState>) -> Result<WorkspaceSummary, String> {
    let root = state.root()?;
    blocking(move || Ok(scan::workspace_summary(&root))).await
}

#[tauri::command]
async fn project_detail(state: State<'_, AppState>, id: String) -> Result<ProjectDetail, String> {
    let root = state.root()?;
    blocking(move || scan::detail(&root, &id)).await
}

#[tauri::command]
async fn commit_diff(state: State<'_, AppState>, id: String, hash: String) -> Result<CommitDiff, String> {
    let root = state.root()?;
    blocking(move || {
        let dir = workspace::project_dir(&root, &id)?;
        git::commit_diff(&dir, &hash).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
async fn file_diff(
    state: State<'_, AppState>,
    id: String,
    path: String,
    untracked: bool,
) -> Result<TextDiff, String> {
    let root = state.root()?;
    blocking(move || {
        let dir = workspace::project_dir(&root, &id)?;
        if path.split(['/', '\\']).any(|p| p == "..") || std::path::Path::new(&path).is_absolute() {
            return Err("path outside the project".into());
        }
        git::file_diff(&dir, &path, untracked).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
async fn read_doc(state: State<'_, AppState>, id: String, path: String) -> Result<String, String> {
    let root = state.root()?;
    blocking(move || {
        let dir = workspace::project_dir(&root, &id)?;
        if !path.to_lowercase().ends_with(".md") {
            return Err("only Markdown documents can be read".into());
        }
        let file = workspace::inside(&dir, &path)?;
        docs::read_text(&file).ok_or_else(|| format!("{path} could not be read"))
    })
    .await
}

#[tauri::command]
async fn activity(state: State<'_, AppState>) -> Result<Vec<ActivityCommit>, String> {
    let root = state.root()?;
    blocking(move || Ok(scan::activity(&root))).await
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    Ok(state.settings.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
fn save_settings(state: State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    let root = settings.workspace_root.trim();
    if !root.is_empty() && !workspace::is_root(std::path::Path::new(root)) {
        return Err(format!("{root} is not an Agentic workspace (no PROJECTS.md and Templates folder)"));
    }
    settings::save(&state.settings_path, &settings)?;
    *state.settings.lock().map_err(|e| e.to_string())? = settings.clone();
    Ok(settings)
}

#[tauri::command]
fn workspace_root(state: State<'_, AppState>) -> Result<String, String> {
    state.root().map(|p| p.to_string_lossy().into_owned())
}

/// Opens a project's folder in Explorer, VS Code or a terminal.
#[tauri::command]
fn open_project(state: State<'_, AppState>, id: String, with: String) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    match with.as_str() {
        "folder" => actions::open_path(&dir),
        "editor" => actions::open_in_editor(&dir),
        "terminal" => actions::open_terminal(&dir),
        _ => Err(format!("unknown target {with}")),
    }
}

/// Opens or reveals a project file (documents) in its default application.
#[tauri::command]
fn open_file(state: State<'_, AppState>, id: String, path: String, reveal: bool) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    let file = workspace::inside(&dir, &path)?;
    if reveal { actions::reveal(&file) } else { actions::open_path(&file) }
}

/// The project's folder, if every command is listed in its `AGENTS.md` or package scripts.
fn allowed_dir(state: &AppState, id: &str, commands: &[String]) -> Result<PathBuf, String> {
    let dir = workspace::project_dir(&state.root()?, id)?;
    if commands.is_empty() {
        return Err("No command to run.".into());
    }
    let allowed = scan::allowed_commands(&dir);
    if let Some(c) = commands.iter().find(|c| !allowed.contains(c)) {
        return Err(format!("{c} is not listed in the project's AGENTS.md or package scripts."));
    }
    Ok(dir)
}

/// Runs commands listed in the project's `AGENTS.md` or package scripts, in order, in one new
/// terminal: one command, or the steps of a sequence such as "build, then serve".
#[tauri::command]
fn run_command(state: State<'_, AppState>, id: String, commands: Vec<String>) -> Result<(), String> {
    let dir = allowed_dir(&state, &id, &commands)?;
    // The last step is the one that keeps running (the app), so it names the window.
    let title = format!(
        "{} | {}",
        dir.file_name().unwrap_or_default().to_string_lossy(),
        commands.last().map_or("", |c| c)
    );
    actions::run_in_terminal(&dir, &commands, &title)
}

/// Runs commands as `run_command` does, but in Atlas's own terminal panel. `session` is the name the
/// panel uses for it from then on.
#[tauri::command]
fn session_start(
    state: State<'_, AppState>,
    sessions: State<'_, Sessions>,
    id: String,
    commands: Vec<String>,
    session: String,
    size: (u16, u16),
    out: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let dir = allowed_dir(&state, &id, &commands)?;
    sessions.start(&session, &dir, &actions::session_script(&commands), size, out)
}

#[tauri::command]
fn session_write(sessions: State<'_, Sessions>, session: String, data: String) -> Result<(), String> {
    sessions.write(&session, &data)
}

#[tauri::command]
fn session_resize(sessions: State<'_, Sessions>, session: String, size: (u16, u16)) {
    sessions.resize(&session, size.0, size.1);
}

#[tauri::command]
fn session_stop(sessions: State<'_, Sessions>, session: String) -> Result<(), String> {
    sessions.stop(&session)
}

/// Ends a session's shell and everything in it.
#[tauri::command]
fn session_close(sessions: State<'_, Sessions>, session: String) {
    sessions.close(&session);
}

#[tauri::command]
async fn app_statuses(targets: Vec<apps::Target>) -> Result<Vec<apps::Status>, String> {
    blocking(move || Ok(apps::statuses(&targets))).await
}

/// The icons and names of these projects, in order.
#[tauri::command]
async fn app_looks(state: State<'_, AppState>, ids: Vec<String>) -> Result<Vec<apps::Look>, String> {
    let root = state.root()?;
    blocking(move || ids.iter().map(|id| Ok(apps::look(&workspace::project_dir(&root, id)?))).collect()).await
}

/// Shows, closes the window of, or quits one of the project's main builds. Showing one that has no
/// window starts it, which also brings back an app that waits in the notification area.
#[tauri::command]
async fn app_action(
    state: State<'_, AppState>,
    id: String,
    path: String,
    title: Option<String>,
    action: String,
) -> Result<(), String> {
    let root = state.root()?;
    blocking(move || {
        let dir = workspace::project_dir(&root, &id)?;
        let build = builds::discover(&dir).into_iter().find(|b| b.path == path).ok_or("unknown build")?;
        let exe = PathBuf::from(build.target.as_deref().unwrap_or(&build.path));
        let target = apps::Target { exe, title };
        match action.as_str() {
            "show" if apps::focus(&target) => Ok(()),
            "show" => start_build(&build),
            "close" => {
                apps::close_windows(&target);
                Ok(())
            }
            "quit" => apps::quit(&target),
            _ => Err(format!("unknown action {action}")),
        }
    })
    .await
}

/// Starts one of the project's discovered builds.
#[tauri::command]
fn launch_build(state: State<'_, AppState>, id: String, path: String) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    let build = builds::discover(&dir).into_iter().find(|b| b.path == path).ok_or("unknown build")?;
    start_build(&build)
}

fn start_build(build: &model::Build) -> Result<(), String> {
    if build.kind == "shortcut" && !build.exists {
        return Err("The shortcut's target does not exist; build the project first.".into());
    }
    if build.kind == "apk" {
        return Err("An Android package cannot run on Windows; install it on a device.".into());
    }
    if build.console {
        return Err("This is a command-line program; run it from a terminal.".into());
    }
    actions::open_path(std::path::Path::new(&build.path))
}

/// Opens the project's remote repository in the browser.
#[tauri::command]
fn open_remote(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    let out = git::run(&dir, &["remote", "-v"]).map_err(|e| e.to_string())?;
    let url = out
        .lines()
        .filter_map(|l| l.split('\t').nth(1).and_then(|s| s.split_whitespace().next()))
        .find_map(git::web_url)
        .ok_or("no web address for this remote")?;
    actions::open_url(&url)
}

/// Opens a web address from a document in the default browser.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    actions::open_url(&url)
}

/// Every app whose look can be set here: the projects with a `theme-kit.json`, and Atlas.
#[tauri::command]
async fn themed_apps(
    state: State<'_, AppState>,
    themes: State<'_, Arc<Themes>>,
) -> Result<Vec<ThemedApp>, String> {
    let (root, themes) = (state.root().ok(), themes.inner().clone());
    blocking(move || Ok(themes.list(root.as_deref()))).await
}

/// One operation of the Appearance panel. `app` must be one `themed_apps` found.
#[tauri::command]
async fn app_theme(
    themes: State<'_, Arc<Themes>>,
    app: String,
    op: String,
    args: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let themes = themes.inner().clone();
    blocking(move || themes.handle(&app, &op, &args)).await
}

/// What of Atlas's look the page cannot set itself: the window's own background, seen while it is resized,
/// and its zoom.
fn follow_look(app: &tauri::AppHandle) {
    let (Some(window), Some(themes)) = (app.get_webview_window("main"), app.try_state::<Arc<Themes>>())
    else {
        return;
    };
    let dark = window.theme().map_or_else(|_| theme::system_dark(), |t| t == Theme::Dark);
    let (r, g, b) = theme::background(themes.own(), dark);
    let _ = window.set_background_color(Some(Color(r, g, b, 255)));
    let _ = window.set_zoom(theme_kit::service::zoom(themes.own()));
}

/// Where Atlas keeps its settings, and the folder that stands in for every app's own appearance
/// folder. `ATLAS_CONFIG_DIR` (trial runs) moves both, and a debug build never uses the real ones.
fn data_dirs(app: &tauri::App) -> tauri::Result<(PathBuf, Option<PathBuf>)> {
    if let Some(dir) = std::env::var_os("ATLAS_CONFIG_DIR").filter(|d| !d.is_empty()).map(PathBuf::from) {
        return Ok((dir.clone(), Some(dir.join("appearance"))));
    }
    let dir = app.path().app_config_dir()?;
    let appearance = cfg!(debug_assertions).then(|| dir.join("appearance"));
    Ok((dir, appearance))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .manage(Sessions::default())
        .setup(|app| {
            let (dir, appearance) = data_dirs(app)?;
            let settings_path = dir.join("settings.json");
            let settings = settings::load(&settings_path);
            app.manage(AppState { settings_path, settings: Mutex::new(settings) });
            let handle = app.handle().clone();
            let themes = Themes::open(appearance, move |app, version| {
                let _ = handle.emit("theme-version", serde_json::json!({ "app": app, "version": version }));
                if handle.try_state::<Arc<Themes>>().is_some_and(|t| t.own().app() == app) {
                    follow_look(&handle);
                }
            })?;
            let (r, g, b) = theme::background(themes.own(), theme::system_dark());
            let first_paint = theme::first_paint(themes.own());
            app.manage(Arc::new(themes));
            // Made here because the configuration file cannot allow reading the clipboard, which
            // pasting with a right click in the terminal needs.
            let window = &app.config().app.windows[0];
            tauri::WebviewWindowBuilder::from_config(app.handle(), window)?
                .enable_clipboard_access()
                .background_color(Color(r, g, b, 255))
                .initialization_script(first_paint)
                .build()?;
            follow_look(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::ThemeChanged(_) = event {
                follow_look(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            workspace_summary,
            project_detail,
            commit_diff,
            file_diff,
            read_doc,
            activity,
            get_settings,
            save_settings,
            workspace_root,
            open_project,
            open_file,
            run_command,
            launch_build,
            session_start,
            session_write,
            session_resize,
            session_stop,
            session_close,
            app_statuses,
            app_looks,
            app_action,
            open_remote,
            open_url,
            themed_apps,
            app_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Atlas");
}
