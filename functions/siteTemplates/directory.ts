import { pageLang } from "./base";
import { DIR_MAX_FILES, DIR_MAX_BYTES, PageLang, pageLabel, escapeHtml, docShell } from "./base";

export type DirFile = { name: string; size: number; uploaded: string };

export function checkDirLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no files" };
  if (count > DIR_MAX_FILES) {
    return { ok: false, error: `file limit exceeded: ${count} > ${DIR_MAX_FILES}` };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad dir" };
  if (bytes > DIR_MAX_BYTES) {
    return { ok: false, error: `size limit exceeded: ${bytes} > ${DIR_MAX_BYTES}` };
  }
  return { ok: true };
}

/** 1536 → "1.5 KB"；与网盘的 humanReadableSize 同一套 1024 进制单位。 */
export function formatSiteBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = unit === 0 ? String(Math.round(value)) : value.toFixed(value >= 100 ? 0 : 1);
  return `${text} ${units[unit]}`;
}

/** 零 JS 页面没法按访客时区显示，统一用 UTC 并标注。 */
export function formatSiteTime(value: string): { iso: string; text: string } | null {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const iso = new Date(time).toISOString();
  return { iso, text: `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` };
}

export function renderDirPage(options: {
  lang: PageLang;
  title: string;
  files: DirFile[];
  subdirs?: number;
}): string {
  if (options.files.length > DIR_MAX_FILES) {
    throw new Error(`file limit exceeded: ${options.files.length} > ${DIR_MAX_FILES}`);
  }
  const lang = pageLang(options.lang);
  const files = options.files.filter((file) => file.name);
  const total = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
  const rows = files
    .map((file) => {
      const name = escapeHtml(file.name);
      const href = escapeHtml(encodeURIComponent(file.name));
      const time = formatSiteTime(file.uploaded);
      const timeCell = time
        ? `<time datetime="${escapeHtml(time.iso)}">${escapeHtml(time.text)}</time>`
        : "";
      return `<tr><td class="name"><a href="${href}" download="${name}">${name}</a></td><td class="num">${escapeHtml(formatSiteBytes(file.size))}</td><td class="time">${timeCell}</td><td class="num"><a class="dl" href="${href}" download="${name}">${escapeHtml(pageLabel(lang, "siteDirDownload"))}</a></td></tr>`;
    })
    .join("");
  const subdirs = Math.max(0, Math.floor(options.subdirs || 0));
  const table = rows
    ? `<table class="files"><thead><tr><th>${escapeHtml(pageLabel(lang, "siteDirName"))}</th><th class="num">${escapeHtml(pageLabel(lang, "siteDirSize"))}</th><th class="time">${escapeHtml(pageLabel(lang, "siteDirModified"))}</th><th class="num"></th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="empty">${escapeHtml(pageLabel(lang, "siteDirEmpty"))}</p>`;
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteDirCount", { count: files.length, size: formatSiteBytes(total) }))}</p>
  ${table}
</section>
${subdirs > 0 ? `<p class="note">${escapeHtml(pageLabel(lang, "siteDirSubdirsNote", { count: subdirs }))}</p>` : ""}`;
  return docShell(lang, options.title, body);
}
