use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified_ms: Option<i64>,
    pub extension: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RootEntry {
    pub name: String,
    pub path: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickAccessEntry {
    pub name: String,
    pub path: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathSegment {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirListing {
    pub path: String,
    pub parent: Option<String>,
    pub segments: Vec<PathSegment>,
    pub entries: Vec<FileEntry>,
}

#[tauri::command]
pub fn get_platform() -> String {
    #[cfg(target_os = "macos")]
    {
        "macos".to_string()
    }
    #[cfg(target_os = "windows")]
    {
        "windows".to_string()
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        "linux".to_string()
    }
}

#[tauri::command]
pub fn get_quick_access() -> Vec<QuickAccessEntry> {
    let mut items = Vec::new();
    let candidates: [(&str, Option<PathBuf>, &str); 4] = [
        ("Home", dirs::home_dir(), "home"),
        ("Desktop", dirs::desktop_dir(), "monitor"),
        ("Documents", dirs::document_dir(), "file-text"),
        ("Downloads", dirs::download_dir(), "download"),
    ];

    for (label, maybe_path, icon) in candidates {
        if let Some(p) = maybe_path {
            if p.exists() {
                items.push(QuickAccessEntry {
                    name: label.to_string(),
                    path: p.to_string_lossy().to_string(),
                    icon: icon.to_string(),
                });
            }
        }
    }
    items
}

#[tauri::command]
pub fn list_roots() -> Vec<RootEntry> {
    #[cfg(target_os = "windows")]
    {
        let mut roots = Vec::new();
        for letter in b'A'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            let p = Path::new(&drive);
            if p.exists() {
                roots.push(RootEntry {
                    name: format!("Local Disk ({}:)", letter as char),
                    path: drive,
                    kind: "drive".to_string(),
                });
            }
        }
        roots
    }

    #[cfg(target_os = "macos")]
    {
        let mut roots = vec![RootEntry {
            name: "Macintosh HD (/)".to_string(),
            path: "/".to_string(),
            kind: "root".to_string(),
        }];
        if let Ok(read_dir) = fs::read_dir("/Volumes") {
            let mut volumes: Vec<RootEntry> = read_dir
                .filter_map(|e| e.ok())
                .filter_map(|e| {
                    let p = e.path();
                    if p.is_dir() {
                        let name = e.file_name().to_string_lossy().to_string();
                        Some(RootEntry {
                            name,
                            path: p.to_string_lossy().to_string(),
                            kind: "volume".to_string(),
                        })
                    } else {
                        None
                    }
                })
                .collect();
            volumes.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
            roots.extend(volumes);
        }
        roots
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        vec![RootEntry {
            name: "Filesystem (/)".to_string(),
            path: "/".to_string(),
            kind: "root".to_string(),
        }]
    }
}

fn is_entry_hidden(name: &str, metadata: &fs::Metadata) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        if (metadata.file_attributes() & FILE_ATTRIBUTE_HIDDEN) != 0 {
            return true;
        }
        name.starts_with('.')
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = metadata;
        name.starts_with('.')
    }
}

fn normalize_input_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    }

    if trimmed == "~" {
        return dirs::home_dir().unwrap_or_else(|| PathBuf::from(trimmed));
    }
    if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
        if let Some(home) = dirs::home_dir() {
            return home.join(rest);
        }
    }

    #[cfg(target_os = "windows")]
    {
        // Turn "C:" into "C:\" so Path::new("C:") resolves to drive root rather than CWD on drive C:
        let bytes = trimmed.as_bytes();
        if bytes.len() == 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
            return PathBuf::from(format!("{}\\", trimmed));
        }
    }

    PathBuf::from(trimmed)
}

fn canonical_display_path(path: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        // Avoid \\?\ UNC prefix from std::fs::canonicalize for clean explorer paths
        if let Ok(canon) = fs::canonicalize(path) {
            let s = canon.to_string_lossy();
            if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{}", stripped));
            }
            if let Some(stripped) = s.strip_prefix(r"\\?\") {
                return PathBuf::from(stripped);
            }
            return canon;
        }
        path.to_path_buf()
    }
    #[cfg(not(target_os = "windows"))]
    {
        fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
    }
}

