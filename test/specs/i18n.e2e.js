import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import testHelpers from "../helpers/test-helpers.js";
import { NavigationPage, SettingsPage } from "../helpers/pages/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_I18N = path.resolve(__dirname, "../../src/i18n");

/**
 * The expected values come from the app's own sources, so the test doesn't need
 * updating when a translation changes or a language is added.
 */
const LANGUAGES = [
  ...fs
    .readFileSync(path.join(SRC_I18N, "languages.ts"), "utf8")
    .matchAll(/\{ code: "([^"]+)", label: "([^"]+)", flag: "([^"]+)" \}/g),
].map(([, code, label, flag]) => ({ code, label, flag }));

const readLocale = (code, namespace) =>
  JSON.parse(fs.readFileSync(path.join(SRC_I18N, "locales", code, `${namespace}.json`), "utf8"));

const flattenKeys = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === "object" ? flattenKeys(value, full) : [full];
  });

// Every key of every English namespace - a key shown as text means a missing translation
const ALL_KEYS = fs
  .readdirSync(path.join(SRC_I18N, "locales", "en"))
  .flatMap((file) => flattenKeys(readLocale("en", path.basename(file, ".json"))))
  .map((key) => key.replace(/_(zero|one|two|few|many|other)$/, ""));

const NAV = {
  "nav-game": "game",
  "nav-recent-games": "recentGames",
  "nav-leaderboards": "leaderboards",
  "nav-settings": "settings",
  "nav-replays": "replays",
  "nav-about": "about",
};

const ENGLISH = LANGUAGES.find((l) => l.code === "en");
const OTHER_LANGUAGES = LANGUAGES.filter((l) => l.code !== "en");

const readConfig = () => JSON.parse(fs.readFileSync(testHelpers.getConfigFilePath(), "utf8"));

const writeConfig = (values) =>
  fs.writeFileSync(
    testHelpers.getConfigFilePath(),
    JSON.stringify({ ...readConfig(), ...values }, null, 2),
  );

const getHtmlLang = () => browser.execute(() => document.documentElement.lang);

const getNavLabel = async (testId) => (await NavigationPage.getByTestId(testId)).getText();

const waitForLanguage = (code, timeout = 10000) =>
  browser.waitUntil(async () => (await getHtmlLang()) === code, {
    timeout,
    timeoutMsg: `UI language did not switch to "${code}"`,
  });

const openSettings = async () => {
  await NavigationPage.navigateToSettings();
  await SettingsPage.waitForPageLoad(15000);
};

/** Closes the app and starts it again (new tauri-driver session) */
const restartApp = async () => {
  await browser.reloadSession();
  await testHelpers.switchToMainWindow();
  await (await NavigationPage.getByTestId("nav-settings")).waitForExist({ timeout: 30000 });
};

describe("Translations", () => {
  before(async () => {
    expect(LANGUAGES.length).toBeGreaterThan(1);
    await (await NavigationPage.getByTestId("nav-settings")).waitForExist({ timeout: 30000 });
    await openSettings();
  });

  after(async () => {
    // Leave the app in English for the other specs
    await openSettings();
    await SettingsPage.selectLanguage(ENGLISH.label);
    await waitForLanguage("en");
  });

  it("Should list every supported language in the language dropdown", async () => {
    const labels = await SettingsPage.getLanguageOptionLabels();
    expect(labels).toEqual(LANGUAGES.map((l) => l.label));
  });

  it("Should have the same keys in every language", () => {
    const englishByNamespace = fs
      .readdirSync(path.join(SRC_I18N, "locales", "en"))
      .map((file) => path.basename(file, ".json"));
    for (const { code } of OTHER_LANGUAGES) {
      for (const namespace of englishByNamespace) {
        const base = (keys) =>
          [...new Set(keys.map((k) => k.replace(/_(zero|one|two|few|many|other)$/, "")))].sort();
        expect(base(flattenKeys(readLocale(code, namespace)))).toEqual(
          base(flattenKeys(readLocale("en", namespace))),
        );
      }
    }
  });

  it("Should not use HTML void element names as <Trans> components", () => {
    // <Trans> treats these as self-closing, so eg. <link>text</link> renders an empty
    // link with the text outside of it. Use another name (eg. <anchor>).
    const voidTag = /<(area|base|col|embed|hr|img|input|link|meta|param|source|track|wbr)>/;
    for (const { code } of LANGUAGES) {
      for (const file of fs.readdirSync(path.join(SRC_I18N, "locales", code))) {
        const raw = fs.readFileSync(path.join(SRC_I18N, "locales", code, file), "utf8");
        expect({ file: `${code}/${file}`, match: raw.match(voidTag)?.[0] ?? null }).toEqual({
          file: `${code}/${file}`,
          match: null,
        });
      }
    }
  });

  for (const language of [...OTHER_LANGUAGES, ENGLISH]) {
    describe(`${language.label} (${language.code})`, () => {
      const common = readLocale(language.code, "common");
      const settings = readLocale(language.code, "settings");

      before(async () => {
        await openSettings();
        await SettingsPage.selectLanguage(language.label);
        await waitForLanguage(language.code);
      });

      it("Should translate the main menu", async () => {
        for (const [testId, key] of Object.entries(NAV)) {
          expect(await getNavLabel(testId)).toBe(common.mainMenu[key]);
        }
      });

      it("Should show the language and its flag in Settings", async () => {
        expect(await SettingsPage.getSelectedLanguageLabel()).toBe(language.label);
        expect(await SettingsPage.getSelectedLanguageFlagSrc()).toContain(
          `/flags/4x3/${language.flag}.svg`,
        );
        expect(await SettingsPage.hasText(settings.language)).toBe(true);
      });

      it("Should save the language to the config file", async () => {
        await browser.waitUntil(async () => readConfig().language === language.code, {
          timeout: 5000,
          timeoutMsg: `config.dat does not contain language "${language.code}"`,
        });
      });

      it("Should not show any untranslated keys on any screen", async () => {
        for (const testId of Object.keys(NAV)) {
          await (await NavigationPage.getByTestId(testId)).click();
          await browser.pause(1500);
          const lines = (await NavigationPage.getBodyText()).split("\n").map((l) => l.trim());
          const leaked = lines.filter((line) => ALL_KEYS.includes(line));
          expect({ screen: testId, leaked }).toEqual({ screen: testId, leaked: [] });
          expect(await getHtmlLang()).toBe(language.code);
        }
      });
    });
  }

  describe("Persistence", () => {
    const german = LANGUAGES.find((l) => l.code === "de");

    it("Should keep the selected language after restarting the app", async () => {
      await openSettings();
      await SettingsPage.selectLanguage(german.label);
      await waitForLanguage("de");
      await browser.waitUntil(async () => readConfig().language === "de", { timeout: 5000 });

      await restartApp();

      await waitForLanguage("de", 20000);
      expect(await getNavLabel("nav-settings")).toBe(
        readLocale("de", "common").mainMenu.settings,
      );
      await openSettings();
      expect(await SettingsPage.getSelectedLanguageLabel()).toBe(german.label);
    });

    it("Should replace an unsupported saved language with a supported one", async () => {
      writeConfig({ language: "xx-unknown" });

      await restartApp();

      const codes = LANGUAGES.map((l) => l.code);
      await browser.waitUntil(async () => codes.includes(readConfig().language), {
        timeout: 20000,
        timeoutMsg: "The unsupported language was not replaced in config.dat",
      });
      expect(codes).toContain(await getHtmlLang());
      expect(await getHtmlLang()).toBe(readConfig().language);
    });
  });
});
