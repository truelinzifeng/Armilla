//! Local-only account bridge. Neither raw responses nor parser errors enter application logs.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};
use tauri::{AppHandle, Manager, Window};
use tauri_plugin_dialog::DialogExt;

#[derive(Default, Serialize, Deserialize)]
pub struct Tools {
    script: Option<PathBuf>,
    directory: Option<PathBuf>,
}

fn settings(app: &AppHandle) -> Result<PathBuf, &'static str> {
    Ok(app
        .path()
        .local_data_dir()
        .map_err(|_| "storage")?
        .join("Asterloop/accounts/tools.json"))
}

fn read_tools(app: &AppHandle) -> Result<Tools, &'static str> {
    let path = settings(app)?;
    if !path.exists() {
        return Ok(Tools::default());
    }
    serde_json::from_slice(&fs::read(path).map_err(|_| "storage")?).map_err(|_| "storage")
}

fn defaults(app: &AppHandle, mut tools: Tools) -> Result<Tools, &'static str> {
    if tools.script.is_none() {
        let portable = super::utils::get_exe_directory()
            .map_err(|_| "runtime")?
            .join("tools/capture/start.cmd");
        if script_ok(&portable) {
            tools.script = Some(portable);
        }
    }
    if tools.directory.is_none() {
        let out = app
            .path()
            .local_data_dir()
            .map_err(|_| "storage")?
            .join("Asterloop/capture");
        if !local(&out) || synced(&out) {
            return Err("directory");
        }
        fs::create_dir_all(&out).map_err(|_| "directory")?;
        tools.directory = Some(out);
    }
    Ok(tools)
}

fn local(path: &Path) -> bool {
    path.is_absolute()
        && !path.to_string_lossy().starts_with(r"\\")
        && !path.to_string_lossy().starts_with("//")
}

fn extension(path: &Path) -> String {
    path.extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase()
}

fn script_ok(path: &Path) -> bool {
    local(path) && path.is_file() && matches!(extension(path).as_str(), "cmd" | "bat" | "exe")
}

fn synced(path: &Path) -> bool {
    path.ancestors().any(|p| {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if p.symlink_metadata()
                .is_ok_and(|m| m.file_attributes() & 0x400 != 0)
            {
                return true;
            }
        }
        p.is_symlink() || p.join(".stfolder").exists() || p.join(".stignore").exists()
    })
}

// A WebView cannot supply a command, arguments, executable path or shell expression.
#[tauri::command]
pub async fn account_tools(
    window: Window,
    app: AppHandle,
    action: String,
) -> Result<Tools, &'static str> {
    if window.label() != "main" {
        return Err("window");
    }
    let mut tools = read_tools(&app)?;
    match action.as_str() {
        "read" => return defaults(&app, tools),
        "launch" => {
            let tools = defaults(&app, tools)?;
            let out = tools
                .directory
                .as_ref()
                .filter(|p| local(p) && p.is_dir() && !synced(p))
                .ok_or("directory")?;
            let path = tools
                .script
                .as_ref()
                .filter(|p| script_ok(p))
                .ok_or("script")?;
            let mut command = Command::new(path);
            let bundled = super::utils::get_exe_directory()
                .map_err(|_| "runtime")?
                .join("tools/capture/start.cmd");
            let cwd = if path == &bundled {
                out.as_path()
            } else {
                let dir = path.parent().ok_or("script")?;
                if synced(dir) || dir.starts_with(bundled.ancestors().nth(3).ok_or("script")?) {
                    return Err("directory");
                }
                dir
            };
            command.current_dir(cwd).env("ASTERLOOP_CAPTURE_DIR", out);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                command.creation_flags(0x00000010); // separate console for interactive .cmd tools
            }
            let mut child = command.spawn().map_err(|_| "script")?;
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            return Ok(tools);
        }
        "script" => {
            let Some(file) = app
                .dialog()
                .file()
                .add_filter("Windows", &["cmd", "bat", "exe"])
                .blocking_pick_file()
            else {
                return defaults(&app, tools);
            };
            let path = file.into_path().map_err(|_| "script")?;
            if !script_ok(&path) {
                return Err("script");
            }
            tools.script = Some(path);
        }
        "directory" => {
            let Some(folder) = app.dialog().file().blocking_pick_folder() else {
                return defaults(&app, tools);
            };
            let path = folder.into_path().map_err(|_| "directory")?;
            if !local(&path) || !path.is_dir() || synced(&path) {
                return Err("directory");
            }
            tools.directory = Some(path);
        }
        "clear" => tools = Tools::default(),
        _ => return Err("action"),
    }
    let file = settings(&app)?;
    fs::create_dir_all(file.parent().ok_or("storage")?).map_err(|_| "storage")?;
    fs::write(file, serde_json::to_vec(&tools).map_err(|_| "storage")?).map_err(|_| "storage")?;
    defaults(&app, tools)
}

fn capture(path: &Path) -> bool {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase();
    local(path)
        && (matches!(extension(path).as_str(), "json" | "txt" | "toplogin")
            || (name.starts_with("toplogin") && path.extension().is_none()))
        && !path.is_symlink()
        && path.is_file()
}

const CAPTURE_LIMIT: u64 = 64 * 1024 * 1024;

