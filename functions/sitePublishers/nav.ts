import { featureDisabledResponse, loadFeatureFlags } from "../_flags";
import { SITES_PREFIX, normalizeSitesHost } from "../_sites";
import { parseNavPayload, renderNavPage } from "../sitePages";
import { putGeneratedSiteIndex } from "../siteIndex";
import { jsonResponse, textResponse } from "../api/_apikey";

import { SitesApiEnv } from "./config";

export async function publishNav(
  env: SitesApiEnv,
  slug: string,
  nav: unknown
): Promise<Response> {
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.sites) return featureDisabledResponse();
  const parsed = parseNavPayload(nav);
  if (!parsed.ok) return textResponse(parsed.error, 400);
  const html = renderNavPage({
    lang: parsed.lang,
    title: parsed.title,
    groups: parsed.groups,
    layout: parsed.layout,
  });
  // 覆盖前把用户的首页移进回收站（#177）
  await putGeneratedSiteIndex(env.BUCKET, `${SITES_PREFIX}${slug}/`, html);
  return jsonResponse({
    slug,
    kind: "nav",
    copied: 1,
    count: parsed.count,
    sitesHost: normalizeSitesHost(env.SITES_HOST) || null,
  });
}
