// Local report. Only daily totals and dated repository star counts are needed.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ids } from "../shared/i18n/resolve.mjs";
const utc = (date) => new Date(date).toISOString().slice(0, 10);
const shift = (date, days) => utc(Date.parse(date) + days * 86400000);

export function report(rows, stars, until = utc(Date.now())) {
  function period(start, end) {
    const subset = rows.filter((row) => row.day >= start && row.day < end);
    const covered = new Set(subset.map((row) => row.day)).size;
    const sum = (event, language) =>
      subset
        .filter((row) => row.event === event && (!language || row.language === language))
        .reduce((total, row) => total + row.hits, 0);
    const guides = {};
    for (const { page, event, hits } of subset) {
      if (!page?.startsWith("guide:")) continue;
      const row = guides[page] ??= { views: 0, deployClicks: 0, githubClicks: 0 };
      if (event === "page_view") row.views += hits;
      if (event === "deploy_click") row.deployClicks += hits;
      if (event === "github_click") row.githubClicks += hits;
    }
    const net =
      Number.isInteger(stars[start]) && Number.isInteger(stars[end])
        ? stars[end] - stars[start]
        : null;
    return {
      from: start,
      through: shift(end, -1),
      daysWithCounts: covered,
      guides,
      netStars: net,
      pageViews: covered ? sum("page_view") : null,
      starts: covered ? sum("demo_start") : null,
      completions: covered ? sum("demo_complete") : null,
      githubClicks: covered ? sum("github_click") : null,
      deployClicks: covered ? sum("deploy_click") : null,
      sponsorClicks: covered ? sum("sponsor_click") : null,
      languages: Object.fromEntries(ids.map(id => [id, covered ? {
        pageViews: sum("page_view", id),
        starts: sum("demo_start", id),
        completions: sum("demo_complete", id),
        githubClicks: sum("github_click", id),
        deployClicks: sum("deploy_click", id),
        sponsorClicks: sum("sponsor_click", id),
      } : null])),
    };
  }
  return [
    period(shift(until, -14), until),
    period(shift(until, -28), until),
    period(shift(until, -56), shift(until, -28)),
  ];
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , file, snapshots, end] = process.argv;
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const periods = report(read(file), snapshots ? read(snapshots) : {}, end);
  console.table(periods.map(({ languages, guides, ...totals }) => totals));
  for (const { from, through, languages, guides } of periods) {
    console.log(from, "–", through);
    console.table(languages);
    if (Object.keys(guides).length) console.table(guides);
  }
}
