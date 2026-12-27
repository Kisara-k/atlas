//! How Atlas and the workspace's other apps look (theme-kit). A project takes part when its root has a
//! `theme-kit.json`; its settings are read and written where the app itself keeps them, never in the
//! project. Every change, made here, in the app or by hand, is reported to `on_change`.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use serde::Serialize;
use serde_json::Value;
use theme_kit::app::{MANIFEST, Manifest};
use theme_kit::{Store, service, watch};

use crate::workspace;

/// Atlas's own manifest, so that it has its look without a workspace too.
const OWN: &str = include_str!("../../theme-kit.json");

/// One app of the Appearance page. `app` and `state` are missing when its manifest cannot be used.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemedApp {
    pub app: Option<String>,
    /// The project it belongs to; none for Atlas when its own project is not in the workspace.
    pub project: Option<String>,
    pub state: Option<Value>,
    pub error: Option<String>,
}

struct Found {
    project: Option<String>,
    manifest: String,
    store: Result<Arc<Store>, String>,
}

#[derive(Default)]
struct Watched {
    apps: Vec<Found>,
    _watcher: Option<watch::Watcher>,
}

type OnChange = dyn Fn(&str, &str) + Send + Sync;

pub struct Themes {
    /// Holds `apps\<app>` and `presets` in place of the real folders (development and trial runs).
    root: Option<PathBuf>,
    own: Arc<Store>,
    watched: Mutex<Watched>,
    on_change: Arc<OnChange>,
}

impl Themes {
    /// `on_change` gets an app and the version of its look now, on a background thread.
    pub fn open(
        root: Option<PathBuf>,
        on_change: impl Fn(&str, &str) + Send + Sync + 'static,
    ) -> Result<Themes, String> {
        let own = Arc::new(open_store(root.as_deref(), OWN)?);
        let themes = Themes { root, own, watched: Mutex::default(), on_change: Arc::new(on_change) };
        themes.detect(None);
        Ok(themes)
    }

    /// Atlas's own look.
    pub fn own(&self) -> &Store {
        &self.own
    }

    /// Finds the apps again and watches them, if any manifest came, went or changed.
    fn detect(&self, workspace: Option<&Path>) {
        let entries = workspace.map(workspace::discover).unwrap_or_default();
        let mut found: Vec<(Option<String>, String)> = entries
            .into_iter()
            .filter(|e| e.exists)
            .filter_map(|e| Some((Some(e.id), fs::read_to_string(e.path.join(MANIFEST)).ok()?)))
            .collect();
        if !found.iter().any(|(_, text)| self.is_own(text)) {
            found.push((None, OWN.into()));
        }

        let mut watched = self.watched.lock().unwrap_or_else(PoisonError::into_inner);
        if watched.apps.iter().map(|f| (&f.project, &f.manifest)).eq(found.iter().map(|(p, m)| (p, m))) {
            return;
        }
        let mut apps: Vec<Found> = Vec::new();
        for (project, manifest) in found {
            let store = if self.is_own(&manifest) {
                Ok(self.own.clone())
            } else {
                open_store(self.root.as_deref(), &manifest).map(Arc::new)
            };
            // Two folders of one app (a second checkout) share its settings; the first stands for both.
            let same = |f: &Found, s: &Store| {
                f.store.as_ref().is_ok_and(|other| other.app().eq_ignore_ascii_case(s.app()))
            };
            let store = store.and_then(|s| match apps.iter().find(|f| same(f, &s)) {
                Some(first) => {
                    Err(format!("Shares its appearance with {}", first.project.as_deref().unwrap_or("Atlas")))
                }
                None => Ok(s),
            });
            apps.push(Found { project, manifest, store });
        }
        let stores: Vec<Arc<Store>> = apps.iter().filter_map(|f| f.store.as_ref().ok().cloned()).collect();
        let names: Vec<String> = stores.iter().map(|s| s.app().to_string()).collect();
        let on_change = self.on_change.clone();
        // Without a watcher the pages still read again whenever the window gets the focus.
        let watcher = watch::start(stores, move |i, version| on_change(&names[i], version)).ok();
        *watched = Watched { apps, _watcher: watcher };
    }

    fn is_own(&self, manifest: &str) -> bool {
        Manifest::parse(manifest).is_ok_and(|m| m.app == self.own.app())
    }

