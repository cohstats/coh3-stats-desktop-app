import fs from "fs";
import path from "path";
import zlib from "zlib";

/**
 * coh3-data download + disk cache E2E Tests (src-tauri/src/coh3_data.rs)
 *
 * The app reads the data tag from the map stats (`latestPatchDataTag`), downloads the coh3-data
 * files of that tag from data.coh3stats.com and caches them gzip compressed in
 * `%LOCALAPPDATA%/com.coh3stats.desktop/coh3-data/{dataTag}/`.
 *
 * The tests call the Tauri commands from the main webview and check the cache on the disk.
 * They need network access to coh3stats.com and data.coh3stats.com.
 */

const DATA_FILES = ["ingame-tips.json", "mp-maps.json"];
const LOCALES = ["en", "zh-hans", "de", "ko", "fr", "ru"];
const ALL_FILES = [...DATA_FILES, ...LOCALES.map((l) => `locales/${l}-locstring.json`)];

// Downloading 6 files (~15MB of JSON) on a slow runner takes a while
const DOWNLOAD_TIMEOUT = 120000;

/**
 * Calls a Tauri command in the main webview. The value is summarized in the page - the
 * locstring files have megabytes, we don't want to push them through the webdriver.
 * @returns {Promise<{ok: boolean, errorMessage?: string, summary?: object | null}>}
 */
const invoke = (command, args = {}) =>
  browser.executeAsync(
    (command, args, done) => {
      const summarize = (value) => {
        if (value === null || value === undefined) return null;
        if (typeof value !== "object") return { value };
        return {
          keyCount: Object.keys(value).length,
          tipsCount: Array.isArray(value.tips) ? value.tips.length : null,
          firstTip: Array.isArray(value.tips) ? value.tips[0] : null,
          value300: typeof value["300"] === "string" ? value["300"] : null,
          first: Array.isArray(value) ? (value[0] ?? null) : null,
        };
      };
      window.__TAURI_INTERNALS__
        .invoke(command, args)
        .then((value) => done({ ok: true, summary: summarize(value) }))
        // Not `error` - wdio treats a script result with an `error` key as a webdriver error
        // and retries the whole script
        .catch((error) => done({ ok: false, errorMessage: String(error) }));
    },
    command,
    args,
  );

const appDir = (base) => path.join(process.env[base], "com.coh3stats.desktop");
const cacheRoot = () => path.join(appDir("LOCALAPPDATA"), "coh3-data");
const mapStatsCachePath = () => path.join(appDir("APPDATA"), "map_stats.json");
const cachedFilePath = (tag, file) => path.join(cacheRoot(), tag, ...file.split("/")) + ".gz";
const readCachedJson = (tag, file) =>
  JSON.parse(zlib.gunzipSync(fs.readFileSync(cachedFilePath(tag, file))).toString("utf-8"));

