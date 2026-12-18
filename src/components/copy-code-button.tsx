"use client";

import { useState } from "react";

export function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => setCopied(true));
      }}
      aria-label={`Copy code ${code}`}
      className="min-h-11 rounded-full border border-brown px-4 font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
    >
      <span aria-live="polite">{copied ? "Copied" : "Copy code"}</span>
    </button>
  );
}
