import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomBytes } from "node:crypto";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

export function plan(project, bucket) {
  const valid = /^[a-z0-9](?:[a-z0-9-]{1,56})[a-z0-9]$/;
  if (!valid.test(project) || !valid.test(bucket))
    throw Error("Use 3–58 lowercase letters, digits or internal hyphens.");
  return {
    project,
    bucket,
    config: `name = "${project}"
pages_build_output_dir = "build"
compatibility_date = "2024-06-20"
[vars]
WEBDAV_PUBLIC_READ = "0"
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "${bucket}"
`,
  };
}
export async function verify(url, user, pass, request = fetch) {
  const origin = new URL(url);
  if (
    !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev$/.test(origin.origin) ||
    origin.username ||
    origin.password
  )
    throw Error("Expected a Pages deployment URL");
  const auth = Buffer.from(user + ":" + pass).toString("base64");
  const result = await request(origin.origin + "/api/setup", {
    redirect: "error",
    headers: { Authorization: "Basic " + auth },
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok) throw Error("Setup HTTP " + result.status);
  const data = await result.json();
  if (!coreReady(data)) throw Error("Check R2 and WebDAV at /#/setup");
  if (!data.allApplicableGreen)
    console.warn(
      "Core ready. Optional features need attention:",
      data.checks
        .filter((c) => c.status === "red")
        .map((c) => c.id)
        .join(", "),
    );
}
export function coreReady(data) {
  return (
    Array.isArray(data?.checks) &&
    ["r2", "webdav", "flags"].every((id) =>
      data.checks.some((c) => c.id === id && c.status === "green"),
    )
  );
}
async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const validate = args.includes("--check-build");
  const rl = createInterface({ input: stdin, output: stdout });
  const ask = async (name, label, def) =>
    args.find((x) => x.startsWith("--" + name + "="))?.slice(name.length + 3) ||
    (stdin.isTTY ? (await rl.question(label + " [" + def + "]: ")).trim() : "") ||
    def;
  try {
    const project = await ask(
      "project",
      "New Pages project",
      "davflare-" + randomBytes(4).toString("hex"),
    );
    const bucket = await ask("bucket", "R2 bucket", project);
    const user = await ask("user", "WebDAV username", "admin");
    if (!user || /[:\r\n]/.test(user)) throw Error("Invalid username");
    const { config } = plan(project, bucket);
    const existing = args.includes("--existing-bucket");
    console.log(config, existing ? "Reuse an existing dedicated bucket" : "Create a new bucket");
    if (!apply && !validate) {
      console.log("Dry run. Add --apply to deploy. No cloud resources changed.");
      return;
    }
    if (
      !validate &&
      (!stdin.isTTY ||
        (await rl.question(
          "Create resources which may incur charges? Type the project name to confirm: ",
        )) !== project)
    )
      throw Error("Cancelled");
    const pass = process.env.WEBDAV_PASSWORD || randomBytes(24).toString("base64url");
    if (!validate && pass.length < 12) throw Error("Use at least 12 characters");
    const tmp = await mkdtemp(resolve(".davflare-deploy-"));
    try {
      const bin = resolve("node_modules/wrangler/bin/wrangler.js");
      const env = { ...process.env };
      delete env.WEBDAV_PASSWORD;
      function run(args, input, live = false) {
        const proc = spawnSync(process.execPath, [bin, ...args], {
          cwd: tmp,
          env,
          input,
          stdio: live ? "inherit" : ["pipe", "pipe", "inherit"],
          encoding: "utf8",
        });
        if (proc.status !== 0) throw Error("Wrangler failed: " + args.slice(0, 3).join(" "));
        return proc.stdout || "";
      }
      if (spawnSync("npm", ["run", "build"], { env, stdio: "inherit" }).status !== 0)
        throw Error("Build failed");
      await cp("build", tmp + "/build", { recursive: true });
      await cp("functions", tmp + "/functions", { recursive: true });
      await cp("shared", tmp + "/shared", { recursive: true });
      for (const file of ["bookmarks.js", "hamhome.js", "libraryTools.js"])
        await cp("extension/" + file, tmp + "/extension/" + file);
      await cp("src/app/stringsDictionary.ts", tmp + "/src/app/stringsDictionary.ts");
      await writeFile(tmp + "/wrangler.toml", config);
      run(["pages", "functions", "build", "--outdir", "worker-check"], undefined, true);
      if (validate) return;
      if (!env.CLOUDFLARE_API_TOKEN) run(["login"], undefined, true);
      run(["whoami"], undefined, true);
      if (existing) run(["r2", "bucket", "info", bucket]);
      run(["pages", "project", "create", project, "--production-branch", "main"]);
      if (!existing) run(["r2", "bucket", "create", bucket]);
      const file = tmp + "/credentials.json";
      await writeFile(file, JSON.stringify({ WEBDAV_USERNAME: user, WEBDAV_PASSWORD: pass }), {
        mode: 0o600,
      });
      run(["pages", "secret", "bulk", file, "--project-name", project]);
      await rm(file);
      if (!process.env.WEBDAV_PASSWORD) {
        await writeFile(
          ".davflare-" + project + ".env",
          "WEBDAV_USERNAME=" + user + "\nWEBDAV_PASSWORD=" + pass + "\n",
          { mode: 0o600, flag: "wx" },
        );
        console.log("Store credentials securely from .davflare-" + project + ".env");
      }
      const output = run([
        "pages",
        "deploy",
        "build",
        "--project-name",
        project,
        "--branch",
        "main",
        "--commit-dirty=true",
      ]);
      const url = output.match(/https:\/\/[a-f0-9]+\.[a-z0-9-]+\.pages\.dev\b/)?.[0];
      if (!url) throw Error("Check deployment in the dashboard. No deployment URL returned.");
      console.log(url);
      for (let i = 0; i < 6; i++) {
        try {
          await verify(url, user, pass);
          console.log("R2 + WebDAV OK", url + "/#/setup");
          return;
        } catch (e) {
          if (i === 5) throw e;
          await wait(3000);
        }
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  } finally {
    rl.close();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
