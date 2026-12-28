// Both the web app and extension pages use this client. Only a boolean is cached.
// Never replay an old local Sponsor Key against a newly configured server.
export function instanceBadge(base, authorization, notify) {
  const cacheKey = "davflare.sponsor.instance:" + base;
  let revision = 0;
  let stopped = false;
  let writing = false;

  function cached() {
    try {
      return localStorage.getItem(cacheKey) === "1";
    } catch {
      return false;
    }
  }

  async function request(method, sponsorKey) {
    if (!authorization) throw Error("Sign in required");
    const response = await fetch(base + "/api/sponsor", {
      method,
      headers: {
        Authorization: authorization,
        "X-Davflare-UI": "1",
        ...(method === "PUT" && { "Content-Type": "application/json" }),
      },
      body: method === "PUT" ? JSON.stringify({ sponsorKey }) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error(String(response.status));
    const { active } = await response.json();
    if (typeof active !== "boolean") throw Error("Invalid response");
    return active;
  }

  function publish(active) {
    try {
      if (active) localStorage.setItem(cacheKey, "1");
      else localStorage.removeItem(cacheKey);
    } catch {
      // A successful server operation does not depend on local storage.
    }
    notify({ active, offline: false });
  }

  async function refresh() {
    if (stopped || writing) return;
    const current = ++revision;
    try {
      const active = await request("GET");
      if (current === revision) publish(active);
    } catch (e) {
      if (current !== revision) return;
      const denied = !authorization || ["401", "403"].includes(e.message);
      notify({ active: !denied && cached(), offline: true });
    }
  }

  async function change(key) {
    if (stopped || writing) throw Error("Unavailable");
    writing = true;
    ++revision;
    try {
      const active = await request(key === null ? "DELETE" : "PUT", key?.trim());
      if (!stopped) {
        publish(active);
        window.dispatchEvent(new CustomEvent("davflare-sponsor-change", { detail: cacheKey }));
      }
    } finally {
      writing = false;
    }
  }

  function onChange(event) {
    if (event.key === cacheKey || event.detail === cacheKey) void refresh();
  }
  window.addEventListener("storage", onChange);
  window.addEventListener("davflare-sponsor-change", onChange);
  window.addEventListener("online", refresh);
  window.addEventListener("focus", refresh);
  void refresh();
  return {
    change,
    refresh,
    stop() {
      stopped = true;
      ++revision;
      window.removeEventListener("storage", onChange);
      window.removeEventListener("davflare-sponsor-change", onChange);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    },
  };
}
