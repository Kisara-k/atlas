//! Stack tags detected from manifest files.

use std::path::Path;

use crate::docs::read_text;

fn has_dep(json: &serde_json::Value, name: &str) -> bool {
    ["dependencies", "devDependencies"].iter().any(|k| json.get(k).and_then(|d| d.get(name)).is_some())
}

/// Tags such as `Tauri`, `React`, `Rust`, `Python`, ordered roughly from framework to language.
pub fn detect(project: &Path) -> Vec<String> {
    let mut tags: Vec<&str> = Vec::new();
    let add = |t: &'static str, tags: &mut Vec<&str>| {
        if !tags.contains(&t) {
            tags.push(t);
        }
    };
    if project.join("src-tauri").is_dir() {
        add("Tauri", &mut tags);
    }
    for dir in ["", "frontend", "web"] {
        let p = if dir.is_empty() {
            project.join("package.json")
        } else {
            project.join(dir).join("package.json")
        };
        let Some(text) = read_text(&p) else { continue };
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        if has_dep(&json, "@tauri-apps/api") {
            add("Tauri", &mut tags);
        }
        for (dep, tag) in [
            ("react", "React"),
            ("vue", "Vue"),
            ("svelte", "Svelte"),
            ("next", "Next.js"),
            ("electron", "Electron"),
        ] {
            if has_dep(&json, dep) {
                add(tag, &mut tags);
            }
        }
        if has_dep(&json, "typescript") {
            add("TypeScript", &mut tags);
        }
    }
    let cargo = [project.join("Cargo.toml"), project.join("src-tauri/Cargo.toml")];
    if cargo.iter().any(|p| p.is_file()) {
        let text: String = cargo.iter().filter_map(|p| read_text(p)).collect();
        if text.contains("slint") {
            add("Slint", &mut tags);
        }
        add("Rust", &mut tags);
    }
    if let Some(py) = read_text(&project.join("pyproject.toml")) {
        let low = py.to_lowercase();
        if low.contains("fastapi") {
            add("FastAPI", &mut tags);
        }
        if low.contains("claude-agent-sdk") || low.contains("claude_agent_sdk") {
            add("Agent SDK", &mut tags);
        }
        add("Python", &mut tags);
    } else if std::fs::read_dir(project)
        .map(|rd| rd.flatten().any(|e| e.path().extension().is_some_and(|x| x == "py")))
        .unwrap_or(false)
    {
        add("Python", &mut tags);
    }
    if project.join("uv.lock").is_file() {
        add("uv", &mut tags);
    }
    let gradle = ["build.gradle.kts", "settings.gradle.kts", "build.gradle"];
    if gradle.iter().any(|g| project.join(g).is_file()) {
        let text = read_text(&project.join("build.gradle.kts")).unwrap_or_default()
            + &read_text(&project.join("app/build.gradle.kts")).unwrap_or_default();
        if text.contains("android") || project.join("app/src/main/AndroidManifest.xml").is_file() {
            add("Android", &mut tags);
        }
        add("Kotlin", &mut tags);
    }
    if project.join("go.mod").is_file() {
        add("Go", &mut tags);
    }
    tags.into_iter().map(String::from).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn tauri_react_rust() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path();
        fs::create_dir(p.join("src-tauri")).unwrap();
        fs::write(p.join("src-tauri/Cargo.toml"), "[package]\nname='x'").unwrap();
        fs::write(
            p.join("package.json"),
            r#"{"dependencies":{"react":"19"},"devDependencies":{"typescript":"6"}}"#,
        )
        .unwrap();
        assert_eq!(detect(p), vec!["Tauri", "React", "TypeScript", "Rust"]);
    }

    #[test]
    fn python_uv_and_empty() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(detect(tmp.path()).is_empty());
        fs::write(tmp.path().join("pyproject.toml"), "dependencies = [\"fastapi\"]").unwrap();
        fs::write(tmp.path().join("uv.lock"), "").unwrap();
        assert_eq!(detect(tmp.path()), vec!["FastAPI", "Python", "uv"]);
    }
}
