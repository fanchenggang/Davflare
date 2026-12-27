// A global score can hide a completely untested small target like xhr.open.
// Count only confirmed kills. Stryker also gives credit for timeouts.
import { readFileSync } from "node:fs";
import config from "../stryker.config.mjs";

const report = JSON.parse(readFileSync("reports/mutation/mutation.json", "utf8"));
const targets = new Set(config.mutate.map(range => range.split(":")[0]));
for (const name of targets) {
  const mutants = report.files[name]?.mutants;
  if (!mutants?.length) throw Error("Missing mutation results for " + name);
  const killed = mutants.filter(m => m.status === "Killed").length;
  const invalid = mutants.filter(m => !["Killed", "Survived"].includes(m.status));
  const score = killed * 100 / mutants.length;
  console.log(`${name}: ${killed}/${mutants.length} killed (${score.toFixed(2)}%)`);
  if (invalid.length || score < config.thresholds.break) {
    for (const m of mutants.filter(m => m.status !== "Killed")) {
      console.error(`${name}:${m.location.start.line} ${m.mutatorName} ${m.status}`);
    }
    process.exitCode = 1;
  }
}
