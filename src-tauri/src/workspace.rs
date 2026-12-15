//! The workspace: its root, category folders and the `PROJECTS.md` index.

use std::fs;
use std::path::{Path, PathBuf};

use crate::docs::read_text;
use crate::markdown::tables;
use crate::model::IndexRow;

/// Category folders that hold projects, in display order.
pub const CATEGORIES: &[&str] =
    &["Apps", "Games", "Experiments", "Services", "Generators", "Standalone", "Archive"];

/// Categories whose projects must have a row in `PROJECTS.md` (Standalone never does).
pub fn indexed(category: &str) -> bool {
    category != "Standalone"
}

/// True when `dir` looks like the workspace root.
pub fn is_root(dir: &Path) -> bool {
    dir.join("PROJECTS.md").is_file() && dir.join("Templates").is_dir()
}

/// Finds the workspace root: the configured one, `AGENTIC_WORKSPACE`, or an ancestor of the
/// executable or the current folder.
pub fn locate(configured: Option<&str>) -> Result<PathBuf, String> {
    if let Some(c) = configured.filter(|c| !c.trim().is_empty()) {
        let p = PathBuf::from(c.trim());
        return if is_root(&p) {
            Ok(p)
        } else {
            Err(format!("{c} is not an Agentic workspace (no PROJECTS.md and Templates folder)"))
        };
    }
    if let Ok(env) = std::env::var("AGENTIC_WORKSPACE") {
        let p = PathBuf::from(env);
        if is_root(&p) {
            return Ok(p);
        }
    }
    let starts = [std::env::current_exe().ok(), std::env::current_dir().ok()];
    for start in starts.into_iter().flatten() {
        for dir in start.ancestors() {
            if is_root(dir) {
                return Ok(dir.to_path_buf());
            }
        }
    }
    Err("Workspace not found. Set its folder in Settings or the AGENTIC_WORKSPACE variable.".into())
}

/// Normalizes a workspace-relative path for comparison: forward slashes, no trailing slash,
/// lowercase.
pub fn norm(path: &str) -> String {
    path.trim().trim_matches('`').replace('\\', "/").trim_end_matches('/').to_lowercase()
}

/// Parses the `PROJECTS.md` table.
pub fn parse_index(text: &str) -> Vec<IndexRow> {
    let mut out = Vec::new();
    for table in tables(text) {
        for row in table {
            let get =
                |k: &str| row.get(k).map(|s| s.trim_matches('`').trim().to_string()).unwrap_or_default();
            let path = get("path");
            if path.is_empty() {
                continue;
            }
            out.push(IndexRow {
                name: get("project"),
                category: get("category"),
                path,
                template: get("template"),
                status: get("status"),
                notes: get("notes"),
            });
        }
    }
    out
}

/// A project folder or an index row, before scanning.
#[derive(Debug, Clone)]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub category: String,
    pub path: PathBuf,
    pub exists: bool,
    pub index: Option<IndexRow>,
}

/// Lists project folders under the category folders and joins them with the index rows by path.
/// Rows without a folder are returned with `exists == false`.
pub fn discover(root: &Path) -> Vec<Entry> {
    let rows = read_text(&root.join("PROJECTS.md")).map(|t| parse_index(&t)).unwrap_or_default();
    let mut out = Vec::new();
    for cat in CATEGORIES {
        let Ok(rd) = fs::read_dir(root.join(cat)) else { continue };
        let mut dirs: Vec<_> = rd.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).collect();
        dirs.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
        for d in dirs {
            let name = d.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                continue;
            }
            let id = format!("{cat}/{name}");
            let index = rows.iter().find(|r| norm(&r.path) == norm(&id)).cloned();
            out.push(Entry { id, name, category: cat.to_string(), path: d.path(), exists: true, index });
        }
    }
    for row in &rows {
        if !out.iter().any(|e| norm(&e.id) == norm(&row.path)) {
            let id = row.path.replace('\\', "/").trim_end_matches('/').to_string();
            let category = id.split('/').next().unwrap_or_default().to_string();
            out.push(Entry {
                name: if row.name.is_empty() { id.clone() } else { row.name.clone() },
                path: root.join(&id),
                id,
                category,
                exists: false,
                index: Some(row.clone()),
            });
        }
    }
    out
}