fn latest(app: &AppHandle, region: &str) -> Result<PathBuf, &'static str> {
    let tools = defaults(app, read_tools(app)?)?;
    let dir = tools.directory.ok_or("directory")?;
    if !local(&dir) || synced(&dir) {
        return Err("directory");
    }
    let mut folders = vec![dir.clone()];
    if region == "CN" {
        let children = fs::read_dir(&dir)
            .map_err(|_| "directory")?
            .flatten()
            .filter(|entry| entry.file_type().is_ok_and(|ty| ty.is_dir()))
            .map(|entry| entry.path());
        let bundled = super::utils::get_exe_directory()
            .map_err(|_| "runtime")?
            .join("tools/capture/start.cmd");
        let external = tools
            .script
            .as_deref()
            .filter(|p| *p != bundled.as_path() && script_ok(p) && !synced(p))
            .and_then(Path::parent)
            .map(Path::to_path_buf);
        for base in std::iter::once(dir).chain(children).chain(external) {
            if !local(&base) || synced(&base) {
                continue;
            }
            let results = base.join("results");
            if synced(&results) || !results.is_dir() {
                continue;
            }
            let cn = results.join("CN");
            if !synced(&cn) && cn.is_dir() && !folders.contains(&cn) {
                folders.push(cn);
            }
        }
    }
    folders
        .into_iter()
        .filter_map(|folder| fs::read_dir(folder).ok())
        .flatten()
        .flatten()
        .filter_map(|f| {
            let path = f.path();
            if !capture(&path)
                || synced(&path)
                || !(1..=CAPTURE_LIMIT).contains(&f.metadata().ok()?.len())
            {
                return None;
            }
            Some((f.metadata().ok()?.modified().ok()?, path))
        })
        .max()
        .map(|(_, path)| path)
        .ok_or("empty")
}

fn snapshot(app: &AppHandle, region: &str) -> Result<Value, &'static str> {
    let root = app
        .path()
        .local_data_dir()
        .map_err(|_| "storage")?
        .join("Asterloop/accounts")
        .join(region);
    let read = |path: PathBuf| match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("storage"),
    };
    if synced(&root) {
        return Err("storage");
    }
    let current = root.join("current");
    if synced(&current) {
        return Err("storage");
    }
    let Some(pointer) = read(current)? else {
        return Ok(Value::Null);
    };
    let slot = std::str::from_utf8(&pointer).map_err(|_| "storage")?.trim();
    if !matches!(slot, "a" | "b") {
        return Err("storage");
    }
    let path = root.join(slot).join("account_snapshot.json");
    if synced(&path) {
        return Err("storage");
    }
    let Some(bytes) = read(path)? else {
        return Ok(Value::Null);
    };
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| "invalid")?;
    if data["region"].as_str() != Some(region)
        || !data["servants"].is_array()
        || !data["items"].is_array()
    {
        return Err("invalid");
    }
    Ok(data)
}

#[tauri::command]
pub async fn account_library(
    window: Window,
    app: AppHandle,
    region: String,
    path: Option<PathBuf>,
    newest: bool,
    raw_text: Option<String>,
) -> Result<Value, &'static str> {
    if window.label() != "main" || !matches!(region.as_str(), "CN" | "JP") {
        return Err("region");
    }
    tokio::task::spawn_blocking(move || {
        if path.is_none() && !newest && raw_text.is_none() {
            return snapshot(&app, &region);
        }
        if let Some(text) = &raw_text {
            if newest
                || path.is_some()
                || text.len() > CAPTURE_LIMIT as usize
                || text.trim().is_empty()
            {
                return Err("invalid");
            }
        }
        let path = if newest {
            Some(latest(&app, &region)?)
        } else {
            path
        };
        if path.as_ref().is_some_and(|p| !capture(p)) {
            return Err("file");
        }
        let root = super::utils::get_exe_directory().map_err(|_| "runtime")?;
        let (python, args) =
            super::battle_editor::resolve_editor_python(&root).map_err(|_| "runtime")?;
        let mut command = Command::new(python);
        command
            .args(args)
            .arg("-B")
            .arg(root.join("agent/account_library.py"))
            .current_dir(root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|_| "runtime")?;
        let mut request = json!({ "region": region, "path": path });
        if let Some(text) = raw_text {
            request["rawText"] = Value::String(text);
        }
        // Drain both pipes concurrently. Neither a blocked write nor a full stdout
        // pipe can prevent the supervisor from enforcing the deadline.
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(45);
        let stdin = child.stdin.take().ok_or("runtime")?;
        let mut stdout = child.stdout.take().ok_or("runtime")?;
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let _ = serde_json::to_writer(stdin, &request);
        });
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = tx.send(stdout.read_to_end(&mut bytes).map(|_| bytes));
        });
        let status = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(std::time::Duration::from_millis(40))
                }
                result => {
                    let _ = child.kill();
                    std::thread::spawn(move || {
                        let _ = child.wait();
                    });
                    return Err(if result.is_err() {
                        "runtime"
                    } else {
                        "timeout"
                    });
                }
            }
        };
        if status.code() == Some(2) {
            return Err("region");
        }
        if !status.success() {
            return Err("invalid");
        }
        let bytes = rx
            .recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
            .map_err(|_| "timeout")?
            .map_err(|_| "runtime")?;
        serde_json::from_slice(&bytes).map_err(|_| "invalid")
    })
    .await
    .map_err(|_| "runtime")?
}
