import { readdirSync } from "node:fs";
import { checkCatalog, checkReview, legacy, legacyCatalog, readDomain } from "./catalog.mjs";
import review from "../../shared/i18n/review.json" with { type: "json" };

const domains = readdirSync("shared/i18n/messages");
for (const name of Object.keys(review))
  if (!domains.includes(name)) throw Error("Missing domain: " + name);
for (const name of domains) {
  if (!Object.hasOwn(review, name)) throw Error("Missing review metadata: " + name);
  const catalog = readDomain(name);
  const count = checkCatalog(catalog, name);
  const drafts = checkReview(catalog, review[name], name);
  console.log(name, count, "keys in", Object.keys(catalog).length, "languages. Drafts:", drafts.join(", "));
}
for (const [file, variable] of legacy) {
  const catalog = legacyCatalog(file, variable);
  console.log(file, checkCatalog(catalog, file, ["en", "zh"]), "legacy keys");
}
