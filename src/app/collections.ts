import { useCallback, useEffect, useState } from "react";
import { authFetch, getCredentials, getApiBase } from "./auth";
import { getLang } from "./strings";
import type { Collection } from "../../shared/collections";

export type Summary = Pick<
  Collection,
  "id" | "title" | "pinned" | "updatedAt" | "etag"
> & { count: number; shared: boolean; refs: string[] };
export const label = (zh: string, en: string) => (getLang() === "zh" ? zh : en);
const endpoint = "/api/collections";
export const linkOf = (doc: Collection) =>
  getApiBase() + "/showcase/" + doc.id + "/" + doc.publication!.token;
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const owner = getCredentials();
  const response = await authFetch(url, {
    method: "GET",
    ...init,
    redirect: "error",
    cache: "no-store",
  });
  if (response.status === 401 || response.status === 403)
    throw Error(label("请检查登录或授权", "Check sign-in and permissions"));
  if (response.status === 507)
    throw Error(label("存储空间不足", "Storage full"));
  if (owner !== getCredentials())
    throw Error(label("账号已变更", "Account changed"));
  if (
    !response.headers.get("content-type")?.includes("application/json") ||
    response.status === 405
  )
    throw Error(
      label(
        "请检查连接并升级 Davflare 服务",
        "Check connection and update Davflare",
      ),
    );
  const data = (await response.json()) as { error?: string };
  if (!response.ok) {
    if (data.error === "conditional-write")
      throw Error(
        label(
          "存储服务无法确认条件写入，集合暂时只读",
          "Storage cannot verify conditional writes. Collections are read-only.",
        ),
      );
    if (data.error === "snapshot-only")
      throw Error(
        label(
          "部分原件缺少版本标识，请使用独立发布",
          "Some originals have no version ID. Use an independent snapshot.",
        ),
      );
    if (data.error === "published")
      throw Error(label("请先撤回分享", "Revoke the share first"));
    if (data.error === "unavailable")
      throw Error(
        label(
          "资料已变化，请刷新后重新检查",
          "Sources changed. Refresh and check the selection.",
        ),
      );
    if (response.status === 409 || response.status === 412)
      throw Error(
        label(
          "另一端已修改，请刷新核对后重试",
          "Changed on another device. Refresh and review.",
        ),
      );
    if (response.status === 413)
      throw Error(
        label("请分批添加，每次最多 100 项", "Add up to 100 items at a time"),
      );
    throw Error(
      label(
        "未能确认操作结果，请刷新核对",
        "Could not confirm. Refresh to verify.",
      ),
    );
  }
  return data as T;
}
export const readCollection = (id: string) =>
  request<Collection>(endpoint + "?id=" + encodeURIComponent(id));
export async function listCollections() {
  let cursor = "";
  const all: Summary[] = [];
  do {
    const page: { collections: Summary[]; cursor: string | null } =
      await request(endpoint + "?cursor=" + encodeURIComponent(cursor));
    all.push(...page.collections);
    cursor = page.cursor || "";
  } while (cursor);
  return all.sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
}
export function useCollections(enabled = true) {
  const [items, set] = useState<Summary[]>([]);
  const [error, fail] = useState("");
  const [busy, wait] = useState(enabled);
  const [tick, update] = useState(0);
  const refresh = useCallback(() => update((v) => v + 1), []);
  useEffect(() => {
    if (!enabled || !getCredentials()) {
      set([]);
      wait(false);
      return;
    }
    let active = true;
    wait(true);
    fail("");
    listCollections()
      .then((rows) => {
        if (active) set(rows);
      })
      .catch((err) => {
        if (active) fail(err.message);
      })
      .finally(() => {
        if (active) wait(false);
      });
    window.addEventListener("davflare-collections", refresh);
    return () => {
      active = false;
      window.removeEventListener("davflare-collections", refresh);
    };
  }, [enabled, tick, refresh]);
  return { items, error, busy, refresh };
}
export const previewShare = (doc: Collection, body: object) =>
  request<{ review: string; items: Collection["items"] }>(
    "/api/collection-shares",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "If-Match": doc.etag },
      body: JSON.stringify({
        ...body,
        id: doc.id,
        mutationId: crypto.randomUUID(),
        action: "preview",
      }),
    },
  );
export type Saved = Collection & { failures?: number[]; duplicates?: number };
export async function mutate(
  doc: Pick<Collection, "id" | "etag"> | null,
  body: object,
  method = doc ? "PATCH" : "POST",
  sharing = false,
) {
  const id = doc?.id || crypto.randomUUID(),
    mutationId = crypto.randomUUID(),
    owner = getCredentials();
  const headers = new Headers({ "Content-Type": "application/json" });
  if (doc) headers.set("If-Match", doc.etag);
  const payload = JSON.stringify({ ...body, id, mutationId });
  const result = await request<Saved>(
    sharing ? "/api/collection-shares" : endpoint,
    { method, headers, body: payload },
  ).catch(async (err) => {
    if (owner && owner === getCredentials()) {
      const found = await readCollection(id).catch(() => null);
      if (found?.revision === mutationId) return found as Saved;
    }
    throw err;
  });
  window.dispatchEvent(new Event("davflare-collections"));
  return result;
}
