import React, { createContext, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { MpMap, MpMapsFile, parseMpMapsFile } from "../utils/mp-maps";

/** Same name as `COH3_DATA_READY_EVENT` in `src-tauri/src/coh3_data.rs`. */
const COH3_DATA_READY_EVENT = "coh3-data-ready";

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 5000;

/**
 * The multiplayer maps data (`mp-maps.json`), keyed by map id. Empty while it's loading and when it
 * couldn't be loaded - every consumer has to work without it.
 */
const MpMapsContext = createContext<Record<string, MpMap>>({});

const MpMapsProvider = ({ children }: React.PropsWithChildren) => {
  const [maps, setMaps] = useState<Record<string, MpMap>>({});

  useEffect(() => {
    let isMounted = true;
    let loaded = false;
    let loading = false;
    let retryCount = 0;
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      if (loaded || loading) return;
      loading = true;
      try {
        // The backend waits for the data tag and downloads the file when it's not cached yet.
        const file = await invoke<MpMapsFile | null>("get_coh3_data_file", {
          file: "mp-maps.json",
        });
        if (!isMounted) return;
        const parsed = parseMpMapsFile(file);
        if (Object.keys(parsed).length > 0) {
          loaded = true;
          setMaps(parsed);
          return;
        }
        console.warn("mp-maps.json is not available for the current data tag");
      } catch (e) {
        console.error("Failed to load mp-maps.json", e);
        if (isMounted && retryCount < MAX_RETRIES) {
          retryCount++;
          retryTimeout = setTimeout(load, retryCount * RETRY_DELAY_MS);
        }
      } finally {
        loading = false;
      }
    };

    load();
    // A new data tag finished downloading - try again in case the first attempt failed (offline start).
    const unlisten = listen(COH3_DATA_READY_EVENT, () => load());

    return () => {
      isMounted = false;
      clearTimeout(retryTimeout);
      unlisten.then((f) => f());
    };
  }, []);

  return <MpMapsContext.Provider value={maps}>{children}</MpMapsContext.Provider>;
};

export { MpMapsContext, MpMapsProvider };
