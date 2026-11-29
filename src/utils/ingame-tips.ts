/**
 * Loading screen tips of the game in the UI language. The backend downloads and caches
 * `ingame-tips.json` + the locstring and resolves the texts (`get_coh3_ingame_tips` in
 * src-tauri/src/coh3_data.rs), so only the tips themselves reach the webview.
 */
import { invoke } from "@tauri-apps/api/core";
import config from "../config";
import { DEFAULT_LANGUAGE } from "../i18n/languages";

export type IngameTip = {
  id: string;
  text: string;
};

// One promise per language, switching back and forth doesn't ask the backend again
const tipsCache: Record<string, Promise<IngameTip[]>> = {};

/** Tips with their text in the given UI language. Empty when the data is not available. */
export const getIngameTips = (language: string): Promise<IngameTip[]> => {
  if (!(language in tipsCache)) {
    tipsCache[language] = invoke<IngameTip[]>("get_coh3_ingame_tips", { locale: language }).catch(
      (e) => {
        // Don't remember a failure, the next mount tries again
        delete tipsCache[language];
        console.warn("[ingame-tips] Failed to load the tips", e);
        return [];
      },
    );
  }
  return tipsCache[language];
};

/** Seconds a tip stays on screen: time to read it, between 20 and 60 seconds. */
export const getTipDurationSeconds = (text: string) =>
  Math.min(60, Math.max(20, Math.round(12 + text.length / 7.5)));

/** The tips page on coh3stats.com, in the UI language. */
export const coh3statsTipsUrl = (language: string) =>
  language === DEFAULT_LANGUAGE
    ? `${config.COH3STATS_BASE_ULR}/wiki/tips`
    : `${config.COH3STATS_BASE_ULR}/${language}/wiki/tips`;
