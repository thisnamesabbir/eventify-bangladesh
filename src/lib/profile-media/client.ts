export function isCanonicalProfileMediaPath(value: string | null | undefined): value is string {
  return Boolean(value && /^[0-9a-f-]{36}\/(avatar|cover)-[a-zA-Z0-9-]+\.[a-z0-9]+$/.test(value));
}

export async function resolveProfileMediaUrl(
  value: string | null | undefined,
  kind: "avatar" | "cover",
  ownerId?: string,
) {
  if (!value) return null;
  if (!isCanonicalProfileMediaPath(value)) {
    if (!ownerId) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      if (url.username || url.password) return null;
      const response = await fetch(`/api/profile-media/legacy/${encodeURIComponent(ownerId)}/${kind}?url=${encodeURIComponent(url.toString())}`, { cache: "no-store" });
      if (!response.ok) return null;
      const result = await response.json() as { url?: string };
      return typeof result.url === "string" ? result.url : null;
    } catch {
      return null;
    }
  }

  const [canonicalOwnerId, fileName] = value.split("/", 2);
  const objectTail = fileName;
  if (!canonicalOwnerId || !objectTail) return null;

  try {
    const response = await fetch(`/api/profile-media/${encodeURIComponent(canonicalOwnerId)}/${kind}/${encodeURIComponent(objectTail)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const result = await response.json() as { signedUrl?: string };
    return typeof result.signedUrl === "string" ? result.signedUrl : null;
  } catch {
    return null;
  }
}