fn build_segments(path: &Path) -> Vec<PathSegment> {
    let mut segments = Vec::new();
    let mut accum = PathBuf::new();

    for comp in path.components() {
        match comp {
            Component::Prefix(prefix) => {
                accum.push(prefix.as_os_str());
                let label = prefix.as_os_str().to_string_lossy().to_string();
                let seg_path = format!("{}{}", label, std::path::MAIN_SEPARATOR);
                segments.push(PathSegment {
                    name: label,
                    path: seg_path,
                });
            }
            Component::RootDir => {
                accum.push(comp.as_os_str());
                if segments.is_empty() {
                    segments.push(PathSegment {
                        name: "/".to_string(),
                        path: "/".to_string(),
                    });
                }
            }
            Component::Normal(part) => {
                accum.push(part);
                segments.push(PathSegment {
                    name: part.to_string_lossy().to_string(),
                    path: accum.to_string_lossy().to_string(),
                });
            }
            Component::CurDir | Component::ParentDir => {}
        }
    }

    segments
}

#[tauri::command]
pub fn list_dir(path: String, show_hidden: bool, dirs_only: bool) -> Result<DirListing, String> {
    let target = normalize_input_path(&path);
    if !target.exists() {
        return Err(format!("Path does not exist: {}", target.display()));
    }
    if !target.is_dir() {
        return Err(format!("Path is not a directory: {}", target.display()));
    }

    let resolved = canonical_display_path(&target);
    let read_dir =
        fs::read_dir(&resolved).map_err(|e| format!("Failed to read '{}': {}", resolved.display(), e))?;

    let mut entries = Vec::new();
    for item in read_dir {
        let entry = match item {
            Ok(e) => e,
            Err(_) => continue,
        };
        let entry_path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();

        let sym_meta = match fs::symlink_metadata(&entry_path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_symlink = sym_meta.file_type().is_symlink();
        let meta = if is_symlink {
            fs::metadata(&entry_path).unwrap_or(sym_meta.clone())
        } else {
            sym_meta
        };

        let is_dir = meta.is_dir();
        if dirs_only && !is_dir {
            continue;
        }

        let is_hidden = is_entry_hidden(&name, &meta);
        if !show_hidden && is_hidden {
            continue;
        }

        let size = if is_dir { 0 } else { meta.len() };
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64);

        let extension = if is_dir {
            String::new()
        } else {
            entry_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default()
        };

        entries.push(FileEntry {
            name,
            path: entry_path.to_string_lossy().to_string(),
            is_dir,
            is_hidden,
            is_symlink,
            size,
            modified_ms,
            extension,
        });
    }

    // Default sort: folders first, then case-insensitive alphabetical
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let parent = resolved
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|p| !p.is_empty());
    let segments = build_segments(&resolved);

    Ok(DirListing {
        path: resolved.to_string_lossy().to_string(),
        parent,
        segments,
        entries,
    })
}

