export const permissions = ["read", "upload", "modify", "delete", "share", "publish"] as const;
export type Permission = (typeof permissions)[number];
export interface KeyPolicy {
  directories: "all" | string[];
  permissions: Permission[];
  confirm: boolean;
}

export function validPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 1024 &&
    !/[\\\x00-\x1f\x7f]/.test(value) &&
    value.split("/").every((p) => p && p === p.trim() && ![".", "..", "_$flaredrive$"].includes(p))
  );
}

export function validPolicy(input: unknown): input is KeyPolicy {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const { directories, permissions: rights, confirm } = input as KeyPolicy;
  return (
    Object.keys(input).every((k) => ["directories", "permissions", "confirm"].includes(k)) &&
    typeof confirm === "boolean" &&
    Array.isArray(rights) &&
    rights.length > 0 &&
    rights.length === new Set(rights).size &&
    rights.every((p) => permissions.includes(p)) &&
    (directories === "all" ||
      (Array.isArray(directories) &&
        directories.length > 0 &&
        directories.length <= 100 &&
        directories.every(validPath)))
  );
}

export function inScope(policy: KeyPolicy | undefined, path: string) {
  return (
    !policy ||
    (validPath(path) &&
      (policy.directories === "all" ||
        policy.directories.some((root) => path === root || path.startsWith(root + "/"))))
  );
}

export function isSitePath(path: unknown): boolean {
  return typeof path === "string" && (path === "sites" || path.startsWith("sites/"));
}

export function permits(policy: KeyPolicy | undefined, right: Permission, ...paths: string[]) {
  if (!policy) return true;
  return (
    policy.permissions.includes(right) &&
    paths.every(
      (p) =>
        inScope(policy, p) &&
        (right === "read" || !isSitePath(p) || policy.permissions.includes("publish")),
    )
  );
}

export function direct(policy: KeyPolicy | undefined, right: Permission, ...paths: string[]) {
  return !policy || (!policy.confirm && permits(policy, right, ...paths));
}
