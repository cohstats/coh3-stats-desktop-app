use crate::config::{MAP_STATS_API_URL, MAP_STATS_CACHE_FILENAME};
use log::{error, info, warn};
use serde_json::Value;
use std::fs;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime};

const REQUEST_TIMEOUT_SECS: u64 = 60;
const CACHE_MAX_AGE_HOURS: u64 = 12;

/// State for storing map stats data
#[derive(Debug, Default)]
pub struct MapStatsState {
    pub data: Mutex<Option<Value>>,
}

/// Fetches map stats from the API
pub async fn fetch_map_stats() -> Result<Value, reqwest::Error> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()?;

    let response = client
        .get(MAP_STATS_API_URL)
        .header("Accept-Encoding", "gzip, deflate, br")
        .header("Accept", "application/json")
        .send()
        .await?
        .error_for_status()?;

    response.json::<Value>().await
}

/// True for errors caused by the connection (offline, DNS, firewall, timeout, dropped body),
/// as opposed to errors on the API side (bad status, invalid JSON).
pub fn is_network_error(e: &reqwest::Error) -> bool {
    e.is_connect() || e.is_timeout() || e.is_request() || e.is_body()
}

/// Gets the cache file path
pub fn get_cache_path<R: Runtime>(handle: &AppHandle<R>) -> Option<std::path::PathBuf> {
    handle.path().app_data_dir().ok().map(|mut p| {
        p.push(MAP_STATS_CACHE_FILENAME);
        p
    })
}

/// Saves map stats data to cache file
pub fn save_to_cache<R: Runtime>(
    handle: &AppHandle<R>,
    data: &Value,
) -> Result<(), std::io::Error> {
    let path = get_cache_path(handle).ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::NotFound,
            "Could not determine app data directory for cache",
        )
    })?;

    // Ensure parent directory exists
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json_string = serde_json::to_string(data)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    fs::write(path, json_string)
}

/// Loads map stats data from cache file
pub fn load_from_cache<R: Runtime>(handle: &AppHandle<R>) -> Option<Value> {
    let path = get_cache_path(handle)?;
    let content = fs::read_to_string(path).ok()?;
    serde_json::from_str(&content).ok()
}

/// Checks if the cache file is older than the maximum age
pub fn is_cache_stale<R: Runtime>(handle: &AppHandle<R>) -> bool {
    let max_age = Duration::from_secs(CACHE_MAX_AGE_HOURS * 60 * 60);

    let Some(path) = get_cache_path(handle) else {
        return true; // No path means we should fetch
    };

    let Ok(metadata) = fs::metadata(&path) else {
        return true; // File doesn't exist or can't be read
    };

    let Ok(modified) = metadata.modified() else {
        return true; // Can't get modification time
    };

    let Ok(elapsed) = modified.elapsed() else {
        return true; // Time went backwards somehow
    };

    elapsed > max_age
}

/// Helper to safely lock the mutex, recovering from poison if needed
fn lock_state_data(state: &MapStatsState) -> std::sync::MutexGuard<'_, Option<Value>> {
    state.data.lock().unwrap_or_else(|poisoned| {
        warn!("MapStatsState mutex was poisoned, recovering");
        poisoned.into_inner()
    })
}

/// Initializes map stats fetching (non-blocking, called from setup)
pub fn init_map_stats<R: Runtime>(handle: AppHandle<R>) {
    tauri::async_runtime::spawn(async move {
        let data = load_map_stats(&handle).await;
        // The map stats carry the data tag of the latest patch - start the coh3-data download
        crate::coh3_data::on_map_stats(&handle, data.as_ref());
        *lock_state_data(&handle.state::<MapStatsState>()) = data;
    });
}

/// Loads the map stats from the fresh cache, the API, or the stale cache - in this order.
async fn load_map_stats<R: Runtime>(handle: &AppHandle<R>) -> Option<Value> {
    // Check if cache is fresh (less than 12 hours old)
    if !is_cache_stale(handle) {
        if let Some(cached_data) = load_from_cache(handle) {
            info!(
                "Loaded map stats from fresh cache (less than {} hours old)",
                CACHE_MAX_AGE_HOURS
            );
            return Some(cached_data);
        }
    }

    // Cache is stale or doesn't exist, fetch from API
    match fetch_map_stats().await {
        Ok(data) => {
            info!("Successfully fetched map stats from API");
            // Save to cache
            if let Err(e) = save_to_cache(handle, &data) {
                error!("Failed to save map stats to cache: {}", e);
                sentry::capture_message(
                    &format!("Map stats cache save error: {}", e),
                    sentry::Level::Warning,
                );
            }
            Some(data)
        }
        Err(e) => {
            // Connection problems / timeouts are on the user's side (offline, firewall, ...),
            // so they are only logged locally and not sent to Sentry.
            let network_error = is_network_error(&e);
            if network_error {
                warn!("Failed to fetch map stats from API (network): {}", e);
            } else {
                error!("Failed to fetch map stats from API: {}", e);
                sentry::capture_message(
                    &format!("Map stats API fetch error: {}", e),
                    sentry::Level::Error,
                );
            }

            // Try to load from cache (even if stale, better than nothing)
            let cached_data = load_from_cache(handle);
            if cached_data.is_some() {
                info!("Loaded map stats from stale cache after API failure");
            } else {
                error!("Failed to load map stats from cache");
                if !network_error {
                    sentry::capture_message(
                        "Map stats cache load failed after API failure",
                        sentry::Level::Error,
                    );
                }
            }
            cached_data
        }
    }
}

/// Tauri command to get map stats data
#[tauri::command]
pub fn get_map_stats<R: Runtime>(handle: AppHandle<R>) -> Option<Value> {
    let state = handle.state::<MapStatsState>();
    let data = lock_state_data(&state).clone();
    data
}
