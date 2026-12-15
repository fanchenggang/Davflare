import { HostedImage } from "./images";
import { strings } from "./strings";

export type PhotoOptions = {
  format: string;
  quality: number;
  watermark: string;
  edge: number;
};
export const original: PhotoOptions = {
  format: "original",
  quality: 82,
  watermark: "",
  edge: 2048,
};

export function photoLinks(images: HostedImage[], mode: string) {
  return images
    .filter((i) => i.url)
    .map((i) => {
      if (mode === "Markdown") return i.markdown;
      if (mode === "HTML") {
        const img = document.createElement("img");
        img.src = i.url!;
        img.alt = i.name;
        return img.outerHTML;
      }
      return i.url;
    })
    .join("\n");
}

export async function processPhoto(file: File, options: PhotoOptions) {
  if (options.format === "original") return file;
  if (file.size > 20 * 1024 * 1024 || !/^image\/(jpeg|png|webp|avif)$/i.test(file.type))
    throw new Error(strings.photoUnsupported);
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(
      1,
      Math.min(4096, Math.max(64, options.edge)) / Math.max(bitmap.width, bitmap.height)
    );
    canvas.width = Math.max(1, Math.round(scale * bitmap.width));
    canvas.height = Math.max(1, Math.round(scale * bitmap.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(strings.photoUnsupported);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (options.watermark.trim()) {
      const padding = Math.max(2, canvas.width * 0.02);
      ctx.font = "bold " + Math.max(10, canvas.width * 0.035) + "px sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.shadowColor = "black";
      ctx.shadowBlur = 4;
      ctx.fillStyle = "white";
      ctx.fillText(
        options.watermark,
        canvas.width - padding,
        canvas.height - padding,
        canvas.width * 0.9
      );
    }
    const type = "image/" + options.format;
    let blob: Blob;
    if (!import.meta.env.VITE_EXTENSION_BUILD && options.format === "avif") {
      const { default: encode } = await import("@jsquash/avif/encode.js");
      const data = await encode(ctx.getImageData(0, 0, canvas.width, canvas.height), {
        quality: options.quality,
        speed: 8,
      });
      blob = new Blob([data], { type });
    } else {
      blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b?.type === type ? resolve(b) : reject(new Error(strings.photoUnsupported))),
          type,
          options.quality / 100
        )
      );
    }
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + options.format, {
      type,
    });
  } finally {
    bitmap.close();
  }
}
export async function inspectPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const dimensions = bitmap.width + " × " + bitmap.height;
  bitmap.close();
  const { parse } = await import("exifr");
  const meta = await parse(file, ["Make", "Model", "ISO", "DateTimeOriginal"]).catch(
    () => null
  );
  return [
    dimensions,
    file.type,
    meta?.Make,
    meta?.Model,
    meta?.ISO && "ISO " + meta.ISO,
    meta?.DateTimeOriginal?.toString(),
  ]
    .filter(Boolean)
    .join(" · ");
}
