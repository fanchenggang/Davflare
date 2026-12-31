// Same bounded format for local backups, cloud copies and the owner API.
export type Mark = {
  key: string;
  isDir: boolean;
  star?: boolean;
  tags?: string;
  color?: string;
  cover?: string;
};
export type SmartFolder = {
  name: string;
  query: string;
  type: string;
  min: string;
  max: string;
  from: string;
  until: string;
};
export type Workspace = { marks: Mark[]; folders: SmartFolder[] };
export type Activity = { at: string; action: "put" | "delete"; count: number; method: string };
export const workspaceLimit = 2 * 1024 * 1024;

function text(value: unknown, limit: number) {
  if (typeof value !== "string" || value.length > limit || /[\x00-\x1f]/.test(value))
    throw Error("Invalid text");
  return value;
}
function field(value: unknown) {
  const n = text(value, 24);
  if (n && (!Number.isFinite(Number(n)) || Number(n) < 0)) throw Error("Bad size");
  return n;
}
function date(value: unknown) {
  const d = text(value, 10);
  if (d && (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)))) throw Error("Bad date");
  return d;
}
export function workspace(input: unknown): Workspace {
  const data = input as Workspace;
  if (
    !Array.isArray(data?.marks) ||
    !Array.isArray(data.folders) ||
    data.marks.length > 10000 ||
    data.folders.length > 100
  )
    throw Error("Invalid workspace");
  const marks = data.marks.map((m) => {
    const key = text(m.key, 1024);
    if (
      typeof m.isDir !== "boolean" ||
      (m.star !== undefined && typeof m.star !== "boolean") ||
      key.split("/").some((p) => !p || p === "." || p === ".." || p === "_$flaredrive$")
    )
      throw Error("Invalid mark");
    const color = text(m.color ?? "", 7);
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw Error("Invalid color");
    return {
      key,
      isDir: m.isDir,
      star: !!m.star,
      tags: text(m.tags ?? "", 128),
      color,
      cover: text(m.cover ?? "", 4),
    };
  });
  const folders = data.folders.map((f) => {
    const name = text(f.name, 60).trim();
    if (!name || !["", "image", "video", "doc", "other", "folder"].includes(f.type))
      throw Error("Invalid filter");
    return {
      name,
      type: f.type,
      query: text(f.query, 256),
      min: field(f.min),
      max: field(f.max),
      from: date(f.from),
      until: date(f.until),
    };
  });
  if (
    new Set(marks.map((m) => m.key)).size !== marks.length ||
    new Set(folders.map((f) => f.name)).size !== folders.length
  )
    throw Error("Duplicate key");
  const result = { marks, folders };
  if (new TextEncoder().encode(JSON.stringify(result)).length > workspaceLimit) throw Error("Too large");
  return result;
}

// On first connection local-only entries are added. Later the absence of a
// previously seen key is a deletion. Never silently resolve same-key edits.
export function mergeWorkspace(base: Workspace, local: Workspace, remote: Workspace): Workspace {
  function merge<T>(before: T[], mine: T[], theirs: T[], id: (item: T) => string) {
    const index = (rows: T[]) => new Map(rows.map((r) => [id(r), r]));
    const a = index(before),
      b = index(mine),
      c = index(theirs);
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      const previous = JSON.stringify(a.get(key)),
        left = JSON.stringify(b.get(key)),
        right = JSON.stringify(c.get(key));
      if (previous === left || left === right) continue;
      if (previous !== right) throw Error("conflict");
      if (b.has(key)) c.set(key, b.get(key)!);
      else c.delete(key);
    }
    return [...c.values()];
  }
  return workspace({
    marks: merge(base.marks, local.marks, remote.marks, (m) => m.key),
    folders: merge(base.folders, local.folders, remote.folders, (f) => f.name),
  });
}
