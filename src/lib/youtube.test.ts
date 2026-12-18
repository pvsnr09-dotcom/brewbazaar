import { describe, expect, it } from "vitest";
import { parseYoutubeId, youtubeEmbedUrl } from "@/lib/youtube";

const ID = "dQw4w9WgXcQ";

describe("parseYoutubeId", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `https://m.youtube.com/watch?feature=share&v=${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/embed/${ID}`,
    `  https://youtu.be/${ID}  `,
  ])("accepts %s", (url) => {
    expect(parseYoutubeId(url)).toBe(ID);
  });

  it.each([
    "",
    ID, // a bare ID is not a link
    "not a url",
    `https://vimeo.com/${ID}`,
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://evil.example/youtu.be/${ID}`,
    `https://www.youtube.com/watch?v=short`,
    `https://www.youtube.com/watch?v=${ID}x`,
    `https://www.youtube.com/watch`,
    `https://www.youtube.com/playlist?list=${ID}`,
    `https://www.youtube.com/shorts/${ID}/extra`,
    `https://youtu.be/`,
    `javascript:alert(1)//youtu.be/${ID}`,
    `ftp://youtu.be/${ID}`,
    `https://user:pw@youtu.be/${ID}`,
    `https://www.youtube.com/embed/<script>`,
  ])("rejects %s", (url) => {
    expect(parseYoutubeId(url)).toBeNull();
  });

  it("builds a no-cookie autoplay embed URL", () => {
    expect(youtubeEmbedUrl(ID)).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`,
    );
  });
});
