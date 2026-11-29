use crate::coh3_data::*;
use std::fs;
use std::path::{Path, PathBuf};

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("coh3-data-test-{}-{}", name, std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn test_valid_data_tags() {
    assert!(is_valid_data_tag("v3.0.3-1"));
    assert!(is_valid_data_tag("v1.0.7-4"));
    assert!(!is_valid_data_tag(""));
    assert!(!is_valid_data_tag(".."));
    assert!(!is_valid_data_tag("../evil"));
    assert!(!is_valid_data_tag("v3/../../x"));
    assert!(!is_valid_data_tag(r"v3\x"));
    assert!(!is_valid_data_tag("C:x"));
    assert!(!is_valid_data_tag(&"v".repeat(65)));
}

#[test]
fn test_normalize_locale() {
    assert_eq!(normalize_locale("en"), Some("en"));
    assert_eq!(normalize_locale("zh-Hans"), Some("zh-hans"));
    assert_eq!(normalize_locale(" DE "), Some("de"));
    assert_eq!(normalize_locale("ko"), Some("ko"));
    assert_eq!(normalize_locale("FR"), Some("fr"));
    assert_eq!(normalize_locale("ru"), Some("ru"));
    assert_eq!(normalize_locale("ja"), None);
    assert_eq!(normalize_locale("../en"), None);
}

#[test]
fn test_all_files() {
    assert_eq!(
        all_files(),
        vec![
            "ingame-tips.json",
            "mp-maps.json",
            "locales/en-locstring.json",
            "locales/zh-hans-locstring.json",
            "locales/de-locstring.json",
            "locales/ko-locstring.json",
            "locales/fr-locstring.json",
            "locales/ru-locstring.json",
        ]
    );
}

#[test]
fn test_urls_and_paths() {
    assert_eq!(
        data_file_url("v3.0.3-1", "locales/en-locstring.json"),
        "https://data.coh3stats.com/cohstats/coh3-data/v3.0.3-1/data/locales/en-locstring.json"
    );
    let root = Path::new("root");
    assert_eq!(
        cache_file_path(root, "v3.0.3-1", "locales/de-locstring.json"),
        root.join("v3.0.3-1")
            .join("locales")
            .join("de-locstring.json.gz")
    );
    assert_eq!(
        cache_file_path(root, "v3.0.3-1", "mp-maps.json"),
        root.join("v3.0.3-1").join("mp-maps.json.gz")
    );
}

#[test]
fn test_compress_roundtrip() {
    let json = r#"{"1":"%1X%.%2Y%","300":"Error","utf8":"中文 Ä 한국어"}"#.repeat(200);
    let compressed = compress(json.as_bytes()).unwrap();
    assert!(compressed.len() < json.len() / 5);
    assert_eq!(decompress_to_string(&compressed).unwrap(), json);
    assert!(decompress_to_string(b"not gzip").is_err());
}

#[test]
fn test_write_atomic() {
    let dir = temp_dir("atomic");
    let path = dir.join("a").join("b.json.gz");
    write_atomic(&path, b"first").unwrap();
    write_atomic(&path, b"second").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"second");
    assert!(!dir.join("a").join("b.json.gz.tmp").exists());
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn test_newest_tag_and_cleanup() {
    let dir = temp_dir("tags");
    assert_eq!(newest_cached_tag(&dir), None);

    fs::create_dir_all(dir.join("v3.0.2-1")).unwrap();
    mark_tag_complete(&dir, "v3.0.2-1").unwrap();
    std::thread::sleep(std::time::Duration::from_millis(50));
    fs::create_dir_all(dir.join("v3.0.3-1")).unwrap();
    fs::create_dir_all(dir.join(".hidden")).unwrap();
    fs::write(dir.join("v9.9.9-9"), b"a file, not a tag folder").unwrap();

    // v3.0.3-1 is newer but its download didn't finish - the complete v3.0.2-1 wins
    assert!(!is_tag_complete(&dir, "v3.0.3-1"));
    assert_eq!(newest_cached_tag(&dir).as_deref(), Some("v3.0.2-1"));

    std::thread::sleep(std::time::Duration::from_millis(50));
    mark_tag_complete(&dir, "v3.0.3-1").unwrap();
    assert_eq!(newest_cached_tag(&dir).as_deref(), Some("v3.0.3-1"));

    remove_other_tags(&dir, "v3.0.3-1");
    assert!(dir.join("v3.0.3-1").is_dir());
    assert!(!dir.join("v3.0.2-1").exists());
    // Things which don't look like our tag folders are left alone
    assert!(dir.join(".hidden").is_dir());
    assert!(dir.join("v9.9.9-9").is_file());

    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn test_are_all_files_known() {
    let dir = temp_dir("known");
    let state = Coh3DataState::default();
    let tag = "v3.0.3-2";
    assert!(!are_all_files_known(&state, &dir, tag));

    for file in all_files() {
        write_atomic(&cache_file_path(&dir, tag, &file), b"x").unwrap();
    }
    assert!(are_all_files_known(&state, &dir, tag));

    fs::remove_file(cache_file_path(&dir, tag, "mp-maps.json")).unwrap();
    assert!(!are_all_files_known(&state, &dir, tag));

    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn test_is_valid_cache_file() {
    let dir = temp_dir("valid");
    let path = dir.join("file.json.gz");
    assert!(!is_valid_cache_file(&path)); // doesn't exist

    fs::write(&path, compress(br#"{"a": 1}"#).unwrap()).unwrap();
    assert!(is_valid_cache_file(&path));

    fs::write(&path, compress(b"{not json").unwrap()).unwrap();
    assert!(!is_valid_cache_file(&path));

    fs::write(&path, b"not gzip").unwrap();
    assert!(!is_valid_cache_file(&path));

    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn test_verified_cache_hit_without_network() {
    let dir = temp_dir("verified-hit");
    let state = Coh3DataState::default();
    let client = http_client().unwrap();
    // Not a real tag - a download attempt would end with a 404 and return None
    let tag = "v0.0.0-test";
    let path = cache_file_path(&dir, tag, "mp-maps.json");
    write_atomic(&path, &compress(br#"{"maps": []}"#).unwrap()).unwrap();

    let result = tauri::async_runtime::block_on(ensure_cached(
        &state,
        &client,
        &dir,
        tag,
        "mp-maps.json",
        true,
    ))
    .unwrap();
    assert_eq!(result, Some(path));

    fs::remove_dir_all(&dir).unwrap();
}

/// A corrupted cache file which can't be deleted must fail the verification and block the
/// completion of its tag - otherwise the old tags (the offline fallback) would be removed.
#[test]
fn test_undeletable_corrupted_file_blocks_completion() {
    let dir = temp_dir("undeletable");
    let state = Coh3DataState::default();
    let client = http_client().unwrap();
    let tag = "v0.0.0-test";
    for file in all_files() {
        write_atomic(
            &cache_file_path(&dir, tag, &file),
            &compress(b"{}").unwrap(),
        )
        .unwrap();
    }
    let corrupted = cache_file_path(&dir, tag, "mp-maps.json");
    fs::write(&corrupted, b"corrupted").unwrap();

    // Windows: an open handle without FILE_SHARE_DELETE blocks the delete (reads still work).
    // Unix: a file can't be deleted from a read-only folder.
    #[cfg(windows)]
    let lock_guard = {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 0x1;
        fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(&corrupted)
            .unwrap()
    };
    #[cfg(not(windows))]
    let set_folder_readonly = |readonly: bool| {
        use std::os::unix::fs::PermissionsExt;
        let folder = corrupted.parent().unwrap();
        let mode = if readonly { 0o555 } else { 0o755 };
        fs::set_permissions(folder, fs::Permissions::from_mode(mode)).unwrap();
    };
    #[cfg(not(windows))]
    set_folder_readonly(true);

    let result = tauri::async_runtime::block_on(ensure_cached(
        &state,
        &client,
        &dir,
        tag,
        "mp-maps.json",
        true,
    ));

    #[cfg(windows)]
    drop(lock_guard);
    #[cfg(not(windows))]
    set_folder_readonly(false);

    let error = result.unwrap_err();
    assert!(
        error.contains("Failed to delete corrupted cache"),
        "{}",
        error
    );
    assert!(corrupted.is_file());
    assert!(!are_all_files_known(&state, &dir, tag));

    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn test_parse_ingame_tips() {
    let tips = r#"{"tips": [
        {"id": "tipcover1", "path": "load_tips/tipcover1", "pbgid": 1, "locstring": "100",
         "category": "cover", "topic": "combat", "gameMode": null},
        {"id": "hoff_tipperks1", "path": "load_tips/hoff/hoff_tipperks1", "pbgid": 2,
         "locstring": "101", "category": "perks", "topic": "final_stand", "gameMode": "hoff"},
        {"id": "tipnull", "locstring": "102", "gameMode": null},
        {"id": "tipmissing", "locstring": "999", "gameMode": null},
        {"id": "tipempty", "locstring": "103", "gameMode": null},
        {"id": "tipcover1", "locstring": "104", "gameMode": null},
        {"id": "tipbreaks", "locstring": "105"},
        {"id": "tipescapedblank", "locstring": "106", "gameMode": null}
    ]}"#;
    let locstring = r#"{
        "100": " Use cover. ",
        "101": "Final Stand perk",
        "102": null,
        "103": "   ",
        "104": "Duplicate",
        "105": "Line one\\nLine two\\r\\nLine three\\n",
        "106": "\\n\\t\\r\\n"
    }"#;

    let parsed = parse_ingame_tips(tips, locstring).unwrap();
    assert_eq!(
        parsed,
        vec![
            IngameTip {
                id: "tipcover1".into(),
                text: "Use cover.".into()
            },
            IngameTip {
                id: "tipbreaks".into(),
                text: "Line one\nLine two\nLine three".into()
            },
        ]
    );
}

#[test]
fn test_parse_ingame_tips_only_final_stand() {
    // No generic tips - better the Final Stand ones than none
    let tips = r#"{"tips": [{"id": "hoff1", "locstring": "1", "gameMode": "hoff"}]}"#;
    let parsed = parse_ingame_tips(tips, r#"{"1": "Perk"}"#).unwrap();
    assert_eq!(parsed.len(), 1);
}

#[test]
fn test_parse_ingame_tips_invalid() {
    assert!(parse_ingame_tips("null", "{}").is_err());
    assert!(parse_ingame_tips(r#"{"tips": []}"#, "[]").is_err());
    assert_eq!(parse_ingame_tips("{}", "{}").unwrap(), vec![]);
}

/// Hits data.coh3stats.com - run with `cargo test coh3_data -- --ignored`
#[test]
#[ignore]
fn test_download_and_cache_real_files() {
    let dir = temp_dir("network");
    let state = Coh3DataState::default();
    let client = http_client().unwrap();
    let tag = "v3.0.3-2";

    tauri::async_runtime::block_on(async {
        let path = ensure_cached(
            &state,
            &client,
            &dir,
            tag,
            "locales/en-locstring.json",
            false,
        )
        .await
        .unwrap()
        .expect("en locstring exists");
        let json = decompress_to_string(&fs::read(&path).unwrap()).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed["300"], "Error");

        // Cached now - served from the disk
        let again = ensure_cached(
            &state,
            &client,
            &dir,
            tag,
            "locales/en-locstring.json",
            true,
        )
        .await
        .unwrap();
        assert_eq!(again, Some(path));

        let tips_path = ensure_cached(&state, &client, &dir, tag, "ingame-tips.json", false)
            .await
            .unwrap()
            .expect("ingame tips exist since v3.0.3-2");
        let tips: serde_json::Value =
            serde_json::from_str(&decompress_to_string(&fs::read(&tips_path).unwrap()).unwrap())
                .unwrap();
        assert!(!tips["tips"].as_array().unwrap().is_empty());

        // A corrupted cache file is downloaded again when verified
        fs::write(&tips_path, b"corrupted").unwrap();
        let fixed = ensure_cached(&state, &client, &dir, tag, "ingame-tips.json", true)
            .await
            .unwrap();
        assert_eq!(fixed.as_ref(), Some(&tips_path));
        assert!(is_valid_cache_file(&tips_path));

        // A file the tag doesn't ship (v3.0.3-1 had no ingame tips yet) is reported as
        // missing, not as an error
        let missing = ensure_cached(&state, &client, &dir, "v3.0.3-1", "ingame-tips.json", true)
            .await
            .unwrap();
        assert_eq!(missing, None);
    });

    fs::remove_dir_all(&dir).unwrap();
}
