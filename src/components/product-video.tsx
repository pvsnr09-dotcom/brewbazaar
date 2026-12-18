"use client";

import Image from "next/image";
import { useState } from "react";
import { youtubeEmbedUrl, youtubeThumbnailUrl } from "@/lib/youtube";

/**
 * "Watch how it's brewed" (Phase 9.2). A facade: a plain thumbnail image and a play button. No
 * YouTube script or iframe loads until the button is pressed; then the no-cookie embed loads
 * with autoplay.
 */
export function ProductVideo({
  videoId,
  productName,
}: {
  videoId: string;
  productName: string;
}) {
  const [playing, setPlaying] = useState(false);
  const title = `How to brew ${productName} (video)`;
  return (
    <div className="relative mt-4 aspect-video w-full overflow-hidden rounded-xl bg-brown">
      {playing ? (
        <iframe
          src={youtubeEmbedUrl(videoId)}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          data-testid="product-video-iframe"
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play video: ${title}`}
          data-testid="product-video-play"
          className="group absolute inset-0 flex h-full w-full items-center justify-center focus-visible:outline-4 focus-visible:outline-offset-[-4px] focus-visible:outline-cream"
        >
          {/* unoptimized: the thumbnail loads straight from i.ytimg.com, not via our optimiser. */}
          <Image
            src={youtubeThumbnailUrl(videoId)}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 768px) 48rem, 100vw"
            data-testid="product-video-thumbnail"
            className="object-cover"
          />
          <span
            aria-hidden="true"
            className="relative flex size-16 items-center justify-center rounded-full bg-brown/85 text-cream shadow-lg group-hover:bg-brown"
          >
            <svg
              viewBox="0 0 24 24"
              className="ml-1 size-8"
              fill="currentColor"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </button>
      )}
    </div>
  );
}
