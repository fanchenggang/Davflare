// Only included by the public product site. No persistent identifiers or user input.
(() => {
  const page = document.body.dataset.page;
  const language = document.body.dataset.locale ||
    (document.documentElement.lang === "zh-CN" ? "zh" : "en");
  const count = (event) => {
    if (!["davflare.com", "www.davflare.com"].includes(location.hostname))
      return;
    try {
      void fetch("/events", {
        method: "POST",
        mode: "same-origin",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, page, language }),
      }).catch(() => {});
    } catch {
      /* Counting is optional. */
    }
  };
  count("page_view");
  if (page === "demo") {
    let started = false,
      finished = false;
    document.addEventListener("demo_reset", () => {
      started = finished = false;
    });
    document.addEventListener("demo_start", () => {
      if (!started) {
        started = true;
        count("demo_start");
      }
    });
    document.addEventListener("demo_complete", () => {
      if (started && !finished) {
        finished = true;
        count("demo_complete");
      }
    });
  }
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (!link || e.defaultPrevented) return;
    const url = new URL(link.href);
    if (
      url.hostname === "github.com" &&
      url.pathname === "/fanchenggang/Davflare"
    )
      count("github_click");
    else if (url.hostname === "davflare.com" && url.pathname === "/sponsor/")
      count("sponsor_click");
    else if (
      (url.origin === location.origin &&
        url.pathname.endsWith("/deploy/")) ||
      url.hostname === "deploy.workers.cloudflare.com"
    )
      count("deploy_click");
  });
})();
