import { checked, download, dir, missing } from "./sdk.mjs";
const enc = encodeURIComponent;
function api(base, token) {
  return (path, headers = {}) =>
    fetch(base + path, {
      redirect: "manual",
      headers: {
        "User-Agent": "Davflare",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...headers,
      },
    });
}
function pageNum(cursor) {
  const n = Number(cursor || 1);
  if (!Number.isSafeInteger(n) || n < 1) throw Error("page");
  return n;
}
export function releases({ GITHUB_REPOSITORY: repo, GITHUB_TOKEN }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error("repository");
  const get = api("https://api.github.com/repos/" + repo + "/releases", GITHUB_TOKEN);
  const tag = (r) => r.tag_name.replaceAll("%", "%25").replaceAll("/", "%2F");
  const asset = (r) => ({
    name: r.name,
    isDir: false,
    size: r.size,
    contentType: r.content_type,
    id: r.id,
  });
  async function release(name) {
    const row = await checked(
      await get("/tags/" + enc(name.replaceAll("%2F", "/").replaceAll("%25", "%"))),
    );
    if (row.draft || tag(row) !== name) missing();
    return row;
  }
  async function stat([name, file, ...rest]) {
    if (rest.length) missing();
    const row = await release(name);
    if (!file) return dir(name);
    const selected = row.assets.find((a) => a.name === file);
    return selected ? asset(selected) : missing();
  }
  return {
    stat,
    async list(parts, cursor) {
      if (parts.length > 1) missing();
      const page = pageNum(cursor);
      const path = parts.length ? "/" + (await release(parts[0])).id + "/assets" : "";
      const data = await checked(await get(path + "?per_page=100&page=" + page));
      return {
        items: parts.length ? data.map(asset) : data.filter((r) => !r.draft).map((r) => dir(tag(r))),
        nextCursor: data.length === 100 ? String(page + 1) : undefined,
      };
    },
    async read(parts, headers) {
      const file = await stat(parts);
      if (file.isDir) missing();
      return download(
        await get("/assets/" + file.id, { ...headers, Accept: "application/octet-stream" }),
        headers,
      );
    },
  };
}
export function oneDrive({ ONEDRIVE_TOKEN, ONEDRIVE_ROOT }) {
  if (!ONEDRIVE_TOKEN || !ONEDRIVE_ROOT) throw Error("not configured");
  const get = api("https://graph.microsoft.com/v1.0/me/drive/items/", ONEDRIVE_TOKEN);
  const path = (parts) => enc(ONEDRIVE_ROOT) + (parts.length ? ":/" + parts.map(enc).join("/") : "");
  const toEntry = (f) => ({
    name: f.name,
    isDir: !!f.folder,
    size: f.size,
    contentType: f.file?.mimeType,
  });
  async function item(parts) {
    const f = await checked(await get(path(parts)));
    if (f.remoteItem || (!f.folder && !f.file)) missing();
    return f;
  }
  return {
    stat: async (parts) => toEntry(await item(parts)),
    async list(parts, cursor) {
      const id = parts.length ? (await item(parts)).id : ONEDRIVE_ROOT;
      const result = await checked(
        await get(enc(id) + "/children?$top=100" + (cursor ? "&$skiptoken=" + enc(cursor) : "")),
      );
      const next = result["@odata.nextLink"];
      const nextCursor = next ? new URL(next).searchParams.get("$skiptoken") : undefined;
      if (next && !nextCursor) throw Error("pagination");
      return {
        items: result.value.filter((f) => !f.remoteItem && (f.folder || f.file)).map(toEntry),
        nextCursor,
      };
    },
    async read(parts, headers) {
      const f = await item(parts);
      if (!f.file) missing();
      return download(await get(enc(f.id) + "/content", headers), headers);
    },
  };
}
export function googleDrive({ GOOGLE_TOKEN, GOOGLE_ROOT }) {
  if (!GOOGLE_TOKEN || !GOOGLE_ROOT) throw Error("not configured");
  const get = api("https://www.googleapis.com/drive/v3/files", GOOGLE_TOKEN);
  const folder = "application/vnd.google-apps.folder";
  const supported = (f) =>
    f.mimeType === folder || !f.mimeType.startsWith("application/vnd.google-apps.");
  const toEntry = (f) => ({
    name: f.name,
    isDir: f.mimeType === folder,
    size: f.size == null ? null : Number(f.size),
    contentType: f.mimeType,
  });
  async function query(id, cursor = "", name) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error("parent");
    const params = new URLSearchParams({
      q:
        "'" +
        id +
        "' in parents and trashed = false" +
        (name ? " and name = '" + name.replaceAll("'", "\\'") + "'" : ""),
      fields: "nextPageToken,files(id,name,size,mimeType)",
      pageSize: "200",
    });
    if (cursor) params.set("pageToken", cursor);
    return checked(await get("?" + params));
  }
  async function resolve(parts) {
    let f = { id: GOOGLE_ROOT, mimeType: folder };
    for (const name of parts) {
      if (f.mimeType !== folder) missing();
      const page = await query(f.id, "", name);
      if (page.nextPageToken || page.files.length !== 1 || !supported(page.files[0])) missing();
      f = page.files[0];
    }
    return f;
  }
  return {
    stat: async (parts) => toEntry(await resolve(parts)),
    async list(parts, cursor) {
      const f = await resolve(parts);
      if (f.mimeType !== folder) missing();
      const page = await query(f.id, cursor);
      return { items: page.files.filter(supported).map(toEntry), nextCursor: page.nextPageToken };
    },
    async read(parts, headers) {
      const file = await resolve(parts);
      if (file.mimeType === folder) missing();
      return download(await get("/" + enc(file.id) + "?alt=media", headers), headers);
    },
  };
}