    /// Every app with a `theme-kit.json`, Atlas included.
    pub fn list(&self, workspace: Option<&Path>) -> Vec<ThemedApp> {
        self.detect(workspace);
        let watched = self.watched.lock().unwrap_or_else(PoisonError::into_inner);
        let describe = |f: &Found| ThemedApp {
            project: f.project.clone(),
            app: f.store.as_ref().ok().map(|s| s.app().to_string()),
            state: f.store.as_ref().ok().map(|s| service::state(s)),
            error: f.store.as_ref().err().cloned(),
        };
        watched.apps.iter().map(describe).collect()
    }

    /// Runs one operation of the settings panel for one of the apps found.
    pub fn handle(&self, app: &str, op: &str, args: &Value) -> Result<Value, String> {
        let store = {
            let watched = self.watched.lock().unwrap_or_else(PoisonError::into_inner);
            let mut stores = watched.apps.iter().filter_map(|f| f.store.as_ref().ok());
            stores.find(|s| s.app() == app).cloned()
        };
        let store = store.ok_or_else(|| format!("{app} is not an app with a {MANIFEST}"))?;
        service::handle(&store, op, args).map_err(|e| e.to_string())
    }
}

fn open_store(root: Option<&Path>, manifest: &str) -> Result<Store, String> {
    let store = match root {
        None => Store::from_manifest(manifest),
        Some(root) => Manifest::parse(manifest).and_then(|m| {
            let presets = std::env::var_os("AGENTIC_PRESETS_DIR").filter(|v| !v.is_empty());
            let presets = presets.map_or_else(|| root.join("presets"), PathBuf::from);
            Store::with_dirs(manifest, root.join("apps").join(&m.app), presets)
        }),
    };
    store.map_err(|e| e.to_string())
}

/// Puts the look on the page before anything of it is drawn, so no other color flashes first.
pub fn first_paint(store: &Store) -> String {
    let service::Css { css, version } = service::css(store);
    let quoted = |s: &str| Value::from(s).to_string();
    format!(
        "(() => {{
  const put = () => {{
    const root = document.documentElement;
    if (!root) return false;
    const style = document.createElement('style');
    style.id = 'theme-kit-css';
    style.dataset.version = {};
    style.textContent = {};
    (document.head ?? root).append(style);
    root.dataset.theme = getComputedStyle(root).getPropertyValue('--t-mode').trim() === 'light' ? 'light' : 'dark';
    return true;
  }};
  if (!put()) new MutationObserver((_, seen) => put() && seen.disconnect()).observe(document, {{ childList: true }});
}})();",
        quoted(&version),
        quoted(&css)
    )
}

/// The window's background behind the page, as red, green and blue.
pub fn background(store: &Store, system_dark: bool) -> (u8, u8, u8) {
    let hex = service::background(store, system_dark);
    let part = |i: usize| hex.get(i..i + 2).and_then(|h| u8::from_str_radix(h, 16).ok()).unwrap_or(0);
    (part(1), part(3), part(5))
}

/// Whether Windows shows apps dark, read before there is a window to ask.
#[cfg(windows)]
pub fn system_dark() -> bool {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW};
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let key = wide(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
    let name = wide("AppsUseLightTheme");
    let (mut light, mut size) = (1u32, 4u32);
    // SAFETY: both names end in a zero, and `light` has the four bytes `size` says.
    let read = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            name.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&raw mut light).cast(),
            &mut size,
        )
    };
    read == 0 && light == 0
}

