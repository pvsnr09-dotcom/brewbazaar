/**
 * YouTube links for the product video (Phase 9.2). Only the 11-character video ID is stored;
 * the page builds thumbnail and embed URLs from it. Zod-free so client code may import it.
 */

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
]);

export function isYoutubeId(value: string): boolean {
  return VIDEO_ID.test(value);
}

/**
 * The video ID from a youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ or
 * youtube.com/embed/ link (http or https), or null for anything else.
 */
export function parseYoutubeId(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  let id: string | null = null;
  if (host === "youtu.be" || host === "www.youtu.be") {
    if (parts.length === 1) id = parts[0]!;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (parts.length === 1 && parts[0] === "watch")
      id = url.searchParams.get("v");
    else if (
      parts.length === 2 &&
      (parts[0] === "shorts" || parts[0] === "embed")
    )
      id = parts[1]!;
  }
  return id !== null && isYoutubeId(id) ? id : null;
}

export function youtubeThumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}
