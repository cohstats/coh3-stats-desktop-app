//! Downloads files of the coh3-data repository and keeps them in a disk cache.
//!
//! `https://data.coh3stats.com/cohstats/coh3-data/{dataTag}/data/{file}`
//!
//! The data tag of the latest patch comes from the map stats API (`latestPatchDataTag`, see
//! `map_stats.rs`). A file of a given data tag never changes, so once a file is on disk it is
//! never downloaded again. When a new data tag shows up, its files are downloaded; once all
//! of them are cached, the tag is marked complete (`.complete`) and the folders of the older
//! tags are deleted. Only complete tags are used as the offline fallback.
//!
//! The files are stored gzip compressed (`<app cache dir>/coh3-data/{dataTag}/{file}.gz`) -
//! the locstring files shrink from ~4MB to under 1MB.
//!
//! Not every data tag ships every file (eg. `ingame-tips.json` is missing in older tags). A 404
//! is not an error: the file is reported as missing (`null` to the frontend) and the 404 is
//! remembered for the rest of the session.

use crate::config::{COH3_DATA_BASE_URL, COH3_DATA_CACHE_DIR};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use log::{error, info, warn};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tokio::sync::watch;

const REQUEST_TIMEOUT_SECS: u64 = 120;
/// How long a command waits for the data tag before giving up. The map stats request alone
/// may take up to 60 seconds.
const WAIT_FOR_TAG_SECS: u64 = 90;

/// Empty file written into a data tag folder once all its files are cached. Only complete
/// tags are used as the offline fallback.
pub const COMPLETE_MARKER: &str = ".complete";

/// Event emitted when all the files of the current data tag are cached.
pub const COH3_DATA_READY_EVENT: &str = "coh3-data-ready";

/// Files under `data/` which are downloaded for every data tag.
pub const DATA_FILES: &[&str] = &["ingame-tips.json", "mp-maps.json"];

/// Locales whose locstring files are downloaded (`data/locales/{locale}-locstring.json`).
pub const LOCALES: &[&str] = &["en", "zh-hans", "de", "ko", "fr", "ru"];

/// Where we are with the data tag.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DataTagStatus {
    /// Map stats are still being loaded.
    Pending,
    Ready(String),
    /// No data tag from the API and nothing in the disk cache.
    Unavailable,
}

pub struct Coh3DataState {
    tag: watch::Sender<DataTagStatus>,
    /// One lock per file, so the startup prefetch and a command never download the same file twice.
    download_locks: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// `{tag}/{file}` which returned 404 in this session.
    missing: Mutex<HashSet<String>>,
    /// `{tag}/{file}` which failed the verification and couldn't be deleted. They block the
    /// completion of their tag for the rest of the session.
    broken: Mutex<HashSet<String>>,
    /// Tags whose startup prefetch finished - their cached files were verified. A tag can't
    /// complete before that, not even from a read.
    verified: Mutex<HashSet<String>>,
    /// Tags which were completed (marker written, old tags removed, event sent) in this session.
    completed: Mutex<HashSet<String>>,
}

impl Default for Coh3DataState {
    fn default() -> Self {
        Self {
            tag: watch::channel(DataTagStatus::Pending).0,
            download_locks: Mutex::new(HashMap::new()),
            missing: Mutex::new(HashSet::new()),
            broken: Mutex::new(HashSet::new()),
            verified: Mutex::new(HashSet::new()),
            completed: Mutex::new(HashSet::new()),
        }
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| {
        warn!("Coh3DataState mutex was poisoned, recovering");
        poisoned.into_inner()
    })
}

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------

/// The data tag comes from the network and ends up as a folder name - only allow what real tags
/// look like (`v3.0.3-1`), so it can never escape the cache folder.
pub fn is_valid_data_tag(tag: &str) -> bool {
    !tag.is_empty()
        && tag.len() <= 64
        && !tag.starts_with('.')
        && tag
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
}

/// Normalizes a locale (`zh-Hans` -> `zh-hans`) and returns it when we download it.
pub fn normalize_locale(locale: &str) -> Option<&'static str> {
    let locale = locale.trim().to_ascii_lowercase();
    LOCALES.iter().copied().find(|l| *l == locale)
}

/// Path of a locstring file relative to `data/`.
pub fn locstring_file(locale: &str) -> String {
    format!("locales/{}-locstring.json", locale)
}

/// Every file (relative to `data/`) which is cached for a data tag.
pub fn all_files() -> Vec<String> {
    DATA_FILES
        .iter()
        .map(|f| f.to_string())
        .chain(LOCALES.iter().map(|l| locstring_file(l)))
        .collect()
}

