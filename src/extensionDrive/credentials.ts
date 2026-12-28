import { Credentials } from "../app/auth";

// The extension credential vault and embedded drive share this in-memory shape.

export interface ExtCredentialRecord {
  davUsername?: string;
  davPassword?: string;
}

/** chrome.storage 记录 → App 凭据;任一字段缺失即视为未登录 */
export function extRecordToCredentials(
  record: ExtCredentialRecord | undefined
): Credentials | null {
  const username = record?.davUsername;
  const password = record?.davPassword;
  if (!username || !password) return null;
  return { username, password };
}

export function credentialsToExtRecord(
  creds: Credentials | null
): ExtCredentialRecord {
  if (!creds) return {};
  return { davUsername: creds.username, davPassword: creds.password };
}
