// A provider returns only immediate children. Never forward provider secrets,
// signed URLs, credentials or opaque object IDs to the browser.
export const validName = (n) =>
  typeof n === "string" &&
  n &&
  n !== "." &&
  n !== ".." &&
  n !== "_$flaredrive$" &&
  !/[\/\\\x00-\x1f]/.test(n);
const entry = ({ name, isDir, size, contentType }) => {
  if (
    !validName(name) ||
    typeof isDir !== "boolean" ||
    (!isDir && size != null && (!Number.isSafeInteger(size) || size < 0))
  )
    throw Error("invalid entry");
  return {
    name,
    isDir,
    size: isDir ? null : (size ?? null),
    contentType: contentType || "application/octet-stream",
  };
};
export const dir = (name) => ({ name, isDir: true });
export function mount(providers) {
  return {
    async fetch(request, env) {
      try {
        const url = new URL(request.url);
        const profile = url.searchParams.get("profile");
        const path = url.searchParams.get("path") || "";
        const cursor = url.searchParams.get("cursor") || "";
        if (request.method !== "GET" || !Object.hasOwn(providers, profile))
          return new Response(null, { status: 403 });
        const segments = path ? path.split("/") : [];
        if (!segments.every(validName) || segments.length > 64 || cursor.length > 2048)
          return new Response(null, { status: 400 });
        const provider = providers[profile](env);
        if (url.pathname === "/v1/capabilities") return Response.json({ version: 1, range: true });
        if (url.pathname === "/v1/list") {
          const { items, nextCursor } = await provider.list(segments, cursor);
          if (items.length > 200) throw Error("page limit");
          return Response.json({
            items: items.filter((x) => validName(x.name)).map(entry),
            nextCursor,
          });
        }
        if (url.pathname === "/v1/stat")
          return Response.json(entry(segments.length ? await provider.stat(segments) : dir(profile)));
        if (url.pathname === "/v1/content" && segments.length) {
          const range = request.headers.get("Range");
          return await provider.read(segments, range ? { Range: range } : {});
        }
        return new Response(null, { status: 404 });
      } catch (e) {
        return new Response(null, { status: [401, 403, 404, 429].includes(e.status) ? e.status : 502 });
      }
    },
  };
}
export function missing() {
  throw new Response(null, { status: 404 });
}
export async function checked(response) {
  if (!response.ok) throw response;
  return response.json();
}
export async function download(response, headers) {
  if (response.status !== 302) return response;
  const location = new URL(response.headers.get("location"));
  if (location.protocol !== "https:" || location.username || location.password)
    throw Error("unsafe redirect");
  return fetch(location, { headers, redirect: "error" });
}