pub fn data_file_url(tag: &str, file: &str) -> String {
    format!("{}/{}/data/{}", COH3_DATA_BASE_URL, tag, file)
}

/// `<root>/{tag}/{file}.gz`
pub fn cache_file_path(root: &Path, tag: &str, file: &str) -> PathBuf {
    let mut path = root.join(tag);
    for part in file.split('/') {
        path.push(part);
    }
    let file_name = format!(
        "{}.gz",
        path.file_name().unwrap_or_default().to_string_lossy()
    );
    path.set_file_name(file_name);
    path
}

pub fn compress(data: &[u8]) -> std::io::Result<Vec<u8>> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(data)?;
    encoder.finish()
}

pub fn decompress_to_string(data: &[u8]) -> std::io::Result<String> {
    let mut decoder = GzDecoder::new(data);
    let mut out = String::new();
    decoder.read_to_string(&mut out)?;
    Ok(out)
}

/// Writes through a temp file + rename, so a crash never leaves a half written file which
/// would then be treated as cached forever.
pub fn write_atomic(path: &Path, data: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, data)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

/// Whether the cached file can be decompressed and is valid JSON.
pub fn is_valid_cache_file(path: &Path) -> bool {
    fs::read(path)
        .and_then(|data| decompress_to_string(&data))
        .is_ok_and(|json| serde_json::from_str::<serde::de::IgnoredAny>(&json).is_ok())
}

pub fn is_tag_complete(root: &Path, tag: &str) -> bool {
    root.join(tag).join(COMPLETE_MARKER).is_file()
}

pub fn mark_tag_complete(root: &Path, tag: &str) -> std::io::Result<()> {
    let dir = root.join(tag);
    fs::create_dir_all(&dir)?;
    fs::write(dir.join(COMPLETE_MARKER), b"")
}

/// The most recently modified complete data tag folder in the cache - used when we are offline.
/// A tag whose download didn't finish is skipped, the previous complete one is used instead.
pub fn newest_cached_tag(root: &Path) -> Option<String> {
    fs::read_dir(root)
        .ok()?
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| {
            let name = entry.file_name().to_str()?.to_string();
            if !is_valid_data_tag(&name) || !is_tag_complete(root, &name) {
                return None;
            }
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((modified, name))
        })
        .max()
        .map(|(_, name)| name)
}

/// Deletes the folders of all the data tags except `keep`.
pub fn remove_other_tags(root: &Path, keep: &str) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if path.is_dir() && name != keep && is_valid_data_tag(name) {
            match fs::remove_dir_all(&path) {
                Ok(()) => info!("Removed old coh3-data cache {}", name),
                Err(e) => warn!("Failed to remove old coh3-data cache {}: {}", name, e),
            }
        }
    }
}

/// A loading screen tip with its text in the requested language - all the frontend needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct IngameTip {
    pub id: String,
    pub text: String,
}

#[derive(Deserialize)]
struct RawIngameTipsFile {
    #[serde(default)]
    tips: Vec<RawIngameTip>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawIngameTip {
    id: String,
    locstring: String,
    /// `hoff` for the Final Stand tips, `null` for the generic ones.
    #[serde(default)]
    game_mode: Option<String>,
}

/// The game escapes line breaks in the locstrings.
fn unescape_locstring_text(text: &str) -> String {
    text.replace("\\r\\n", "\n")
        .replace("\\r", "\n")
        .replace("\\n", "\n")
        .replace("\\t", "\t")
}

/// Resolves the texts of the tips in `ingame-tips.json` against a locstring file.
///
/// Only the generic tips are returned - the app is about multiplayer games and the Final Stand
/// tips would only confuse (all tips when there are no generic ones). Tips without a text in the
/// locstring are left out, as are duplicates.
pub fn parse_ingame_tips(tips_json: &str, locstring_json: &str) -> Result<Vec<IngameTip>, String> {
    let file: RawIngameTipsFile = serde_json::from_str(tips_json)
        .map_err(|e| format!("Failed to parse ingame-tips.json: {}", e))?;
    let locstring: HashMap<String, Option<String>> = serde_json::from_str(locstring_json)
        .map_err(|e| format!("Failed to parse the locstring: {}", e))?;

    let has_generic = file.tips.iter().any(|t| t.game_mode.is_none());
    let mut seen = HashSet::new();

    Ok(file
        .tips
        .into_iter()
        .filter(|tip| !has_generic || tip.game_mode.is_none())
        .filter_map(|tip| {
            // Unescape first - a text of only `\n`s would otherwise pass as not empty
            let text = unescape_locstring_text(locstring.get(&tip.locstring)?.as_deref()?);
            let text = text.trim();
            if text.is_empty() || !seen.insert(tip.id.clone()) {
                return None;
            }
            Some(IngameTip {
                id: tip.id,
                text: text.to_string(),
            })
        })
        .collect())
}

// ---------------------------------------------------------------------------------------------
// Download + cache
// ---------------------------------------------------------------------------------------------

fn cache_root<R: Runtime>(handle: &AppHandle<R>) -> Result<PathBuf, String> {
    handle
        .path()
        .app_cache_dir()
        .map(|p| p.join(COH3_DATA_CACHE_DIR))
        .map_err(|e| format!("Could not determine app cache directory: {}", e))
}

pub(crate) fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| e.to_string())
}

