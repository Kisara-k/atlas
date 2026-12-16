//! Atlas: a read-only dashboard for the Agentic workspace. This file is the Tauri command layer;
//! every command runs its work off the UI thread and returns data or an error string.

mod actions;
mod builds;
mod docs;
mod git;
mod markdown;
mod model;
mod scan;
mod settings;
mod stack;
mod workspace;

use std::path::PathBuf;
use std::sync::Mutex;

use tauri::{Manager, State};

use model::{ActivityCommit, CommitDiff, ProjectDetail, TextDiff, WorkspaceSummary};
use settings::Settings;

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

/// Runs commands listed in the project's `AGENTS.md` or package scripts, in order, in one new
/// terminal: one command, or the steps of a sequence such as "build, then serve".
#[tauri::command]
fn run_command(state: State<'_, AppState>, id: String, commands: Vec<String>) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    let Some(last) = commands.last() else { return Err("No command to run.".into()) };
    let allowed = scan::allowed_commands(&dir);
    if let Some(c) = commands.iter().find(|c| !allowed.contains(c)) {
        return Err(format!("{c} is not listed in the project's AGENTS.md or package scripts."));
    }
    // The last step is the one that keeps running (the app), so it names the window.
    let title = format!("{} | {}", dir.file_name().unwrap_or_default().to_string_lossy(), last);
    actions::run_in_terminal(&dir, &commands, &title)
}

/// Starts one of the project's discovered builds.
#[tauri::command]
fn launch_build(state: State<'_, AppState>, id: String, path: String) -> Result<(), String> {
    let dir = workspace::project_dir(&state.root()?, &id)?;
    let build = builds::discover(&dir).into_iter().find(|b| b.path == path).ok_or("unknown build")?;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let settings_path = dir.join("settings.json");
            let settings = settings::load(&settings_path);
            app.manage(AppState { settings_path, settings: Mutex::new(settings) });
            Ok(())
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
            open_remote,
            open_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Atlas");
}
