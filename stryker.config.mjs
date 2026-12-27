import { readFileSync } from "node:fs";
import ts from "typescript";

// Resolve the actual declarations on every run. Line numbers silently drift on
// refactors, and a renamed/deleted target must fail the gate instead of vanishing.
function ranges(file, targets) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const result = [];
  for (const [name, matches] of Object.entries(targets)) {
    const hits = [];
    function visit(node) {
      if (matches(node)) hits.push(node);
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (hits.length !== 1) throw Error(`Expected one ${file} target for ${name}, got ${hits.length}`);
    const line = pos => source.getLineAndCharacterOfPosition(pos).line + 1;
    result.push(`${file}:${line(hits[0].getStart())}-${line(hits[0].getEnd())}`);
  }
  return result;
}
const named = name => node => ts.isFunctionDeclaration(node) && node.name?.text === name;

export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.mutation.config.ts", related: false },
  mutate: [
    ...ranges("src/app/auth.tsx", {
      getApiBase: named("getApiBase"),
      authFetch: named("authFetch"),
    }),
    ...ranges("src/app/uploadTransfer.ts", {
      destination: node => ts.isCallExpression(node) && node.expression.getText() === "xhr.open",
      threshold: node => ts.isBinaryExpression(node) && ts.isIfStatement(node.parent) && node.left.getText() === "file.size" && node.right.getText() === "SIZE_LIMIT",
    }),
    ...ranges("functions/_storage.ts", {
      lock: node => ts.isVariableDeclaration(node) && node.name.getText() === "locked",
      checkLimit: named("checkLimit"),
    }),
    "extension/libraryActions.js",
  ],
  concurrency: 3,
  reporters: ["clear-text", "json", "html"],
  thresholds: { high: 100, low: 95, break: 95 },
};