/// Downloads the file. `Ok(None)` when the data tag doesn't have it (404).
pub(crate) async fn download(
    client: &reqwest::Client,
    url: &str,
) -> Result<Option<Vec<u8>>, String> {
    let response = client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let response = response.error_for_status().map_err(|e| e.to_string())?;
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;

    // Never cache something which isn't valid JSON - it would stay in the cache forever.
    serde_json::from_slice::<serde::de::IgnoredAny>(&bytes)
        .map_err(|e| format!("Invalid JSON: {}", e))?;

    Ok(Some(bytes.to_vec()))
}

fn file_lock(state: &Coh3DataState, key: &str) -> Arc<tokio::sync::Mutex<()>> {
    lock(&state.download_locks)
        .entry(key.to_string())
        .or_default()
        .clone()
}

/// Makes sure the file is in the disk cache, downloading it when needed.
/// Returns the path of the cached file, or `None` when the data tag doesn't have the file.
///
/// With `verify`, a cached file is decompressed and parsed first, and downloaded again when it
/// is corrupted. Reads skip that - they decompress the file anyway and handle corruption.
pub(crate) async fn ensure_cached(
    state: &Coh3DataState,
    client: &reqwest::Client,
    root: &Path,
    tag: &str,
    file: &str,
    verify: bool,
) -> Result<Option<PathBuf>, String> {
    let path = cache_file_path(root, tag, file);
    let key = format!("{}/{}", tag, file);

    if verify && path.is_file() {
        let file_lock = file_lock(state, &key);
        let _guard = file_lock.lock().await;
        let check_path = path.clone();
        let valid = tauri::async_runtime::spawn_blocking(move || is_valid_cache_file(&check_path))
            .await
            .unwrap_or(false);
        if !valid {
            warn!("Corrupted coh3-data cache {}, downloading it again", key);
            if let Err(e) = fs::remove_file(&path) {
                lock(&state.broken).insert(key.clone());
                return Err(format!("Failed to delete corrupted cache {}: {}", key, e));
            }
        }
    }

    let is_known = || path.is_file() || lock(&state.missing).contains(&key);
    if is_known() {
        return Ok(path.is_file().then_some(path));
    }

    let file_lock = file_lock(state, &key);
    let _guard = file_lock.lock().await;

    // Someone else may have downloaded it while we were waiting for the lock
    if is_known() {
        return Ok(path.is_file().then_some(path));
    }

    let url = data_file_url(tag, file);
    match download(client, &url).await? {
        Some(bytes) => {
            let compressed = compress(&bytes).map_err(|e| e.to_string())?;
            write_atomic(&path, &compressed).map_err(|e| e.to_string())?;
            info!(
                "Cached coh3-data {} ({} kB -> {} kB on disk)",
                key,
                bytes.len() / 1024,
                compressed.len() / 1024
            );
            Ok(Some(path))
        }
        None => {
            info!("coh3-data {} doesn't exist (404)", key);
            lock(&state.missing).insert(key);
            Ok(None)
        }
    }
}

