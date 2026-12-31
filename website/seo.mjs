import { escape } from "./guides.mjs";
import { locales, sitePath } from "../shared/i18n/resolve.mjs";

import { languages } from "./locale.mjs";

export const origin = "https://davflare.com/";

export function pageHead({ lang, slug, title, intro, topic, guide, library }) {
  const language = locales[lang].tag;
  const root = origin + sitePath(lang).slice(1);
  const suffix = slug ? slug + "/" : "";
  const url = root + suffix;
  const preview = guide?.id === "publish-obsidian" ? `obsidian-publish-${lang}.png`
    : guide?.id === "obsidian-remotely-save" || slug === "obsidian-sync"
      ? `obsidian-sync-${lang}.png` : "social.png";
  const label = topic?.seo || title;
  const fullTitle = slug ? label + " · Davflare" : "Davflare – " + title;
  const graph = [
    {
      "@type": "WebSite",
      "@id": origin + "#website",
      url: origin,
      name: "Davflare",
      inLanguage: languages.map(id => locales[id].tag),
    },
  ];
  const page = {
    "@type": guide ? "TechArticle" : slug === "guides" ? "CollectionPage" : "WebPage",
    "@id": url + "#page",
    url,
    name: label,
    description: intro,
    inLanguage: language,
    isPartOf: { "@id": origin + "#website" },
  };
  if (guide)
    Object.assign(page, {
      headline: title,
      author: { "@type": "Organization", name: "Davflare", url: origin },
      image: origin + preview,
    });
  if (slug === "guides")
    page.mainEntity = {
      "@type": "ItemList",
      itemListElement: library.guides.map((g, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: g.title,
        url: root + "guides/" + g.id + "/",
      })),
    };
  if (!slug)
    page.mainEntity = {
      "@type": "SoftwareSourceCode",
      name: "Davflare",
      codeRepository: "https://github.com/fanchenggang/Davflare",
      license: "https://github.com/fanchenggang/Davflare/blob/main/LICENSE",
      description: intro,
    };
  if (guide || slug === "guides" || topic) {
    const crumbs = [["Davflare", root]];
    if (guide) crumbs.push([library.name, root + "guides/"]);
    crumbs.push([title, url]);
    page.breadcrumb = {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map(([name, item], i) => ({
        "@type": "ListItem",
        position: i + 1,
        name,
        item,
      })),
    };
  }
  graph.push(page);
  const data = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll(
    "<",
    "\\u003c",
  );
  const verification =
    slug || lang !== "en"
      ? ""
      : [
          ["google-site-verification", process.env.GOOGLE_SITE_VERIFICATION],
          ["msvalidate.01", process.env.BING_SITE_VERIFICATION],
        ]
          .filter(([, value]) => value)
          .map(([name, value]) => `<meta name="${name}" content="${escape(value)}">`)
          .join("\n");
  return `<title>${escape(fullTitle)}</title><meta name="description" content="${escape(intro)}">
  ${verification}<link rel="canonical" href="${url}">
  ${languages.map(id => `<link rel="alternate" hreflang="${locales[id].tag}" href="${origin}${sitePath(id, suffix).slice(1)}">`).join("\n  ")}
  <link rel="alternate" hreflang="x-default" href="${origin}${suffix}">
  <meta property="og:url" content="${url}"><meta property="og:type" content="${guide ? "article" : "website"}">
  <meta property="og:site_name" content="Davflare"><meta property="og:locale" content="${locales[lang].og}">
  <meta property="og:image" content="${origin}${preview}"><meta property="og:title" content="${escape(fullTitle)}"><meta property="og:description" content="${escape(intro)}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${data}</script>`;
}
