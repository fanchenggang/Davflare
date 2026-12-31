import { isInternalKey, verifyBasicAuth } from "../api/_apikey";
import { loadFeatureFlags } from "../_flags";
import type { WebDavEnv } from "./davTypes";

function validPath(path: string) {
  return (
    !isInternalKey(path) &&
    !/[\\\x00-\x1f]/.test(path) &&
    path.split("/").every((part) => part && part !== "." && part !== "..")
  );
}

// Owner credentials are never substituted for a member. Only single-target
// methods may reach the normal DAV handlers, using the already decoded key.
export async function memberAccess(env: WebDavEnv, request: Request, path: string) {
  if (!env.WEBDAV_MEMBERS || env.WEBDAV_PUBLIC_READ === "1") return null;
  let accounts;
  try {
    accounts = JSON.parse(env.WEBDAV_MEMBERS);
  } catch {
    return null;
  }
  if (!Array.isArray(accounts) || accounts.length > 100) return null;
  const user = accounts.find(
    (member) =>
      typeof member?.username === "string" &&
      member.username &&
      !member.username.includes(":") &&
      member.username !== env.WEBDAV_USERNAME &&
      typeof member.password === "string" &&
      verifyBasicAuth(request, member.username, member.password),
  );
  if (!user) return null;
  const root = user.root;
  if (
    typeof root !== "string" ||
    !validPath(root) ||
    !validPath(path) ||
    !(path === root || path.startsWith(root + "/")) ||
    !["reader", "editor"].includes(user.role) ||
    accounts.filter((a) => a?.username === user.username).length !== 1 ||
    !(await loadFeatureFlags(env.BUCKET)).webdav
  )
    return false;
  if (["PROPFIND", "GET", "HEAD"].includes(request.method)) return true;
  return (
    user.role === "editor" &&
    path !== root &&
    !new URL(request.url).search &&
    !request.headers.has("fd-thumbnail") &&
    ["PUT", "MKCOL"].includes(request.method)
  );
}
