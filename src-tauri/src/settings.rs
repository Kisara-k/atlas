//! Atlas's own settings, stored as JSON in the app config folder. Never written into projects.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Workspace root override; empty means automatic.
    pub workspace_root: String,
    /// Pinned project ids.
    pub pins: Vec<String>,
    /// Personal tags per project id.
    pub tags: BTreeMap<String, Vec<String>>,
    /// Display names per project id, shown instead of the folder name.
    pub aliases: BTreeMap<String, String>,
    /// Front-end view state (filters, sort, panel sizes), opaque to the back end.
    pub ui: serde_json::Value,
}

/// Loads settings; a missing file gives defaults, a corrupt one is kept as `.bak` and replaced.
pub fn load(path: &Path) -> Settings {
    let Ok(text) = fs::read_to_string(path) else { return Settings::default() };
    match serde_json::from_str(&text) {
        Ok(s) => s,
        Err(_) => {
            let _ = fs::copy(path, path.with_extension("json.bak"));
            Settings::default()
        }
    }
}

/// Writes settings atomically (temporary file, then rename).
pub fn save(path: &Path, settings: &Settings) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_corrupt_file() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("settings.json");
        assert_eq!(load(&p), Settings::default());
        let mut s = Settings { pins: vec!["Apps/a".into()], ..Default::default() };
        s.tags.insert("Apps/a".into(), vec!["daily".into()]);
        s.aliases.insert("Apps/a".into(), "Alpha".into());
        save(&p, &s).unwrap();
        assert_eq!(load(&p), s);
        fs::write(&p, "{broken").unwrap();
        assert_eq!(load(&p), Settings::default());
        assert!(tmp.path().join("settings.json.bak").exists());
    }

    #[test]
    fn older_file_without_aliases_loads() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("settings.json");
        fs::write(&p, r#"{"pins":["Apps/a"],"tags":{}}"#).unwrap();
        let s = load(&p);
        assert_eq!(s.pins, vec!["Apps/a".to_string()]);
        assert!(s.aliases.is_empty());
    }
}
