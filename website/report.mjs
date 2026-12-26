// Local report. Only daily totals and dated repository star counts are needed.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const utc = (date) => new Date(date).toISOString().slice(0, 10);
const shift = (date, days) => utc(Date.parse(date) + days * 86400000);

export function report(rows, stars, until = utc(Date.now())) {
  function period(start, end) {
    const subset = rows.filter((row) => row.day >= start && row.day < end);
    const covered = new Set(subset.map((row) => row.day)).size;
    const sum = (event) =>
      subset
        .filter((row) => row.event === event)
        .reduce((total, row) => total + row.hits, 0);
    const net =
      Number.isInteger(stars[start]) && Number.isInteger(stars[end])
        ? stars[end] - stars[start]
        : null;
    return {
      from: start,
      through: shift(end, -1),
      daysWithCounts: covered,
      netStars: net,
      pageViews: covered ? sum("page_view") : null,
      starts: covered ? sum("demo_start") : null,
      completions: covered ? sum("demo_complete") : null,
      githubClicks: covered ? sum("github_click") : null,
      deployClicks: covered ? sum("deploy_click") : null,
      sponsorClicks: covered ? sum("sponsor_click") : null,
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
  console.table(report(read(file), snapshots ? read(snapshots) : {}, end));
}
