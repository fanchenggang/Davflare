import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sponsorLink } from "../../../extension/sponsorStore.js";
import { sponsorCopy, sponsorLocale } from "../../../extension/sponsorCopy.js";
import { ids, locales } from "../../../shared/i18n/resolve.mjs";

describe("Sponsor client and website", () => {
  it("keeps each badge language across registration and support links", () => {
    for (const id of ids) {
      expect(sponsorLocale(locales[id].tag)).toBe(id);
      expect(sponsorLink(id)).toBe("https://davflare.com/sponsor/?lang=" + id);
      expect(sponsorLink(id, true)).toBe("https://davflare.com/sponsor/center?lang=" + id);
      expect(Object.keys(sponsorCopy[id]).sort()).toEqual(Object.keys(sponsorCopy.en).sort());
      for (const [key, value] of Object.entries(sponsorCopy[id])) {
        expect(value.trim(), id + "/" + key).not.toBe("");
        expect(value.match(/\{\w+\}/g)).toEqual(sponsorCopy.en[key as keyof typeof sponsorCopy.en].match(/\{\w+\}/g));
      }
    }
    expect(sponsorLocale("zh-Hant-HK")).toBe("zh-TW");
    expect(sponsorLocale("zh-Hans-TW")).toBe("zh");
    expect(sponsorLocale("unknown")).toBe("en");
  });
  it("uses the official registration and support routes in both languages", () => {
    for (const lang of ["zh", "en"]) {
      expect(sponsorLink(lang === "zh")).toBe(
        "https://davflare.com/sponsor/?lang=" + lang,
      );
      expect(sponsorLink(lang === "zh", true)).toBe(
        "https://davflare.com/sponsor/center?lang=" + lang,
      );
    }
  });

  it("uses the same public key and offline verifier as the official site", () => {
    for (const file of ["sponsorPublic.js", "sponsorVerify.js", "sponsorCopy.js", "sponsorStore.js"]) {
      expect(readFileSync("extension/" + file, "utf8")).toBe(
        readFileSync("website/sponsor/" + file, "utf8"),
      );
    }
  });
});