/// Resolves a project id (`Category/name`) to its folder, refusing anything that is not a direct
/// child of a category folder.
pub fn project_dir(root: &Path, id: &str) -> Result<PathBuf, String> {
    let mut parts = id.split('/');
    let (Some(cat), Some(name), None) = (parts.next(), parts.next(), parts.next()) else {
        return Err(format!("not a project id: {id}"));
    };
    if !CATEGORIES.contains(&cat) || name.is_empty() || name == "." || name == ".." || name.contains('\\') {
        return Err(format!("not a project id: {id}"));
    }
    let dir = root.join(cat).join(name);
    if !dir.is_dir() {
        return Err(format!("project folder not found: {id}"));
    }
    Ok(dir)
}

/// Resolves a project-relative file path and checks it stays inside the project.
pub fn inside(project: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel.split(['/', '\\']).any(|p| p == "..") || Path::new(rel).is_absolute() || rel.contains(':') {
        return Err("path outside the project".into());
    }
    let p = project.join(rel);
    let canon = p.canonicalize().map_err(|e| format!("{rel}: {e}"))?;
    let base = project.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(&base) {
        return Err("path outside the project".into());
    }
    Ok(canon)
}

#[cfg(test)]
mod tests {
    use super::*;

    const INDEX: &str = "# Projects\n\n| Project | Category | Path | Template | Status | Notes |\n|---|---|---|---|---|---|\n| alpha | Apps | Apps/alpha | extended | active | First |\n| gone | Apps | Apps/gone | basic | paused | Missing |\n\nStatus: `active`\n";

    pub fn fixture() -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        let r = tmp.path();
        fs::write(r.join("PROJECTS.md"), INDEX).unwrap();
        fs::create_dir_all(r.join("Templates")).unwrap();
        for d in ["Apps/alpha", "Apps/beta", "Generators/forge", "Standalone/solo", "Experiments/.hidden"] {
            fs::create_dir_all(r.join(d)).unwrap();
        }
        fs::write(r.join("Apps/notes.md"), "a file, not a project").unwrap();
        tmp
    }

    #[test]
    fn index_rows() {
        let rows = parse_index(INDEX);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].status, "active");
        assert_eq!(rows[1].notes, "Missing");
    }

    #[test]
    fn discover_joins_folders_and_rows() {
        let tmp = fixture();
        let e = discover(tmp.path());
        let ids: Vec<_> = e.iter().map(|e| (e.id.as_str(), e.exists, e.index.is_some())).collect();
        assert_eq!(
            ids,
            vec![
                ("Apps/alpha", true, true),
                ("Apps/beta", true, false),
                ("Generators/forge", true, false),
                ("Standalone/solo", true, false),
                ("Apps/gone", false, true)
            ]
        );
        assert!(locate(Some(tmp.path().to_str().unwrap())).is_ok());
        assert!(locate(Some(tmp.path().join("Apps").to_str().unwrap())).is_err());
    }

    #[test]
    fn project_ids_are_checked() {
        let tmp = fixture();
        let r = tmp.path();
        assert!(project_dir(r, "Apps/alpha").is_ok());
        for bad in ["Apps/../Apps/alpha", "Apps", "Templates/x", "Apps/alpha/src", "Apps/..", "Apps/missing"]
        {
            assert!(project_dir(r, bad).is_err(), "{bad}");
        }
        let p = project_dir(r, "Apps/alpha").unwrap();
        fs::write(p.join("README.md"), "x").unwrap();
        assert!(inside(&p, "README.md").is_ok());
        assert!(inside(&p, "../beta").is_err());
        assert!(inside(&p, "C:/Windows/win.ini").is_err());
    }
}