#[cfg(not(windows))]
pub fn system_dark() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    const ALPHA: &str = r##"{"app": "alpha-app", "defaults": {"accent": "#5b9cf5", "mode": "light"}}"##;

    #[test]
    fn apps_are_found_changed_and_watched_without_touching_projects() {
        let tmp = tempfile::tempdir().unwrap();
        let (ws, data) = (tmp.path().join("ws"), tmp.path().join("data"));
        for dir in ["Templates", "Apps/alpha", "Apps/alpha-copy", "Apps/broken", "Apps/plain"] {
            fs::create_dir_all(ws.join(dir)).unwrap();
        }
        fs::write(ws.join("PROJECTS.md"), "").unwrap();
        fs::write(ws.join("Apps/alpha").join(MANIFEST), ALPHA).unwrap();
        fs::write(ws.join("Apps/alpha-copy").join(MANIFEST), ALPHA).unwrap();
        fs::write(ws.join("Apps/broken").join(MANIFEST), r#"{"app": "../escape"}"#).unwrap();

        let (send, changes) = channel();
        let send = Mutex::new(send);
        let themes = Themes::open(Some(data.clone()), move |app, version| {
            let _ = send.lock().unwrap().send((app.to_string(), version.to_string()));
        })
        .unwrap();
        assert!(themes.handle("alpha-app", "state", &Value::Null).is_err(), "not found yet");

        let list = themes.list(Some(&ws));
        let seen: Vec<_> = list.iter().map(|a| (a.project.as_deref(), a.app.as_deref())).collect();
        assert_eq!(
            seen,
            [
                (Some("Apps/alpha"), Some("alpha-app")),
                (Some("Apps/alpha-copy"), None),
                (Some("Apps/broken"), None),
                (None, Some("dev.local.atlas")),
            ]
        );
        assert!(list[1].error.is_some() && list[2].error.is_some());
        assert_eq!(list[0].state.as_ref().unwrap()["settings"]["mode"], "light");
        let zoomed = |i: usize| list[i].state.as_ref().unwrap()["zoom_available"] == true;
        assert!(!zoomed(0) && zoomed(3), "Zoom is offered only where the app's manifest says so");

        // Shown with its defaults until something changes.
        let file = data.join("apps/alpha-app/appearance.toml");
        assert!(!file.exists());
        for bad in ["plain", "../alpha-app", "", "Apps/alpha"] {
            assert!(themes.handle(bad, "patch", &json!({"settings": {"radius": 3}})).is_err(), "{bad}");
        }
        let state = themes.handle("alpha-app", "patch", &json!({"settings": {"radius": 3}})).unwrap();
        assert!(file.exists());
        let wait = Duration::from_secs(10);
        assert_eq!(
            changes.recv_timeout(wait).unwrap(),
            ("alpha-app".into(), state["version"].as_str().unwrap().into())
        );

        // The app itself changes its look.
        let app = Store::with_dirs(ALPHA, data.join("apps/alpha-app"), data.join("presets")).unwrap();
        app.patch(&json!({"settings": {"mode": "dark"}})).unwrap();
        assert_eq!(changes.recv_timeout(wait).unwrap().0, "alpha-app");
        assert_eq!(themes.handle("alpha-app", "state", &Value::Null).unwrap()["settings"]["mode"], "dark");

        let files = fs::read_dir(ws.join("Apps/alpha")).unwrap().count();
        assert_eq!(files, 1, "a project is never written to");
    }

    #[test]
    fn first_paint_carries_the_version_and_the_background_is_dark() {
        let tmp = tempfile::tempdir().unwrap();
        let themes = Themes::open(Some(tmp.path().into()), |_, _| {}).unwrap();
        let version = service::css(themes.own()).version;
        assert!(first_paint(themes.own()).contains(&version));
        let (r, g, b) = background(themes.own(), false);
        assert!(r.max(g).max(b) < 60, "Atlas starts dark whatever Windows says");
    }

    /// Writes the colors the browser sample shows: `cargo test --lib write_sample_themes -- --ignored`.
    #[test]
    #[ignore = "writes src/core/sample-themes.json"]
    fn write_sample_themes() {
        let tmp = tempfile::tempdir().unwrap();
        let store = open_store(Some(tmp.path()), OWN).unwrap();
        let mut looks = serde_json::Map::new();
        let mut add = |id: &str| {
            let settings = store.state().values;
            store.patch(&json!({"settings": {"mode": "system", "transparency": "system"}})).unwrap();
            let (out, ..) = store.render(true);
            let mut colors = serde_json::Map::new();
            for v in &out.variants {
                let name = format!("{} {} {}", v.mode.name(), v.level.name(), v.material.name());
                let of = v.colors().map(|(role, c)| (role.to_string(), json!(c.hex()))).collect();
                colors.insert(name, Value::Object(of));
            }
            looks.insert(id.into(), json!({"settings": settings, "colors": colors}));
        };
        add("atlas");
        for preset in ["glass-green", "graphite", "tempo"] {
            store.apply(Some(preset), false).unwrap();
            add(preset);
        }
        let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/core/sample-themes.json");
        fs::write(file, serde_json::to_string(&looks).unwrap() + "\n").unwrap();
    }
}