describe("coh3-data download and cache", function () {
  this.timeout(DOWNLOAD_TIMEOUT * 2);

  let dataTag;

  before(async () => {
    // The commands wait up to 90s for the data tag and then download on demand
    await browser.setTimeout({ script: DOWNLOAD_TIMEOUT });
  });

  describe("Data tag", () => {
    it("Should resolve the data tag from the map stats", async () => {
      await browser.waitUntil(
        async () => {
          const result = await invoke("get_coh3_data_tag");
          dataTag = result.ok && result.summary ? result.summary.value : undefined;
          return !!dataTag;
        },
        {
          timeout: DOWNLOAD_TIMEOUT,
          interval: 1000,
          timeoutMsg: "get_coh3_data_tag never returned a tag",
        },
      );
      console.log(`coh3-data tag: ${dataTag}`);
      expect(dataTag).toMatch(/^v\d+\.\d+\.\d+-\d+$/);
    });

    it("Should use latestPatchDataTag of the cached map stats", async () => {
      const mapStats = JSON.parse(fs.readFileSync(mapStatsCachePath(), "utf-8"));
      expect(mapStats.latestPatchDataTag).toBe(dataTag);
    });
  });

  describe("Commands", () => {
    it("Should return mp-maps.json", async () => {
      const result = await invoke("get_coh3_data_file", { file: "mp-maps.json" });
      expect(result.errorMessage).toBeUndefined();
      expect(result.ok).toBe(true);
      expect(result.summary.keyCount).toBeGreaterThan(0);
    });

    it("Should return ingame-tips.json with tips", async () => {
      const result = await invoke("get_coh3_data_file", { file: "ingame-tips.json" });
      expect(result.errorMessage).toBeUndefined();
      expect(result.ok).toBe(true);
      expect(result.summary).not.toBeNull();
      expect(result.summary.tipsCount).toBeGreaterThan(0);
      expect(typeof result.summary.firstTip.id).toBe("string");
      expect(typeof result.summary.firstTip.locstring).toBe("string");
    });

    it("Should return the English locstring", async () => {
      const result = await invoke("get_coh3_locstring", { locale: "en" });
      expect(result.errorMessage).toBeUndefined();
      expect(result.summary.keyCount).toBeGreaterThan(10000);
      expect(result.summary.value300).toBe("Error");
    });

    for (const locale of ["zh-Hans", "de", "ko", "fr", "ru"]) {
      it(`Should return the ${locale} locstring`, async () => {
        const result = await invoke("get_coh3_locstring", { locale });
        expect(result.errorMessage).toBeUndefined();
        expect(result.summary.keyCount).toBeGreaterThan(10000);
        // Translated - not the English text
        expect(typeof result.summary.value300).toBe("string");
        expect(result.summary.value300).not.toBe("Error");
      });
    }

    it("Should return the ingame tips with English texts", async () => {
      const result = await invoke("get_coh3_ingame_tips", { locale: "en" });
      expect(result.errorMessage).toBeUndefined();
      expect(result.summary.keyCount).toBeGreaterThan(0);
      // Only what the frontend renders
      expect(Object.keys(result.summary.first).sort()).toEqual(["id", "text"]);
      expect(result.summary.first.text.length).toBeGreaterThan(0);
    });

    it("Should return the ingame tips translated", async () => {
      const en = await invoke("get_coh3_ingame_tips", { locale: "en" });
      const de = await invoke("get_coh3_ingame_tips", { locale: "de" });
      expect(de.errorMessage).toBeUndefined();
      expect(de.summary.first.id).toBe(en.summary.first.id);
      expect(de.summary.first.text).not.toBe(en.summary.first.text);
    });

    it("Should fall back to English tips for an unsupported locale", async () => {
      const en = await invoke("get_coh3_ingame_tips", { locale: "en" });
      const ja = await invoke("get_coh3_ingame_tips", { locale: "ja" });
      expect(ja.errorMessage).toBeUndefined();
      expect(ja.summary.first).toEqual(en.summary.first);
    });

    it("Should reject an unknown data file", async () => {
      const result = await invoke("get_coh3_data_file", { file: "../../secrets.json" });
      expect(result.ok).toBe(false);
      expect(result.errorMessage).toContain("Unknown coh3-data file");
    });

    it("Should reject an unsupported locale", async () => {
      const result = await invoke("get_coh3_locstring", { locale: "ja" });
      expect(result.ok).toBe(false);
      expect(result.errorMessage).toContain("Unsupported locale");
    });
  });

  describe("Disk cache", () => {
    it("Should mark the tag as complete", async () => {
      await browser.waitUntil(() => fs.existsSync(path.join(cacheRoot(), dataTag, ".complete")), {
        timeout: DOWNLOAD_TIMEOUT,
        interval: 1000,
        timeoutMsg: `${dataTag} was never marked as complete`,
      });
    });

    it("Should keep only the current tag", async () => {
      const tags = fs
        .readdirSync(cacheRoot(), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name);
      expect(tags).toEqual([dataTag]);
    });

    for (const file of ALL_FILES) {
      it(`Should cache ${file} gzip compressed`, async () => {
        const cached = cachedFilePath(dataTag, file);
        expect(fs.existsSync(cached)).toBe(true);
        // gzip magic bytes
        const header = fs.readFileSync(cached).subarray(0, 2);
        expect([header[0], header[1]]).toEqual([0x1f, 0x8b]);
        // and a valid JSON inside
        const json = readCachedJson(dataTag, file);
        expect(Object.keys(json).length).toBeGreaterThan(0);
      });
    }

    it("Should serve the same data as cached on the disk", async () => {
      const cached = readCachedJson(dataTag, "locales/en-locstring.json");
      const result = await invoke("get_coh3_locstring", { locale: "en" });
      expect(result.summary.keyCount).toBe(Object.keys(cached).length);
      expect(result.summary.value300).toBe(cached["300"]);
    });

    it("Should download a corrupted cache file again", async () => {
      const cached = cachedFilePath(dataTag, "mp-maps.json");
      fs.writeFileSync(cached, "corrupted");

      // The first read finds the corrupted file, deletes it and fails
      const first = await invoke("get_coh3_data_file", { file: "mp-maps.json" });
      expect(first.ok).toBe(false);
      expect(first.errorMessage).toContain("Failed to read cached");
      expect(fs.existsSync(cached)).toBe(false);

      // The next one downloads it again
      const second = await invoke("get_coh3_data_file", { file: "mp-maps.json" });
      expect(second.errorMessage).toBeUndefined();
      expect(second.summary.keyCount).toBeGreaterThan(0);
      expect(Object.keys(readCachedJson(dataTag, "mp-maps.json")).length).toBeGreaterThan(0);
    });
  });
});
