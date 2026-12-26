// Same offline verifier in the drive, extension and static site. Never contacts a server.
import { sponsorPublicKey } from "./sponsorPublic.js";
export const storageName = "davflare.sponsor.v1";
function bytes(value) {
  const raw = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  if (
    btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "") !==
    value
  )
    throw Error();
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
export async function verifySponsor(value) {
  try {
    if (
      typeof value !== "string" ||
      !/^DFSP1\.[\w-]{1,256}\.[\w-]{86}$/.test(value)
    )
      return false;
    const [prefix, body, signature] = value.split(".");
    const key = await crypto.subtle.importKey(
      "raw",
      bytes(sponsorPublicKey),
      "Ed25519",
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      "Ed25519",
      key,
      bytes(signature),
      new TextEncoder().encode(prefix + "." + body),
    );
    if (!valid) return false;
    const data = JSON.parse(new TextDecoder().decode(bytes(body)));
    return data.aud === "davflare-sponsor" && /^[a-f0-9-]{36}$/.test(data.id);
  } catch {
    return false;
  }
}
