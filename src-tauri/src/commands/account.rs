//! Local-only account bridge. Neither raw responses nor parser errors enter application logs.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::Command,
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
        .map_err(|_| "storage:tools")?
        .join("Asterloop")
        .join("accounts")
        .join("tools.json"))
}

fn read_tools(app: &AppHandle) -> Result<Tools, &'static str> {
    let path = settings(app)?;
    if !path.exists() {
        return Ok(Tools::default());
    }
    serde_json::from_slice(&fs::read(path).map_err(|_| "storage:tools")?)
        .map_err(|_| "storage:tools")
}

fn defaults(app: &AppHandle, mut tools: Tools) -> Result<Tools, &'static str> {
    if tools.script.is_none() {
        let portable = super::utils::get_exe_directory()
            .map_err(|_| "runtime")?
            .join("tools")
            .join("capture")
            .join("start.cmd");
        if script_ok(&portable) {
            tools.script = Some(portable);
        }
    }
    if tools.directory.is_none() {
        let out = app
            .path()
            .local_data_dir()
            .map_err(|_| "storage:tools")?
            .join("Asterloop")
            .join("capture");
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
    check_sync(path, None)
}

// Only account storage may trust the OS-provided local data base. Continue
// checking sync markers above it, including along the resolved Windows path.
fn account_synced(path: &Path) -> bool {
    #[cfg(windows)]
    if let Some(base) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        if path.starts_with(base.join("Asterloop").join("accounts")) {
            let Ok(resolved) = base.canonicalize() else {
                return true;
            };
            if !matches!(resolved.components().next(), Some(std::path::Component::Prefix(p))
                if matches!(p.kind(), std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)))
            {
                return true;
            }
            return check_sync(path, Some(&base)) || check_sync(&resolved, Some(&resolved));
        }
    }
    synced(path)
}

