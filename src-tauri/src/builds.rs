//! Build artifacts: root `.lnk` shortcuts and executables in the top level of the release and
//! debug output folders.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::model::Build;

/// Modification time as Unix seconds.
pub fn mtime(path: &Path) -> Option<i64> {
    let m = fs::metadata(path).ok()?.modified().ok()?;
    Some(m.duration_since(UNIX_EPOCH).ok()?.as_secs() as i64)
}

fn u16_at(b: &[u8], o: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(o..o + 2)?.try_into().ok()?) as usize)
}

fn u32_at(b: &[u8], o: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(o..o + 4)?.try_into().ok()?) as usize)
}

fn ansi_z(b: &[u8], o: usize) -> Option<String> {
    let rest = b.get(o..)?;
    let end = rest.iter().position(|&c| c == 0)?;
    Some(String::from_utf8_lossy(&rest[..end]).into_owned())
}

fn utf16_z(b: &[u8], o: usize) -> Option<String> {
    let rest = b.get(o..)?;
    let units: Vec<u16> = rest
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .take_while(|&u| u != 0)
        .collect();
    Some(String::from_utf16_lossy(&units))
}

/// Resolves the local target of a Windows shell link (MS-SHLLINK): the LinkInfo local base path
/// plus common path suffix, else the relative path from StringData resolved against the link's
/// folder. Returns `None` for links without a local target.
pub fn parse_lnk(bytes: &[u8], link_dir: &Path) -> Option<PathBuf> {
    if u32_at(bytes, 0)? != 0x4C {
        return None;
    }
    let flags = u32_at(bytes, 0x14)?;
    let unicode = flags & 0x80 != 0;
    let mut off = 0x4C;
    if flags & 0x1 != 0 {
        off += 2 + u16_at(bytes, off)?;
    }
    let mut local: Option<String> = None;
    if flags & 0x2 != 0 {
        let li = off;
        let size = u32_at(bytes, li)?;
        let header = u32_at(bytes, li + 4)?;
        let li_flags = u32_at(bytes, li + 8)?;
        if li_flags & 0x1 != 0 {
            let base = if header >= 0x24 {
                let o = u32_at(bytes, li + 28)?;
                if o != 0 { utf16_z(bytes, li + o) } else { None }
            } else {
                None
            }
            .or_else(|| ansi_z(bytes, li + u32_at(bytes, li + 16)?));
            let suffix = if header >= 0x24 {
                let o = u32_at(bytes, li + 32)?;
                if o != 0 { utf16_z(bytes, li + o) } else { None }
            } else {
                None
            }
            .or_else(|| ansi_z(bytes, li + u32_at(bytes, li + 24)?))
            .unwrap_or_default();
            if let Some(base) = base.filter(|b| !b.is_empty()) {
                local = Some(if suffix.is_empty() {
                    base
                } else if base.ends_with('\\') {
                    format!("{base}{suffix}")
                } else {
                    format!("{base}\\{suffix}")
                });
            }
        }
        off = li + size;
    }
    if let Some(p) = local {
        return Some(PathBuf::from(p));
    }
    // StringData: NAME_STRING (0x4) then RELATIVE_PATH (0x8).
    let read_string = |off: &mut usize| -> Option<String> {
        let count = u16_at(bytes, *off)?;
        let start = *off + 2;
        let len = if unicode { count * 2 } else { count };
        let raw = bytes.get(start..start + len)?;
        *off = start + len;
        Some(if unicode {
            let units: Vec<u16> =
                raw.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            String::from_utf16_lossy(&units)
        } else {
            String::from_utf8_lossy(raw).into_owned()
        })
    };
    if flags & 0x4 != 0 {
        read_string(&mut off)?;
    }
    if flags & 0x8 != 0 {
        let rel = read_string(&mut off)?;
        return Some(link_dir.join(rel));
    }
    None
}

fn build_of(kind: &str, path: &Path) -> Option<Build> {
    let meta = fs::metadata(path).ok()?;
    Some(Build {
        kind: kind.into(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        path: path.to_string_lossy().into_owned(),
        target: None,
        exists: true,
        modified: mtime(path),
        size: Some(meta.len()),
    })
}

fn files_with_ext(dir: &Path, ext: &str) -> Vec<PathBuf> {
    let Ok(rd) = fs::read_dir(dir) else { return vec![] };
    let mut v: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case(ext)))
        .collect();
    v.sort();
    v
}

/// All builds of a project.
pub fn discover(project: &Path) -> Vec<Build> {
    let mut out = Vec::new();
    for lnk in files_with_ext(project, "lnk") {
        let target = fs::read(&lnk).ok().and_then(|b| parse_lnk(&b, project));
        let name = lnk.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let (exists, modified, size) = match &target {
            Some(t) => (t.is_file(), mtime(t), fs::metadata(t).ok().map(|m| m.len())),
            None => (false, None, None),
        };
        out.push(Build {
            kind: "shortcut".into(),
            name,
            path: lnk.to_string_lossy().into_owned(),
            target: target.map(|t| t.to_string_lossy().into_owned()),
            exists,
            modified,
            size,
        });
    }
    for base in ["target", "src-tauri/target"] {
        for (kind, sub) in [("release", "release"), ("debug", "debug")] {
            for exe in files_with_ext(&project.join(base).join(sub), "exe") {
                if let Some(b) = build_of(kind, &exe) {
                    out.push(b);
                }
            }
        }
    }
    for (kind, sub) in [("apk", "app/build/outputs/apk/release"), ("apk", "app/build/outputs/apk/debug")] {
        for apk in files_with_ext(&project.join(sub), "apk") {
            if let Some(b) = build_of(kind, &apk) {
                out.push(b);
            }
        }
    }
    out
}

/// The newest release artifact time: shortcut targets and release executables.
pub fn newest_release(builds: &[Build]) -> Option<i64> {
    builds.iter().filter(|b| b.kind == "shortcut" || b.kind == "release").filter_map(|b| b.modified).max()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_shell_link_fixture() {
        let bytes = include_bytes!("../tests/fixtures/notepad.lnk");
        let target = parse_lnk(bytes, Path::new("C:\\x")).unwrap();
        assert_eq!(target.to_string_lossy().to_lowercase(), "c:\\windows\\system32\\notepad.exe");
    }

    #[test]
    fn rejects_garbage() {
        assert!(parse_lnk(b"not a link", Path::new(".")).is_none());
        assert!(parse_lnk(&[0x4C, 0, 0, 0], Path::new(".")).is_none());
    }

    #[test]
    fn discovers_top_level_executables_only() {
        let tmp = tempfile::tempdir().unwrap();
        let rel = tmp.path().join("target/release");
        fs::create_dir_all(rel.join("deps")).unwrap();
        fs::write(rel.join("app.exe"), b"x").unwrap();
        fs::write(rel.join("deps/inner.exe"), b"x").unwrap();
        fs::copy(
            concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/notepad.lnk"),
            tmp.path().join("App.lnk"),
        )
        .unwrap();
        let b = discover(tmp.path());
        let names: Vec<_> = b.iter().map(|b| (b.kind.as_str(), b.name.as_str())).collect();
        assert_eq!(names, vec![("shortcut", "App"), ("release", "app.exe")]);
        assert!(b[0].target.as_ref().unwrap().to_lowercase().ends_with("notepad.exe"));
        assert!(newest_release(&b).is_some());
    }
}
