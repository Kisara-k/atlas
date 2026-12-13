//! Small, lenient Markdown helpers: front matter, `##` sections, first paragraph, tables.
//! They work on the workspace's own documents and never fail: missing parts come back empty.

use std::collections::BTreeMap;

use crate::model::Section;

/// Normalizes line endings and strips a UTF-8 byte order mark.
pub fn normalize(text: &str) -> String {
    text.trim_start_matches('\u{feff}').replace("\r\n", "\n")
}

/// Splits `---` front matter from the body. Values are kept as written (lists stay `[a, b]`).
pub fn front_matter(text: &str) -> (BTreeMap<String, String>, &str) {
    let mut map = BTreeMap::new();
    let Some(rest) = text.strip_prefix("---\n") else {
        return (map, text);
    };
    let Some(end) = rest.find("\n---") else {
        return (map, text);
    };
    for line in rest[..end].lines() {
        if let Some((key, value)) = line.split_once(':') {
            let key = key.trim();
            if !key.is_empty() && !key.starts_with(' ') && !key.starts_with('#') {
                map.insert(key.to_string(), value.trim().to_string());
            }
        }
    }
    let after = &rest[end + 4..];
    let body = after.strip_prefix('\n').unwrap_or(after);
    (map, body)
}

/// Parses an inline list `[a, b]` into its items.
pub fn inline_list(value: &str) -> Vec<String> {
    value
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .split(',')
        .map(|s| s.trim().trim_matches('"').trim_matches('\'').to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// Removes `<!-- ... -->` blocks.
pub fn strip_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find("<!--") {
        out.push_str(&rest[..start]);
        match rest[start..].find("-->") {
            Some(end) => rest = &rest[start + end + 3..],
            None => {
                rest = "";
                break;
            }
        }
    }
    out.push_str(rest);
    out
}

fn is_fence(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("```") || t.starts_with("~~~")
}

/// Splits a body into `## ` sections (code fences respected). Text before the first section is
/// returned with an empty title when it is not blank.
pub fn sections(body: &str) -> Vec<Section> {
    let mut out = Vec::new();
    let mut title = String::new();
    let mut buf = String::new();
    let mut fenced = false;
    for line in body.lines() {
        if is_fence(line) {
            fenced = !fenced;
        }
        if !fenced && line.starts_with("## ") {
            if !title.is_empty() || !buf.trim().is_empty() {
                out.push(Section { title: title.clone(), body: buf.trim_matches('\n').to_string() });
            }
            title = line[3..].trim().to_string();
            buf.clear();
        } else {
            buf.push_str(line);
            buf.push('\n');
        }
    }
    if !title.is_empty() || !buf.trim().is_empty() {
        out.push(Section { title, body: buf.trim_matches('\n').to_string() });
    }
    out
}

/// Finds a section by title, case-insensitive, matching the start of the title.
pub fn section<'a>(sections: &'a [Section], name: &str) -> Option<&'a Section> {
    let name = name.to_lowercase();
    sections.iter().find(|s| s.title.to_lowercase().starts_with(&name))
}

/// The `# ` title of a document.
pub fn title(body: &str) -> Option<String> {
    body.lines().find(|l| l.starts_with("# ")).map(|l| l[2..].trim().to_string()).filter(|t| !t.is_empty())
}

/// First prose paragraph after the title: skips headings, comments, front matter, badges and lists.
pub fn first_paragraph(body: &str) -> Option<String> {
    let body = strip_comments(body);
    let mut para: Vec<&str> = Vec::new();
    let mut fenced = false;
    for line in body.lines() {
        if is_fence(line) {
            fenced = !fenced;
            if !para.is_empty() {
                break;
            }
            continue;
        }
        if fenced {
            continue;
        }
        let t = line.trim();
        if t.is_empty() {
            if !para.is_empty() {
                break;
            }
            continue;
        }
        if t.starts_with('#') {
            if !para.is_empty() {
                break;
            }
            continue;
        }
        let skip = t.starts_with('-')
            || t.starts_with('*')
            || t.starts_with('|')
            || t.starts_with('>')
            || t.starts_with("![")
            || t.starts_with("[!")
            || t.starts_with('<')
            || t.contains("TODO(init)");
        if skip {
            if !para.is_empty() {
                break;
            }
            continue;
        }
        para.push(t);
    }
    if para.is_empty() { None } else { Some(para.join(" ")) }
}