fn check_sync(path: &Path, trusted_base: Option<&Path>) -> bool {
    path.ancestors().any(|p| {
        if p.join(".stfolder").exists() || p.join(".stignore").exists() {
            return true;
        }
        if trusted_base.is_some_and(|base| base.starts_with(p)) {
            return false;
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if p.symlink_metadata()
                .is_ok_and(|m| m.file_attributes() & 0x400 != 0)
            {
                return true;
            }
        }
        p.is_symlink()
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
                .join("tools")
                .join("capture")
                .join("start.cmd");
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
            let picker = app.clone();
            let Some(file) = tokio::task::spawn_blocking(move || {
                picker
                    .dialog()
                    .file()
                    .add_filter("Windows", &["cmd", "bat", "exe"])
                    .blocking_pick_file()
            })
            .await
            .map_err(|_| "script")?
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
            let picker = app.clone();
            let Some(folder) =
                tokio::task::spawn_blocking(move || picker.dialog().file().blocking_pick_folder())
                    .await
                    .map_err(|_| "directory")?
            else {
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
    fs::create_dir_all(file.parent().ok_or("storage:tools")?).map_err(|_| "storage:tools")?;
    fs::write(
        file,
        serde_json::to_vec(&tools).map_err(|_| "storage:tools")?,
    )
    .map_err(|_| "storage:tools")?;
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
    let configured = read_tools(app)?;
    let needs_directory = configured.directory.is_none();
    let tools = defaults(app, configured)?;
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
            .join("tools")
            .join("capture")
            .join("start.cmd");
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
        .ok_or(if needs_directory {
            "chooseDirectory"
        } else {
            "empty"
        })
}

fn snapshot(app: &AppHandle, region: &str) -> Result<Value, &'static str> {
    let _guard = ACCOUNT_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
    let root = app
        .path()
        .local_data_dir()
        .map_err(|_| "storage:read")?
        .join("Asterloop")
        .join("accounts")
        .join(region);
    let read = |path: PathBuf| match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("storage:read"),
    };
    if account_synced(&root) {
        return Err("storage:synced");
    }
    if !root.exists() {
        return Ok(Value::Null);
    }
    let current = root.join("current");
    if account_synced(&current) {
        return Err("storage:synced");
    }
    let Some(pointer) = read(current)? else {
        return Ok(Value::Null);
    };
    let slot = std::str::from_utf8(&pointer)
        .map_err(|_| "storage:read")?
        .trim();
    if !matches!(slot, "a" | "b") {
        return Err("storage:pointer");
    }
    let path = root.join(slot).join("account_snapshot.json");
    if account_synced(&path) {
        return Err("storage:synced");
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
) -> Result<Value, String> {
    if window.label() != "main" || !matches!(region.as_str(), "CN" | "JP") {
        return Err("region".to_owned());
    }
    tokio::task::spawn_blocking(move || {
        if path.is_none() && !newest && raw_text.is_none() {
            return snapshot(&app, &region).map_err(String::from);
        }
        if let Some(text) = &raw_text {
            if newest
                || path.is_some()
                || text.len() > CAPTURE_LIMIT as usize
                || text.trim().is_empty()
            {
                return Err("invalid".to_owned());
            }
        }
        let path = if newest {
            Some(latest(&app, &region)?)
        } else {
            path
        };
        if path.as_ref().is_some_and(|p| !capture(p)) {
            return Err("file".to_owned());
        }
        if region != "CN" {
            return Err("region".to_owned());
        }
        let raw = match (path, raw_text) {
            (Some(path), None) => {
                if synced(&path) {
                    return Err("directory".to_owned());
                }
                let file = fs::File::open(path).map_err(|_| "file")?;
                let mut bytes = Vec::new();
                file.take(CAPTURE_LIMIT + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|_| "file")?;
                bytes
            }
            (None, Some(text)) => text.into_bytes(),
            _ => return Err("invalid".to_owned()),
        };
        let data = project(&raw, catalog()?)?;
        let root = app
            .path()
            .local_data_dir()
            .map_err(|_| "storage:base")?
            .join("Asterloop")
            .join("accounts")
            .join("CN");
        publish(&root, &data)?;
        Ok(data)
    })
    .await
    .map_err(|_| "runtime")?
}
type ImportResult<T> = Result<T, &'static str>;

fn number(v: &Value) -> Option<u64> {
    v.as_u64().or_else(|| {
        let s = v.as_str()?;
        (s.len() <= 19 && s.bytes().all(|b| b.is_ascii_digit()))
            .then(|| s.parse().ok())
            .flatten()
    })
}
fn positive(v: &Value) -> ImportResult<u64> {
    number(v).filter(|n| *n > 0).ok_or("invalid")
}

// Decode only fields used by the projection. Never forward raw rows or parser errors.
#[derive(Deserialize)]
struct Login {
    response: Vec<LoginResult>,
    cache: Cache,
}
#[derive(Deserialize)]
struct LoginResult {
    #[serde(default)]
    nid: Value,
    #[serde(default, rename = "resCode")]
    code: Value,
}
#[derive(Deserialize)]
struct Cache {
    replaced: Tables,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tables {
    user_svt: Vec<Card>,
    user_svt_collection: Vec<Bond>,
    #[serde(default)]
    user_svt_grand: Value,
    #[serde(default)]
    user_item: Vec<Item>,
    #[serde(default)]
    user_game: Vec<Game>,
    #[serde(default)]
    global_user: Option<serde::de::IgnoredAny>,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Game {
    friend_code: Value,
    rkchannel: Value,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Card {
    id: Value,
    svt_id: Value,
    status: Value,
    lv: Value,
    level: Value,
    treasure_device_lv1: Value,
    treasure_device_lv: Value,
    treasure_dev_lv: Value,
    td_lv: Value,
    exceed_count: Value,
    skill_lv1: Value,
    skill_lv2: Value,
    skill_lv3: Value,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Bond {
    svt_id: Value,
    friendship_rank: Value,
    friendship_exceed_count: Value,
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Item {
    item_id: Value,
    num: Value,
}

fn login_json(raw: &[u8]) -> Option<Login> {
    // A copied response may have headers or a footer. Bound attempts on malformed data.
    let mut rest = raw;
    for _ in 0..8 {
        let start = rest.iter().position(|&b| b == b'{')?;
        rest = &rest[start..];
        if let Ok(doc) = Login::deserialize(&mut serde_json::Deserializer::from_slice(rest)) {
            return Some(doc);
        }
        rest = &rest[1..];
    }
    None
}

fn parse_login(raw: &[u8]) -> ImportResult<Login> {
    use base64::{
        engine::general_purpose::{STANDARD, STANDARD_NO_PAD},
        Engine,
    };
    if raw.is_empty() || raw.len() > CAPTURE_LIMIT as usize {
        return Err("invalid");
    }
    if let Some(doc) = login_json(raw) {
        return Ok(doc);
    }
    // Form encoders use literal '+' for whitespace. Decode it before %2B,
    // and only for JSON so standard Base64 keeps its '+' alphabet.
    let mut decoded = urlencoding::decode_binary(raw);
    if decoded.contains(&b'{') && raw.contains(&b'+') {
        let mut form = raw.to_vec();
        for byte in &mut form {
            if *byte == b'+' {
                *byte = b' ';
            }
        }
        decoded = std::borrow::Cow::Owned(urlencoding::decode_binary(&form).into_owned());
    }
    if matches!(decoded, std::borrow::Cow::Owned(_)) {
        if let Some(doc) = login_json(&decoded) {
            return Ok(doc);
        }
    }
    for part in decoded.split(|b| !(b.is_ascii_alphanumeric() || b"+/=".contains(b))) {
        let part = part.strip_prefix(b"toplogin=").unwrap_or(part);
        if part.len() < 64 {
            continue;
        }
        if let Ok(bytes) = STANDARD
            .decode(part)
            .or_else(|_| STANDARD_NO_PAD.decode(part))
        {
            if let Some(doc) = login_json(&bytes) {
                return Ok(doc);
            }
        }
    }
    Err("invalid")
}

#[derive(Deserialize)]
struct Record {
    id: Value,
    name: String,
    class: String,
    collection_no: Option<u64>,
    rarity: Option<u64>,
    #[serde(default)]
    aliases: Vec<Value>,
}
#[derive(Default)]
struct Catalog {
    servants: HashMap<u64, Record>,
    aliases: HashMap<u64, u64>,
    equips: HashSet<u64>,
}
impl Catalog {
    fn canonical(&self, id: u64) -> u64 {
        self.aliases.get(&id).copied().unwrap_or(id)
    }
    fn load(agent: &Path) -> ImportResult<Self> {
        #[derive(Deserialize)]
        struct List {
            servants: Vec<Record>,
        }
        #[derive(Deserialize)]
        struct Extras {
            equips: Vec<Equip>,
        }
        #[derive(Deserialize)]
        struct Equip {
            id: u64,
        }
        fn read<T: serde::de::DeserializeOwned>(p: PathBuf) -> ImportResult<T> {
            let bytes = fs::read(p).map_err(|_| "runtime")?;
            serde_json::from_slice(bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(&bytes))
                .map_err(|_| "runtime")
        }
        let list: List = read(agent.join("custom").join("servant_list.json"))?;
        let extra: Extras = read(
            agent
                .join("battle_editor")
                .join("data")
                .join("catalog.json"),
        )?;
        let mut catalog = Self::default();
        catalog
            .equips
            .extend(extra.equips.into_iter().map(|e| e.id));
        for record in list.servants {
            let id = positive(&record.id)?;
            if id == 1700100 {
                continue;
            }
            for alias in &record.aliases {
                let alias = positive(alias)?;
                if catalog
                    .aliases
                    .insert(alias, id)
                    .is_some_and(|prev| prev != id)
                {
                    return Err("runtime");
                }
            }
            if catalog.servants.insert(id, record).is_some() {
                return Err("runtime");
            }
        }
        Ok(catalog)
    }
}
fn catalog() -> ImportResult<&'static Catalog> {
    static DATA: std::sync::OnceLock<Catalog> = std::sync::OnceLock::new();
    if let Some(data) = DATA.get() {
        return Ok(data);
    }
    let path = super::utils::get_exe_directory()
        .map_err(|_| "runtime")?
        .join("agent");
    let loaded = Catalog::load(&path)?;
    Ok(DATA.get_or_init(|| loaded))
}

#[derive(Default)]
struct Held {
    forms: BTreeSet<u64>,
    copies: usize,
    score: (bool, u64, u64, u64),
    details: Value,
}
fn project(raw: &[u8], catalog: &Catalog) -> ImportResult<Value> {
    let doc = parse_login(raw)?;
    if !doc
        .response
        .iter()
        .any(|r| r.nid == "login" && number(&r.code) == Some(0))
    {
        return Err("invalid");
    }
    let tables = doc.cache.replaced;
    if tables.global_user.is_some() {
        return Err("region");
    }
    if let Some(game) = tables.user_game.first() {
        if number(&game.rkchannel) == Some(1000) {
            return Err("region");
        }
        if let Some(code) = number(&game.friend_code) {
            let len = game
                .friend_code
                .as_str()
                .map(str::len)
                .unwrap_or_else(|| code.to_string().len());
            if len < 12 {
                return Err("region");
            }
        }
    }
    let mut grand_cards = HashSet::new();
    let mut grand_servants = HashSet::new();
    for entry in tables.user_svt_grand.as_array().into_iter().flatten() {
        if let Ok(id) = positive(&entry["userSvtId"]) {
            grand_cards.insert(id);
        } else if let Ok(id) = positive(&entry["svtId"]) {
            grand_servants.insert(catalog.canonical(id));
        }
    }
    let mut bonds = HashMap::new();
    for bond in tables.user_svt_collection {
        if bonds.insert(positive(&bond.svt_id)?, bond).is_some() {
            return Err("invalid");
        }
    }
    let mut seen = HashSet::new();
    let mut held = BTreeMap::<u64, Held>::new();
    let mut complete = true;
    for card in tables.user_svt {
        let instance = positive(&card.id)?;
        if !seen.insert(instance) {
            return Err("invalid");
        }
        let raw_id = positive(&card.svt_id)?;
        let id = catalog.canonical(raw_id);
        if !catalog.servants.contains_key(&id) {
            complete &= catalog.equips.contains(&raw_id);
            continue;
        }
        if number(&card.status).unwrap_or(0) & 4 != 0 {
            continue;
        }
        let row = held.entry(id).or_default();
        row.forms.insert(raw_id);
        row.copies += 1;
        let level = number(&card.lv)
            .or_else(|| number(&card.level))
            .filter(|n| *n <= 120);
        let np = [
            &card.treasure_device_lv1,
            &card.treasure_device_lv,
            &card.treasure_dev_lv,
            &card.td_lv,
        ]
        .into_iter()
        .find_map(|v| number(v).filter(|n| (1..=5).contains(n)));
        let grails = number(&card.exceed_count).filter(|n| *n <= 20).unwrap_or(0);
        let grand = grand_cards.contains(&instance) || grand_servants.contains(&id);
        let score = (grand, level.unwrap_or(0), grails, np.unwrap_or(0));
        if row.copies == 1 || score > row.score {
            row.score = score;
            let skills = [card.skill_lv1, card.skill_lv2, card.skill_lv3]
                .map(|v| number(&v).filter(|n| *n <= 10));
            row.details = json!({"level":level,"np":np,"grail_count":grails,"is_grand":grand,"skills":skills});
        }
    }
    if held.is_empty() {
        return Err("invalid");
    }
    let mut servants = Vec::with_capacity(held.len());
    for (id, mut row) in held {
        let record = &catalog.servants[&id];
        let mut rank = None;
        let mut limit = None;
        row.forms.remove(&id);
        for form in std::iter::once(id).chain(row.forms) {
            let Some(bond) = bonds.get(&form) else {
                continue;
            };
            let Some(n) = number(&bond.friendship_rank).filter(|v| *v <= 15) else {
                continue;
            };
            rank.get_or_insert(n);
            if let Some(extra) = number(&bond.friendship_exceed_count) {
                let cap = extra.saturating_add(if id == 800100 { 5 } else { 10 });
                if n <= cap {
                    rank = Some(n);
                    limit = (cap <= 15).then_some(cap);
                    break;
                }
            }
        }
        let mut item = json!({"id":id,"name":record.name,"class":record.class,"rarity":record.rarity,
            "collection_no":record.collection_no,"bond_level":rank,"bond_limit":limit,"copies":row.copies});
        item.as_object_mut()
            .unwrap()
            .append(row.details.as_object_mut().unwrap());
        servants.push(item);
    }
    let mut counts = BTreeMap::new();
    for item in tables.user_item {
        if let (Ok(id), Ok(count)) = (positive(&item.item_id), positive(&item.num)) {
            if id < 1 << 53 && count < 1 << 53 {
                counts.insert(id, count);
            }
        }
    }
    let items: Vec<_> = counts
        .into_iter()
        .map(|(id, count)| json!({"id":id,"count":count}))
        .collect();
    Ok(
        json!({"region":"CN","importedAt":chrono::Utc::now().to_rfc3339(),"servants":servants,"items":items,"complete":complete}),
    )
}

fn inventory(data: &Value) -> Value {
    let rows: Vec<_> = data["servants"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            json!({
                "id":s["id"],"bond_level":s["bond_level"],"bond_limit":s["bond_limit"]
            })
        })
        .collect();
    json!({"schema_version":1,"kind":"servants","source":"capture","region":data["region"],
        "captured_at":null,"generated_at":data["importedAt"],"scan_complete":true,
        "catalog_complete":data["complete"],"count":rows.len(),"servants":rows})
}

static ACCOUNT_MUTEX: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(windows)]
fn clear_readonly(path: &Path) -> std::io::Result<()> {
    match path.symlink_metadata() {
        Ok(meta) if meta.is_file() && meta.permissions().readonly() => {
            let mut perms = meta.permissions();
            perms.set_readonly(false);
            fs::set_permissions(path, perms)
        }
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

// Last resort for Windows sharing violations. Only the inactive slot or
// the one-byte pointer may be written here, under ACCOUNT_MUTEX.
#[cfg(any(windows, test))]
fn write_direct(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    if account_synced(path) {
        return Err(std::io::ErrorKind::PermissionDenied.into());
    }
    #[cfg(windows)]
    clear_readonly(path)?;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::{ErrorKind, Write};
    let mut file = tempfile::NamedTempFile::new_in(path.parent().ok_or("storage:write")?)
        .map_err(|_| "storage:write")?;
    file.write_all(bytes).map_err(|_| "storage:write")?;
    file.as_file().sync_all().map_err(|_| "storage:sync")?;
    let mut tmp = Some(file.into_temp_path());
    for attempt in 0..=5 {
        let result = (|| -> std::io::Result<()> {
            #[cfg(windows)]
            clear_readonly(path)?;
            // Same directory, replace without deleting the previous file first.
            tmp.take().unwrap().persist(path).map_err(|failure| {
                tmp = Some(failure.path);
                failure.error
            })
        })();
        match result {
            Ok(()) => return Ok(()),
            Err(e) => {
                let blocked = matches!(
                    e.kind(),
                    ErrorKind::PermissionDenied | ErrorKind::WouldBlock | ErrorKind::AlreadyExists
                ) || matches!(e.raw_os_error(), Some(5 | 32 | 33));
                if blocked && attempt < 5 {
                    std::thread::sleep(std::time::Duration::from_millis(30 + attempt * 5));
                    continue;
                }
                #[cfg(windows)]
                if blocked {
                    return write_direct(path, bytes).map_err(|err| {
                        format!("storage:persist:{}", err.raw_os_error().unwrap_or(0))
                    });
                }
                return Err(format!("storage:persist:{}", e.raw_os_error().unwrap_or(0)));
            }
        }
    }
    unreachable!()
}
fn publish(root: &Path, data: &Value) -> Result<(), String> {
    let _guard = ACCOUNT_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
    if !local(root) || account_synced(root) {
        return Err("storage:synced".into());
    }
    fs::create_dir_all(root).map_err(|_| "storage:mkdir")?;
    let current = root.join("current");
    if account_synced(&current) {
        return Err("storage:synced".into());
    }
    let old = match fs::read(&current) {
        Ok(v) => match std::str::from_utf8(&v).map(str::trim) {
            Ok("a") => Some("a"),
            Ok("b") => Some("b"),
            _ => None,
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        _ => return Err("storage:pointer".into()),
    };
    let slot = if old == Some("a") { "b" } else { "a" };
    let dir = root.join(slot);
    if account_synced(&dir) {
        return Err("storage:synced".into());
    }
    fs::create_dir_all(&dir).map_err(|_| "storage:mkdir")?;
    let names = ["player_servants.json", "account_snapshot.json"];
    for (name, document) in names.iter().zip([&inventory(data), data]) {
        let path = dir.join(name);
        if account_synced(&path) {
            return Err("storage:synced".into());
        }
        write_atomic(
            &path,
            &serde_json::to_vec(document).map_err(|_| "storage:write")?,
        )?;
    }
    write_atomic(&current, slot.as_bytes())?;
    if let Some(prev) = old {
        for name in names {
            let path = root.join(prev).join(name);
            if !account_synced(&path) {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD, Engine};
    fn fixture() -> (Catalog, Value) {
        let mut catalog = Catalog::default();
        catalog.aliases.insert(800101, 800100);
        catalog.servants.insert(
            800100,
            serde_json::from_value(
                json!({"id":"800100","name":"测试","class":"shielder","rarity":4}),
            )
            .unwrap(),
        );
        let data = json!({"response":[{"nid":"login","resCode":0}],"cache":{"replaced":{
            "userGame":[{"friendCode":"123456789012","secret":"NEVER_WRITE"}],
            "userSvt":[{"id":"31","svtId":"800101","lv":100,"exceedCount":4,"treasureDeviceLv1":3,"tdLv":1,"skillLv1":9},
            {"id":32,"svtId":800100,"lv":120,"tdLv":5},{"id":33,"svtId":800100,"status":4}],
            "userSvtCollection":[{"svtId":800100,"friendshipRank":5,"friendshipExceedCount":0}],
            "userSvtGrand":[{"userSvtId":31}],
            "userItem":[{"itemId":"6503","num":128}]
        }}});
        (catalog, data)
    }
    #[test]
    fn encodings_and_projection() {
        let (catalog, doc) = fixture();
        let raw = doc.to_string();
        let b64 = STANDARD.encode(&raw);
        for text in [
            raw.clone(),
            format!("HEADER\n{raw}\nEND"),
            b64.clone(),
            urlencoding::encode(&raw).into_owned(),
            urlencoding::encode(&serde_json::to_string_pretty(&doc).unwrap()).replace("%20", "+"),
            urlencoding::encode(&b64).into_owned(),
            format!("toplogin={b64}&other=1"),
        ] {
            let snapshot = project(text.as_bytes(), &catalog).unwrap();
            let row = &snapshot["servants"][0];
            assert_eq!(row["class"], "shielder");
            assert_eq!(row["copies"], 2);
            assert_eq!(row["level"], 100);
            assert_eq!(row["np"], 3);
            assert_eq!(row["skills"], json!([9, null, null]));
            assert_eq!(row["grail_count"], 4);
            assert_eq!(row["is_grand"], true);
            assert_eq!(snapshot["items"][0]["count"], 128);
            assert_eq!(
                inventory(&snapshot)["servants"],
                json!([{"id":800100,"bond_level":5,"bond_limit":5}])
            );
            assert!(
                !snapshot.to_string().contains("NEVER_WRITE")
                    && !snapshot.to_string().contains("123456789012")
            );
        }
    }
    #[test]
    fn grand_alias_and_np_fallback() {
        let (catalog, mut doc) = fixture();
        doc["cache"]["replaced"]["userSvtGrand"] = json!([{"svtId":800101}]);
        let row = &project(doc.to_string().as_bytes(), &catalog).unwrap()["servants"][0];
        assert_eq!(row["level"], 120);
        assert_eq!(row["np"], 5);
        assert_eq!(row["is_grand"], true);
    }
    #[test]
    fn reject_invalid_or_wrong_region() {
        let (catalog, mut doc) = fixture();
        for text in ["", "garbage", "{}", "%7B", "e30="] {
            assert!(project(text.as_bytes(), &catalog).is_err());
        }
        doc["cache"]["replaced"]["userGame"][0]["friendCode"] = json!("123456789");
        assert_eq!(project(doc.to_string().as_bytes(), &catalog), Err("region"));
        doc["cache"]["replaced"]["userGame"] = json!([]);
        doc["cache"]["replaced"]["userSvt"][1]["id"] = json!(31);
        assert_eq!(
            project(doc.to_string().as_bytes(), &catalog),
            Err("invalid")
        );
    }
    fn test_root(tmp: &tempfile::TempDir) -> PathBuf {
        // Resolve /var on macOS. Windows canonicalization would add a verbatim prefix.
        #[cfg(unix)]
        let base = tmp.path().canonicalize().unwrap();
        #[cfg(not(unix))]
        let base = tmp.path();
        base.join("CN")
    }

    #[test]
    fn direct_write_truncates_and_respects_sync_boundary() {
        let tmp = tempfile::tempdir().unwrap();
        let root = test_root(&tmp);
        fs::create_dir(&root).unwrap();
        let path = root.join("current");
        write_direct(&path, b"broken").unwrap();
        write_direct(&path, b"b").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"b");
        fs::create_dir(root.join(".stfolder")).unwrap();
        assert!(write_direct(&path, b"a").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"b");
    }

    #[cfg(windows)]
    #[test]
    fn write_while_replacement_is_blocked() {
        use std::os::windows::fs::OpenOptionsExt;
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("current");
        fs::write(&path, b"a").unwrap();
        // Permit read and write, but deny FILE_SHARE_DELETE during replacement.
        let _reader = fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(&path)
            .unwrap();
        write_atomic(&path, b"b").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"b");
    }

    #[test]
    fn slot_commit_and_failure() {
        let tmp = tempfile::tempdir().unwrap();
        let root = test_root(&tmp);
        let (catalog, doc) = fixture();
        let data = project(doc.to_string().as_bytes(), &catalog).unwrap();
        publish(&root, &data).unwrap();
        assert_eq!(fs::read(root.join("current")).unwrap(), b"a");
        fs::create_dir_all(root.join("b/account_snapshot.json")).unwrap();
        assert!(publish(&root, &data).is_err());
        assert_eq!(fs::read(root.join("current")).unwrap(), b"a");
        fs::remove_dir(root.join("b/account_snapshot.json")).unwrap();
        publish(&root, &data).unwrap();
        assert_eq!(fs::read(root.join("current")).unwrap(), b"b");
        let saved: Value =
            serde_json::from_slice(&fs::read(root.join("b/player_servants.json")).unwrap())
                .unwrap();
        assert_eq!(saved, inventory(&data));
        fs::create_dir(root.join(".stfolder")).unwrap();
        assert!(publish(&root, &data).is_err());
    }
    #[test]
    fn repair_and_rotate_slots() {
        let tmp = tempfile::tempdir().unwrap();
        let root = test_root(&tmp);
        fs::create_dir(&root).unwrap();
        let current = root.join("current");
        let (catalog, doc) = fixture();
        let mut data = project(doc.to_string().as_bytes(), &catalog).unwrap();
        for (i, (pointer, slot)) in [
            (&b"a\r\n"[..], "b"),
            (b"broken", "a"),
            (b"\xff", "a"),
            (b" a ", "b"),
            (b"b\r\n", "a"),
            (b"a", "b"),
        ]
        .into_iter()
        .enumerate()
        {
            fs::write(&current, pointer).unwrap();
            data["items"][0]["count"] = json!(i + 1);
            let dir = root.join(slot);
            fs::create_dir_all(&dir).unwrap();
            let target = dir.join("account_snapshot.json");
            fs::write(&target, b"stale").unwrap();
            #[cfg(windows)]
            {
                let mut perms = fs::metadata(&target).unwrap().permissions();
                perms.set_readonly(true);
                fs::set_permissions(&target, perms).unwrap();
            }
            publish(&root, &data).unwrap();
            assert_eq!(fs::read_to_string(&current).unwrap(), slot);
            assert_eq!(
                serde_json::from_slice::<Value>(&fs::read(target).unwrap()).unwrap(),
                data
            );
        }
    }
    #[test]
    fn synthetic_catalog_replay() {
        let Some(path) = std::env::var_os("ASTERLOOP_TEST_AGENT") else {
            return;
        };
        let start = std::time::Instant::now();
        let catalog = Catalog::load(Path::new(&path)).unwrap();
        let load = start.elapsed();
        let (_, mut doc) = fixture();
        let mut ids: Vec<_> = catalog
            .servants
            .keys()
            .copied()
            .filter(|&id| catalog.canonical(id) == id)
            .collect();
        ids.sort_unstable();
        let rows: Vec<_> = ids
            .into_iter()
            .take(300)
            .enumerate()
            .map(|(i, id)| {
                json!({"id":i+1,"svtId":id,"lv":90,"treasureDeviceLv1":5,"exceedCount":1,
                  "skillLv1":10,"skillLv2":10,"skillLv3":10})
            })
            .collect();
        doc["cache"]["replaced"]["userSvt"] = json!(rows);
        let raw = doc.to_string();
        let start = std::time::Instant::now();
        let data = project(raw.as_bytes(), &catalog).unwrap();
        eprintln!(
            "catalog={load:?}, 300 cards={} bytes, parse={:?}",
            raw.len(),
            start.elapsed()
        );
        assert_eq!(data["servants"].as_array().unwrap().len(), 300);
    }
}
