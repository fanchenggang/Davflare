import { authFetch } from "./auth";
import { translate } from "./strings";

export interface HostedImage {
  etag?: string;
  id: string;
  name: string;
  size: number;
  uploaded: string;
  contentType: string;
  url: string | null;
  markdown: string;
}

export interface ImagesResponse {
  sitesHost: string | null;
  images: HostedImage[];
}

export async function listImages(): Promise<ImagesResponse> {
  const response = await authFetch("/api/images");
  if (!response.ok) throw new Error((await response.text()) || translate("loadImagesFailed"));
  return response.json();
}

export async function uploadImage(file: File): Promise<HostedImage> {
  // Browser Headers / fetch require ByteString (ISO-8859-1). Chinese paste names
  // like「粘贴图片 ….png」must be percent-encoded; backend images.ts decodes when
  // encodeURIComponent(decoded) === header (same as CLI #192 / PicGo #198).
  const response = await authFetch("/api/images", {
    method: "POST",
    headers: { "X-File-Name": encodeURIComponent(file.name) },
    body: file,
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("uploadImageFailed"));
  }
  return response.json();
}

export async function renameImage(id: string, name: string): Promise<Pick<HostedImage, "id" | "name" | "url" | "markdown">> {
  const response = await authFetch("/api/images", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, name }),
  });
  if (!response.ok) throw new Error((await response.text()) || translate("renameImageFailed"));
  return response.json();
}

export async function deleteImage(id: string): Promise<void> {
  const response = await authFetch(`/api/images?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("deleteImageFailed"));
  }
}
