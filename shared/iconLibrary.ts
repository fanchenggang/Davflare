export type IconEntry = { name: string; url: string };
export type IconDraft = { name: string; description: string; icons: IconEntry[] };
export type IconLibrary = IconDraft & { id: string; etag: string; url: string | null };

// Only these three fields belong in an exported file or a public subscription.
export function parseIconDraft(input: unknown): IconDraft | null {
  const value = input as Partial<IconDraft> | null;
  if (
    typeof value?.name !== "string" ||
    !value.name.trim() ||
    (value.description !== undefined && typeof value.description !== "string") ||
    !Array.isArray(value.icons)
  )
    return null;
  const icons: IconEntry[] = [];
  for (const icon of value.icons) {
    if (
      typeof icon?.name !== "string" ||
      !icon.name.trim() ||
      typeof icon.url !== "string" ||
      !/^https?:\/\//i.test(icon.url)
    )
      return null;
    icons.push({ name: icon.name, url: icon.url });
  }
  return { name: value.name.trim(), description: value.description ?? "", icons };
}
