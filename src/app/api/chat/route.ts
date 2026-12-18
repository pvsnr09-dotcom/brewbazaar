import type { NextRequest } from "next/server";
import { z } from "zod";
import { MAX_CHAT_CHARS, MAX_CHAT_TURNS } from "@/lib/chat-rules";
import {
  clientIp,
  isCrossSite,
  json,
  readJson,
  userFromRequest,
} from "@/server/auth/http";
import {
  checkLimits,
  LIMITS,
  rateLimitKey,
  recordAttempt,
} from "@/server/auth/rate-limit";
import { chatStateSchema, handleChat } from "@/server/chat";

const bodySchema = z.object({
  message: z.string().trim().min(1).max(MAX_CHAT_CHARS),
  /** The last turns, for context only (Quick help mode doesn't need them); at most 8 kept. */
  history: z
    .array(
      z.object({
        role: z.enum(["user", "bot"]),
        text: z.string().max(MAX_CHAT_CHARS),
      }),
    )
    .max(50)
    .default([])
    .transform((h) => h.slice(-MAX_CHAT_TURNS)),
  state: chatStateSchema.default({ step: "none" }),
});

/** POST /api/chat → { reply, products, state, ticketNumber? }. Rate-limited per IP. */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ error: "forbidden" }, 403);
  const key = rateLimitKey("chat", "ip", clientIp(request));
  const { waitSec } = await checkLimits([{ key, limit: LIMITS.chatPerIp }]);
  if (waitSec > 0)
    return json(
      {
        error: "rate_limited",
        message: "Too many messages. Try again in a few minutes.",
      },
      429,
      {
        "Retry-After": String(waitSec),
      },
    );
  await recordAttempt(key, LIMITS.chatPerIp);
  const parsed = bodySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return json(
      {
        error: "invalid_input",
        message: `Messages are 1–${MAX_CHAT_CHARS} characters.`,
      },
      400,
    );
  const user = await userFromRequest(request);
  return json(
    await handleChat({
      text: parsed.data.message,
      state: parsed.data.state,
      user: user ? { id: user.id, email: user.email } : null,
    }),
  );
}
