"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

// The chat panel's code loads only after the button is pressed.
const ChatPanel = dynamic(() => import("@/components/chat-panel"), {
  ssr: false,
});

export function ChatLauncher() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2">
      {open && <ChatPanel onClose={() => setOpen(false)} />}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="chat-panel"
        data-testid="chat-open"
        className="min-h-12 rounded-full bg-brown px-5 font-semibold text-cream shadow-lg hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
      >
        {open ? "Close chat" : "Help & chat"}
      </button>
    </div>
  );
}
