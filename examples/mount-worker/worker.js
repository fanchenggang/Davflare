// A service-binding-only example. Replace this data source with your provider.
// "profile" is a deployment-local identifier, never a password or a URL.
const files = {
  "readme.txt": "Davflare read-only example",
  "docs/你好.txt": "Hello from Davflare",
  "docs/empty/": null,
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.searchParams.get("path") || "";
    const profile = url.searchParams.get("profile");
    if (request.method !== "GET" || profile !== "demo") return new Response(null, { status: 403 });

    function stat(key) {
      const name = key.split("/").pop() || "Demo";
      if (typeof files[key] === "string" && Object.hasOwn(files, key)) {
        return {
          name,
          isDir: false,
          size: new TextEncoder().encode(files[key]).length,
          contentType: "text/plain",
        };
      }
      if (!key || Object.keys(files).some((k) => k.startsWith(key + "/")))
        return { name, isDir: true, size: null, contentType: "application/x-directory" };
      return null;
    }

    if (url.pathname === "/v1/capabilities") return Response.json({ version: 1, range: false });
    const item = stat(path);
    if (!item) return new Response(null, { status: 404 });
    if (url.pathname === "/v1/stat") return Response.json(item);
    if (url.pathname === "/v1/content" && !item.isDir)
      return new Response(files[path], { headers: { "Content-Type": item.contentType } });
    if (url.pathname === "/v1/list" && item.isDir) {
      const prefix = path ? path + "/" : "";
      const names = new Set(
        Object.keys(files)
          .filter((k) => k.startsWith(prefix))
          .map((k) => k.slice(prefix.length).split("/")[0])
          .filter(Boolean),
      );
      return Response.json({ items: [...names].map((name) => stat(prefix + name)) });
    }
    return new Response(null, { status: 404 });
  },
};
