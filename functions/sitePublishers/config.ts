import { SiteConfig, siteConfigKey } from "../_sites";

export interface SitesApiEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
  SITES_HOST?: string;
}

export async function saveSiteConfig(bucket: R2Bucket, config: SiteConfig): Promise<void> {
  await bucket.put(siteConfigKey(config.slug), JSON.stringify(config), {
    httpMetadata: { contentType: "application/json" },
  });
}