/// Downloads every file of the data tag which isn't cached yet, then removes the old tags.
async fn prefetch<R: Runtime>(handle: AppHandle<R>, tag: String) {
    let (root, client) = match (cache_root(&handle), http_client()) {
        (Ok(root), Ok(client)) => (root, client),
        (Err(e), _) | (_, Err(e)) => {
            error!("Can't prefetch coh3-data: {}", e);
            return;
        }
    };

    let tasks: Vec<_> = all_files()
        .into_iter()
        .map(|file| {
            let (handle, client, root, tag) =
                (handle.clone(), client.clone(), root.clone(), tag.clone());
            tauri::async_runtime::spawn(async move {
                let state = handle.state::<Coh3DataState>();
                let result = ensure_cached(&state, &client, &root, &tag, &file, true).await;
                (file, result)
            })
        })
        .collect();

    for task in tasks {
        match task.await {
            Ok((_, Ok(_))) => {}
            Ok((file, Err(e))) => {
                error!("Failed to cache coh3-data {}/{}: {}", tag, file, e);
                sentry::capture_message(
                    &format!("coh3-data download error {}/{}: {}", tag, file, e),
                    sentry::Level::Warning,
                );
            }
            Err(e) => error!("coh3-data prefetch task failed: {}", e),
        }
    }

    let state = handle.state::<Coh3DataState>();
    lock(&state.verified).insert(tag.clone());

    // Some file failed (eg. offline) - rather serve the whole previous complete tag than fail
    // the requests for the missing files. The new tag is tried again on the next start.
    if !are_all_files_known(&state, &root, &tag) && !is_tag_complete(&root, &tag) {
        if let Some(fallback) = newest_cached_tag(&root) {
            warn!(
                "coh3-data {} is incomplete, falling back to the cached {}",
                tag, fallback
            );
            state.tag.send_replace(DataTagStatus::Ready(fallback));
            return;
        }
    }

    // When some file failed, a later read may download it and complete the tag instead.
    complete_tag_if_done(&handle, &root, &tag);
}

/// Whether every file of the tag is cached or known to be missing (404).
pub(crate) fn are_all_files_known(state: &Coh3DataState, root: &Path, tag: &str) -> bool {
    let missing = lock(&state.missing);
    let broken = lock(&state.broken);
    all_files().iter().all(|file| {
        let key = format!("{}/{}", tag, file);
        if broken.contains(&key) {
            return false;
        }
        cache_file_path(root, tag, file).is_file() || missing.contains(&key)
    })
}

/// Once every file of the tag is known: marks the tag complete, removes the older tags (they are
/// the offline fallback until then) and emits [`COH3_DATA_READY_EVENT`]. Runs once per tag.
fn complete_tag_if_done<R: Runtime>(handle: &AppHandle<R>, root: &Path, tag: &str) {
    let state = handle.state::<Coh3DataState>();
    if !lock(&state.verified).contains(tag)
        || lock(&state.completed).contains(tag)
        || !are_all_files_known(&state, root, tag)
    {
        return;
    }
    // The prefetch and a read may race here - only the first one to insert completes the tag
    if !lock(&state.completed).insert(tag.to_string()) {
        return;
    }

    if let Err(e) = mark_tag_complete(root, tag) {
        // Without the marker the tag isn't an offline fallback - keep the old tags, retry later
        warn!("Failed to mark coh3-data {} as complete: {}", tag, e);
        lock(&state.completed).remove(tag);
        return;
    }
    remove_other_tags(root, tag);
    info!("coh3-data {} is cached", tag);
    if let Err(e) = handle.emit(COH3_DATA_READY_EVENT, tag) {
        warn!("Failed to emit {}: {}", COH3_DATA_READY_EVENT, e);
    }
}

