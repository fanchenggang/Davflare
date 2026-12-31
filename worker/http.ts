export interface Env {
  BUCKET: R2Bucket;
  HISTORY?: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
  WEBDAV_PUBLIC_READ?: string;
  SITES_HOST?: string;
  TRASH_RETENTION_DAYS?: string;
  AUDIT_LOG?: string;
  BOOKMARK_CHECK_HOSTS?: string;
  ACTION_WEBHOOK_URL?: string;
  MOUNTS_KEY?: string;
  MOUNTS_PREVIOUS_KEY?: string;
}

export type Assets = (request: Request) => Promise<Response>;

// The request-scoped state used by HTTP handlers on either deployment target.
export interface RequestContext<Env> {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
  data: Record<string, unknown>;
}

export type Handler<Env> = (context: RequestContext<Env>) => Response | Promise<Response>;
