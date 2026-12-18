"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_CHARS, QUICK_REPLIES } from "@/lib/chat-rules";

type Product = { name: string; priceRange: string; href: string };
type Turn = { role: "user" | "bot"; text: string; products?: Product[] };
type State = { step: string; description?: string; email?: string };

function isReply(
  v: unknown,
): v is { reply: string; products: Product[]; state: State } {
  return (
    !!v && typeof v === "object" && "reply" in v && typeof v.reply === "string"
  );
}

export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([
    {
      role: "bot",
      text: "Hi! Quick help mode: I can suggest a tea or coffee, answer product questions, or report an issue.",
    },
  ]);
  const [state, setState] = useState<State>({ step: "none" });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  async function send(message: string) {
    const clean = message.trim().slice(0, MAX_CHAT_CHARS);
    if (!clean || busy) return;
    const history = turns.map(({ role, text: t }) => ({
      role,
      text: t.slice(0, MAX_CHAT_CHARS),
    }));
    setTurns((t) => [...t, { role: "user", text: clean }]);
    setText("");
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: clean, history, state }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (isReply(body)) {
        setState(body.state);
        setTurns((t) => [
          ...t,
          { role: "bot", text: body.reply, products: body.products },
        ]);
      } else {
        const msg =
          body &&
          typeof body === "object" &&
          "message" in body &&
          typeof body.message === "string"
            ? body.message
            : "Something went wrong. Try again.";
        setTurns((t) => [...t, { role: "bot", text: msg }]);
      }
    } catch {
      setTurns((t) => [
        ...t,
        { role: "bot", text: "Couldn't reach the server. Try again." },
      ]);
    }
    setBusy(false);
  }

  return (
    <section
      id="chat-panel"
      aria-label="Support chat"
      data-testid="chat-panel"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="flex max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] flex-col rounded-2xl border border-line bg-cream shadow-xl"
    >
      <ol
        aria-live="polite"
        className="grow space-y-2 overflow-y-auto p-4 text-sm"
        data-testid="chat-log"
      >
        {turns.map((turn, i) => (
          <li
            key={i}
            className={turn.role === "user" ? "text-right" : ""}
            data-testid={`chat-${turn.role}`}
          >
            <span
              className={`inline-block rounded-xl px-3 py-2 ${turn.role === "user" ? "bg-brown text-cream" : "bg-white"}`}
            >
              {turn.text}
            </span>
            {turn.products && turn.products.length > 0 && (
              <ul className="mt-1 space-y-1">
                {turn.products.map((p) => (
                  <li key={p.href}>
                    <Link
                      href={p.href}
                      prefetch={false}
                      className="underline underline-offset-4"
                      data-testid="chat-product"
                    >
                      {p.name}
                    </Link>{" "}
                    · {p.priceRange}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-1 px-4">
        {QUICK_REPLIES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void send(q)}
            disabled={busy}
            className="min-h-11 rounded-full border border-line px-3 text-xs hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-brown"
          >
            {q}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
        className="flex gap-2 p-4"
      >
        <label htmlFor="chat-input" className="sr-only">
          Message
        </label>
        <input
          id="chat-input"
          ref={input}
          value={text}
          maxLength={MAX_CHAT_CHARS}
          onChange={(e) => setText(e.target.value)}
          data-testid="chat-input"
          className="min-h-11 grow rounded-lg border border-line bg-white px-3 focus-visible:outline-2 focus-visible:outline-brown"
        />
        <button
          type="submit"
          disabled={busy}
          data-testid="chat-send"
          className="min-h-11 rounded-full bg-brown px-4 font-semibold text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:opacity-60"
        >
          Send
        </button>
      </form>
    </section>
  );
}