/// Called once the map stats are loaded (from the API or the cache). Picks the data tag and
/// starts downloading its files in the background.
pub fn on_map_stats<R: Runtime>(handle: &AppHandle<R>, map_stats: Option<&Value>) {
    let from_api = map_stats
        .and_then(|data| data.get("latestPatchDataTag"))
        .and_then(Value::as_str)
        .filter(|tag| {
            let valid = is_valid_data_tag(tag);
            if !valid {
                warn!("Ignoring invalid coh3-data tag {:?}", tag);
            }
            valid
        })
        .map(str::to_string);

    let tag = from_api.or_else(|| {
        let cached = cache_root(handle).ok().and_then(|r| newest_cached_tag(&r));
        if let Some(tag) = &cached {
            info!("No coh3-data tag from the API, using the cached {}", tag);
        }
        cached
    });

    let state = handle.state::<Coh3DataState>();
    match tag {
        Some(tag) => {
            info!("coh3-data tag: {}", tag);
            state.tag.send_replace(DataTagStatus::Ready(tag.clone()));
            tauri::async_runtime::spawn(prefetch(handle.clone(), tag));
        }
        None => {
            error!("No coh3-data tag available");
            state.tag.send_replace(DataTagStatus::Unavailable);
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

async fn wait_for_tag(state: &Coh3DataState) -> Result<String, String> {
    let mut rx = state.tag.subscribe();
    let status = tokio::time::timeout(
        Duration::from_secs(WAIT_FOR_TAG_SECS),
        rx.wait_for(|s| *s != DataTagStatus::Pending),
    )
    .await
    .map_err(|_| "Timed out waiting for the coh3-data tag".to_string())?
    .map_err(|e| e.to_string())?
    .clone();

    match status {
        DataTagStatus::Ready(tag) => Ok(tag),
        _ => Err("The coh3-data tag is not available".to_string()),
    }
}

/// Returns the JSON text of the file, or `None` when the data tag doesn't have the file.
async fn read_file_text<R: Runtime>(
    handle: &AppHandle<R>,
    file: &str,
) -> Result<Option<String>, String> {
    let state = handle.state::<Coh3DataState>();
    let tag = wait_for_tag(&state).await?;
    let root = cache_root(handle)?;
    let client = http_client()?;

    let cached = ensure_cached(&state, &client, &root, &tag, file, false).await?;
    // This read may have downloaded the last file the prefetch failed on
    complete_tag_if_done(handle, &root, &tag);
    let Some(path) = cached else {
        return Ok(None);
    };

    let read = || -> std::io::Result<String> { decompress_to_string(&fs::read(&path)?) };
    match read() {
        Ok(json) => Ok(Some(json)),
        Err(e) => {
            // Corrupted cache file - delete it, the next call downloads it again
            error!("Corrupted coh3-data cache {:?}: {}", path, e);
            let _ = fs::remove_file(&path);
            Err(format!("Failed to read cached {}: {}", file, e))
        }
    }
}

/// Returns the content of the file as JSON (parsed on the JS side, Rust only passes the text
/// through), or `null` when the data tag doesn't have the file.
async fn read_file<R: Runtime>(handle: &AppHandle<R>, file: &str) -> Result<Response, String> {
    let json = read_file_text(handle, file).await?;
    Ok(Response::new(json.unwrap_or_else(|| "null".to_string())))
}

/// Data tag of the coh3-data files in use, `null` while it's not known yet.
#[tauri::command]
pub fn get_coh3_data_tag<R: Runtime>(handle: AppHandle<R>) -> Option<String> {
    match &*handle.state::<Coh3DataState>().tag.borrow() {
        DataTagStatus::Ready(tag) => Some(tag.clone()),
        _ => None,
    }
}

/// One of [`DATA_FILES`], eg. `invoke("get_coh3_data_file", { file: "mp-maps.json" })`.
#[tauri::command]
pub async fn get_coh3_data_file<R: Runtime>(
    handle: AppHandle<R>,
    file: String,
) -> Result<Response, String> {
    if !DATA_FILES.contains(&file.as_str()) {
        return Err(format!("Unknown coh3-data file {:?}", file));
    }
    read_file(&handle, &file).await
}

/// Locstring of one of [`LOCALES`], eg. `invoke("get_coh3_locstring", { locale: "de" })`.
#[tauri::command]
pub async fn get_coh3_locstring<R: Runtime>(
    handle: AppHandle<R>,
    locale: String,
) -> Result<Response, String> {
    let locale =
        normalize_locale(&locale).ok_or_else(|| format!("Unsupported locale {:?}", locale))?;
    read_file(&handle, &locstring_file(locale)).await
}

/// Loading screen tips with their texts in the given locale, eg.
/// `invoke("get_coh3_ingame_tips", { locale: "de" })`. Falls back to English for a locale we
/// don't download or whose locstring is missing. Empty when the data tag has no tips file.
#[tauri::command]
pub async fn get_coh3_ingame_tips<R: Runtime>(
    handle: AppHandle<R>,
    locale: String,
) -> Result<Vec<IngameTip>, String> {
    let Some(tips_json) = read_file_text(&handle, "ingame-tips.json").await? else {
        return Ok(Vec::new());
    };

    let locale = normalize_locale(&locale).unwrap_or("en");
    let mut locstring_json = read_file_text(&handle, &locstring_file(locale)).await?;
    if locstring_json.is_none() && locale != "en" {
        locstring_json = read_file_text(&handle, &locstring_file("en")).await?;
    }
    let Some(locstring_json) = locstring_json else {
        return Ok(Vec::new());
    };

    // The locstring has megabytes, keep its parsing off the async runtime
    tauri::async_runtime::spawn_blocking(move || parse_ingame_tips(&tips_json, &locstring_json))
        .await
        .map_err(|e| e.to_string())?
}
