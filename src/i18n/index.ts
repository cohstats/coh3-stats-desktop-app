import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LANGUAGE, detectSystemLanguage, LanguageCode } from "./languages";

import enCommon from "./locales/en/common.json";
import enSettings from "./locales/en/settings.json";
import enGame from "./locales/en/game.json";
import enRecentGames from "./locales/en/recentGames.json";
import enLeaderboards from "./locales/en/leaderboards.json";
import enAbout from "./locales/en/about.json";
import enReplays from "./locales/en/replays.json";

import deCommon from "./locales/de/common.json";
import deSettings from "./locales/de/settings.json";
import deGame from "./locales/de/game.json";
import deRecentGames from "./locales/de/recentGames.json";
import deLeaderboards from "./locales/de/leaderboards.json";
import deAbout from "./locales/de/about.json";
import deReplays from "./locales/de/replays.json";

import koCommon from "./locales/ko/common.json";
import koSettings from "./locales/ko/settings.json";
import koGame from "./locales/ko/game.json";
import koRecentGames from "./locales/ko/recentGames.json";
import koLeaderboards from "./locales/ko/leaderboards.json";
import koAbout from "./locales/ko/about.json";
import koReplays from "./locales/ko/replays.json";

import zhHansCommon from "./locales/zh-Hans/common.json";
import zhHansSettings from "./locales/zh-Hans/settings.json";
import zhHansGame from "./locales/zh-Hans/game.json";
import zhHansRecentGames from "./locales/zh-Hans/recentGames.json";
import zhHansLeaderboards from "./locales/zh-Hans/leaderboards.json";
import zhHansAbout from "./locales/zh-Hans/about.json";
import zhHansReplays from "./locales/zh-Hans/replays.json";

// Translations are bundled into the app (no network/fs loading), split into one
// namespace per screen, the same way as coh3stats.com. English is the source of truth.
// To add a namespace: add <ns>.json for every language and register it here.
// The in-game overlay and the OBS streamer overlay are intentionally not translated.
export const defaultNS = "common";

export const resources = {
  en: {
    common: enCommon,
    settings: enSettings,
    game: enGame,
    recentGames: enRecentGames,
    leaderboards: enLeaderboards,
    about: enAbout,
    replays: enReplays,
  },
  de: {
    common: deCommon,
    settings: deSettings,
    game: deGame,
    recentGames: deRecentGames,
    leaderboards: deLeaderboards,
    about: deAbout,
    replays: deReplays,
  },
  ko: {
    common: koCommon,
    settings: koSettings,
    game: koGame,
    recentGames: koRecentGames,
    leaderboards: koLeaderboards,
    about: koAbout,
    replays: koReplays,
  },
  "zh-Hans": {
    common: zhHansCommon,
    settings: zhHansSettings,
    game: zhHansGame,
    recentGames: zhHansRecentGames,
    leaderboards: zhHansLeaderboards,
    about: zhHansAbout,
    replays: zhHansReplays,
  },
} as const satisfies Record<LanguageCode, unknown>;

i18n.use(initReactI18next).init({
  resources,
  // Start with the system language so there is no flash of English while the
  // saved language is read from the config store (see LanguageSync).
  lng: detectSystemLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  defaultNS,
  ns: Object.keys(resources.en),
  // Resources are bundled, so init synchronously and render translated text right away.
  initAsync: false,
  interpolation: {
    // React already escapes rendered values
    escapeValue: false,
  },
});

i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