fn validate_single_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Name cannot be empty".to_string());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Invalid name".to_string());
    }
    if trimmed.contains('/') || trimmed.contains('\\') {
        return Err("Name cannot contain path separators".to_string());
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
pub fn create_dir(parent: String, name: String) -> Result<String, String> {
    let clean = validate_single_name(&name)?;
    let target = Path::new(&parent).join(&clean);
    if target.exists() {
        return Err(format!("'{}' already exists", clean));
    }
    fs::create_dir(&target).map_err(|e| format!("Failed to create folder: {}", e))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_file(parent: String, name: String) -> Result<String, String> {
    let clean = validate_single_name(&name)?;
    let target = Path::new(&parent).join(&clean);
    if target.exists() {
        return Err(format!("'{}' already exists", clean));
    }
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|e| format!("Failed to create file: {}", e))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn rename_entry(path: String, new_name: String) -> Result<String, String> {
    let clean = validate_single_name(&new_name)?;
    let src = Path::new(&path);
    if !src.exists() {
        return Err("Source path does not exist".to_string());
    }
    let parent = src
        .parent()
        .ok_or_else(|| "Cannot rename root directory".to_string())?;
    let dest = parent.join(&clean);
    if dest == src {
        return Ok(dest.to_string_lossy().to_string());
    }
    if dest.exists() {
        return Err(format!("'{}' already exists", clean));
    }
    fs::rename(src, &dest).map_err(|e| format!("Failed to rename: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

fn unique_dest_path(dest_dir: &Path, file_name: &std::ffi::OsStr) -> PathBuf {
    let candidate = dest_dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }

    let path_obj = Path::new(file_name);
    let stem = path_obj
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| file_name.to_string_lossy().to_string());
    let ext = path_obj
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    for idx in 1..10_000 {
        let next_name = format!("{} ({}){}", stem, idx, ext);
        let next = dest_dir.join(&next_name);
        if !next.exists() {
            return next;
        }
    }
    dest_dir.join(format!("{}_{}{}", stem, uuid::Uuid::new_v4(), ext))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed to create '{}': {}", dst.display(), e))?;
    let read_dir = fs::read_dir(src).map_err(|e| format!("Failed to read '{}': {}", src.display(), e))?;
    for item in read_dir {
        let entry = item.map_err(|e| e.to_string())?;
        let entry_path = entry.path();
        let target = dst.join(entry.file_name());
        if entry_path.is_dir() {
            copy_dir_recursive(&entry_path, &target)?;
        } else {
            fs::copy(&entry_path, &target)
                .map_err(|e| format!("Failed to copy '{}': {}", entry_path.display(), e))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn copy_entries(sources: Vec<String>, dest_dir: String) -> Result<Vec<String>, String> {
    let dest = Path::new(&dest_dir);
    if !dest.is_dir() {
        return Err("Destination is not a directory".to_string());
    }

    let mut created = Vec::new();
    for src_str in sources {
        let src = Path::new(&src_str);
        if !src.exists() {
            return Err(format!("Source does not exist: {}", src.display()));
        }
        let name = src
            .file_name()
            .ok_or_else(|| format!("Invalid source path: {}", src.display()))?;
        let target = unique_dest_path(dest, name);
        if src.is_dir() {
            if target.starts_with(src) {
                return Err("Cannot copy a folder into itself".to_string());
            }
            copy_dir_recursive(src, &target)?;
        } else {
            fs::copy(src, &target).map_err(|e| format!("Failed to copy '{}': {}", src.display(), e))?;
        }
        created.push(target.to_string_lossy().to_string());
    }
    Ok(created)
}

#[tauri::command]
pub fn move_entries(sources: Vec<String>, dest_dir: String) -> Result<Vec<String>, String> {
    let dest = Path::new(&dest_dir);
    if !dest.is_dir() {
        return Err("Destination is not a directory".to_string());
    }

    let mut moved = Vec::new();
    for src_str in sources {
        let src = Path::new(&src_str);
        if !src.exists() {
            return Err(format!("Source does not exist: {}", src.display()));
        }
        if src.parent() == Some(dest) {
            moved.push(src.to_string_lossy().to_string());
            continue;
        }
        let name = src
            .file_name()
            .ok_or_else(|| format!("Invalid source path: {}", src.display()))?;
        let target = unique_dest_path(dest, name);
        if src.is_dir() && target.starts_with(src) {
            return Err("Cannot move a folder into itself".to_string());
        }

        match fs::rename(src, &target) {
            Ok(()) => {}
            Err(_) => {
                // Fallback for cross-volume moves
                if src.is_dir() {
                    copy_dir_recursive(src, &target)?;
                    fs::remove_dir_all(src)
                        .map_err(|e| format!("Moved copy succeeded, failed removing source: {}", e))?;
                } else {
                    fs::copy(src, &target)
                        .map_err(|e| format!("Failed to move '{}': {}", src.display(), e))?;
                    fs::remove_file(src)
                        .map_err(|e| format!("Moved copy succeeded, failed removing source: {}", e))?;
                }
            }
        }
        moved.push(target.to_string_lossy().to_string());
    }
    Ok(moved)
}

#[tauri::command]
pub fn trash_entries(paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }
    trash::delete_all(&paths).map_err(|e| format!("Failed to move items to Trash: {}", e))
}

#[tauri::command]
pub fn open_entry(path: String) -> Result<(), String> {
    open::that(&path).map_err(|e| format!("Failed to open '{}': {}", path, e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_single_name() {
        assert!(validate_single_name("folder").is_ok());
        assert!(validate_single_name("").is_err());
        assert!(validate_single_name("..").is_err());
        assert!(validate_single_name("a/b").is_err());
        assert!(validate_single_name(r"a\b").is_err());
    }

    #[test]
    fn test_build_segments_not_empty() {
        let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
        let segs = build_segments(&home);
        assert!(!segs.is_empty());
    }
}
