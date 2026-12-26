import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sponsorLink } from "../../../extension/sponsorStore.js";

describe("Sponsor client and website", () => {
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
    for (const file of ["sponsorPublic.js", "sponsorVerify.js"]) {
      expect(readFileSync("extension/" + file, "utf8")).toBe(
        readFileSync("website/sponsor/" + file, "utf8"),
      );
    }
  });
});