/// Splits a Markdown table row into trimmed cells. Returns `None` for non-table lines.
pub fn table_cells(line: &str) -> Option<Vec<String>> {
    let t = line.trim();
    if !t.starts_with('|') {
        return None;
    }
    let inner = t.trim_start_matches('|').trim_end_matches('|');
    // Split on `|` that is not inside backticks and not escaped.
    let mut cells = Vec::new();
    let mut cur = String::new();
    let mut in_code = false;
    let mut prev = '\0';
    for ch in inner.chars() {
        match ch {
            '`' => {
                in_code = !in_code;
                cur.push(ch);
            }
            '|' if !in_code && prev != '\\' => {
                cells.push(cur.trim().to_string());
                cur.clear();
            }
            _ => cur.push(ch),
        }
        prev = ch;
    }
    cells.push(cur.trim().to_string());
    Some(cells)
}

/// True for a table separator row such as `|---|:--:|`.
pub fn is_separator(cells: &[String]) -> bool {
    !cells.is_empty()
        && cells.iter().all(|c| !c.is_empty() && c.chars().all(|ch| matches!(ch, '-' | ':' | ' ')))
}

/// Parses every table in `text` into rows of header-name to cell maps (header names lowercased).
pub fn tables(text: &str) -> Vec<Vec<BTreeMap<String, String>>> {
    let mut out = Vec::new();
    let mut header: Option<Vec<String>> = None;
    let mut rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut seen_sep = false;
    for line in text.lines() {
        match table_cells(line) {
            Some(cells) => match &header {
                None => {
                    header = Some(cells.iter().map(|c| c.to_lowercase()).collect());
                    seen_sep = false;
                }
                Some(h) => {
                    if !seen_sep && is_separator(&cells) {
                        seen_sep = true;
                        continue;
                    }
                    let row = h.iter().cloned().zip(cells).collect();
                    rows.push(row);
                }
            },
            None => {
                if header.take().is_some() && seen_sep {
                    out.push(std::mem::take(&mut rows));
                }
                rows.clear();
            }
        }
    }
    if header.is_some() && seen_sep {
        out.push(rows);
    }
    out
}

/// Text inside backticks, in order.
pub fn code_spans(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut parts = text.split('`');
    parts.next();
    while let Some(code) = parts.next() {
        if parts.next().is_none() && !text.ends_with('`') {
            // Unclosed span: ignore.
            break;
        }
        if !code.trim().is_empty() {
            out.push(code.to_string());
        }
    }
    out
}

/// Strips Markdown link syntax `[text](url)` to `text`, and surrounding emphasis.
pub fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('[') {
        let Some(close_rel) = rest[open..].find("](") else { break };
        let close = open + close_rel;
        let Some(end_rel) = rest[close..].find(')') else { break };
        out.push_str(&rest[..open]);
        out.push_str(&rest[open + 1..close]);
        rest = &rest[close + end_rel + 1..];
    }
    out.push_str(rest);
    out.replace("**", "").trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn front_matter_and_body() {
        let text = "---\nupdated: 2026-12-10\nhistory: [a, b]\n---\n\n# Title\n";
        let (fm, body) = front_matter(text);
        assert_eq!(fm["updated"], "2026-12-10");
        assert_eq!(inline_list(&fm["history"]), vec!["a", "b"]);
        assert!(body.trim_start().starts_with("# Title"));
        let (fm, body) = front_matter("# No front matter");
        assert!(fm.is_empty());
        assert_eq!(body, "# No front matter");
    }

    #[test]
    fn sections_respect_fences() {
        let body = "# T\nintro\n## A\none\n```\n## not a heading\n```\n## B\ntwo\n";
        let s = sections(body);
        assert_eq!(s.len(), 3);
        assert_eq!(s[1].title, "A");
        assert!(s[1].body.contains("## not a heading"));
        assert_eq!(section(&s, "b").unwrap().body, "two");
    }

    #[test]
    fn first_paragraph_skips_noise() {
        let body = "# atlas\n\n<!-- note\nmore -->\n\nDesktop dashboard\nfor the workspace.\n\n## Commands\n";
        assert_eq!(first_paragraph(body).unwrap(), "Desktop dashboard for the workspace.");
        assert_eq!(first_paragraph("# x\n\nTODO(init): describe\n"), None);
    }

    #[test]
    fn tables_by_header() {
        let text = "| Id | Goal | Status |\n|---|---|---|\n| M1 | Build `a|b` | done |\n| M2 | Next | planned |\n\nafter";
        let t = tables(text);
        assert_eq!(t.len(), 1);
        assert_eq!(t[0][0]["goal"], "Build `a|b`");
        assert_eq!(t[0][1]["status"], "planned");
    }

    #[test]
    fn spans_and_plain() {
        assert_eq!(code_spans("Run: `a b`, then `c`"), vec!["a b", "c"]);
        assert_eq!(code_spans("broken `x"), Vec::<String>::new());
        assert_eq!(plain("see [plan](plans/a.md) **now**"), "see plan now");
    }
}
