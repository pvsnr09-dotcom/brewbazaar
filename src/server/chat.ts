import { z } from "zod";
import { classify, isYes, REFUSAL } from "@/lib/chat-rules";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/money";
import { createTicket } from "@/server/tickets";

/**
 * The support chat (extras 2), "Quick help mode": keyword rules, no model. It does three things:
 * suggest up to 3 real active products, answer questions from our product data only, and open a
 * support ticket after the customer confirms. It never invents prices or codes.
 */

export const chatStateSchema = z.object({
  step: z.enum(["none", "describe", "email", "confirm"]).default("none"),
  description: z.string().max(500).optional(),
  email: z.email().max(254).optional(),
});
export type ChatState = z.infer<typeof chatStateSchema>;

export type ChatProduct = { name: string; priceRange: string; href: string };
export type ChatReply = {
  reply: string;
  products: ChatProduct[];
  state: ChatState;
  ticketNumber?: number;
  mode: "quick-help";
};

const NONE: ChatState = { step: "none" };

function priceRange(prices: number[]): string {
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max
    ? formatPrice(min)
    : `${formatPrice(min)}–${formatPrice(max)}`;
}

async function suggest(type: "TEA" | "COFFEE" | null, notes: string[]) {
  const where = {
    isActive: true,
    variants: { some: {} },
    ...(type && { type }),
  };
  let rows = await db.product.findMany({
    where:
      notes.length > 0 ? { ...where, tasteNotes: { hasSome: notes } } : where,
    orderBy: { name: "asc" },
    take: 3,
    select: {
      slug: true,
      name: true,
      variants: { select: { pricePaise: true } },
    },
  });
  if (rows.length === 0 && notes.length > 0)
    rows = await db.product.findMany({
      where,
      orderBy: { name: "asc" },
      take: 3,
      select: {
        slug: true,
        name: true,
        variants: { select: { pricePaise: true } },
      },
    });
  return rows.map((p) => ({
    name: p.name,
    priceRange: priceRange(p.variants.map((v) => v.pricePaise)),
    href: `/products/${p.slug}`,
  }));
}

/** A product named in the message (longest name wins), from active products only. */
async function productNamed(text: string) {
  const products = await db.product.findMany({
    where: { isActive: true, variants: { some: {} } },
    select: {
      slug: true,
      name: true,
      origin: true,
      description: true,
      tasteNotes: true,
      brewWaterMl: true,
      brewTempC: true,
      brewTimeSec: true,
      variants: { select: { pricePaise: true } },
    },
  });
  const lower = text.toLowerCase();
  return (
    products
      .filter((p) => lower.includes(p.name.toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0] ?? null
  );
}

export async function handleChat(input: {
  text: string;
  state: ChatState;
  user: { id: string; email: string } | null;
}): Promise<ChatReply> {
  const { text, state, user } = input;
  const reply = (
    r: string,
    s: ChatState = NONE,
    products: ChatProduct[] = [],
  ): ChatReply => ({
    reply: r,
    products,
    state: s,
    mode: "quick-help",
  });

  // Ticket flow: describe → (email if logged out) → confirm → create.
  if (state.step === "describe") {
    const description = text.trim();
    if (description.length < 5)
      return reply("Please describe the problem in a few words.", state);
    if (!user)
      return reply("Thanks. What email should we reply to?", {
        step: "email",
        description,
      });
    return reply(
      `I'll open a support ticket: "${description}". Shall I create it? (yes / no)`,
      { step: "confirm", description, email: user.email },
    );
  }
  if (state.step === "email") {
    const email = z.email().safeParse(text.trim());
    if (!email.success)
      return reply(
        "That doesn't look like an email address. Please try again.",
        state,
      );
    return reply(
      `I'll open a support ticket: "${state.description ?? ""}" and reply to ${email.data}. Shall I create it? (yes / no)`,
      { step: "confirm", description: state.description, email: email.data },
    );
  }
  if (state.step === "confirm") {
    if (!isYes(text) || !state.description || !(user?.email ?? state.email))
      return reply("OK, I haven't created a ticket. Anything else?");
    const ticket = await createTicket({
      userId: user?.id ?? null,
      email: user?.email ?? state.email ?? "",
      subject: state.description.slice(0, 60),
      description: state.description,
    });
    return {
      ...reply(
        `Done: ticket #${ticket.number} is open. Our team will reply by email.`,
      ),
      ticketNumber: ticket.number,
    };
  }

  const intent = classify(text);
  if (intent.kind === "refuse") return reply(REFUSAL);
  if (intent.kind === "issue")
    return reply(
      "Sorry about that. Please describe what went wrong (and your order number if you have it).",
      {
        step: "describe",
      },
    );

  const named = await productNamed(text);
  if (named && intent.kind !== "suggest") {
    return reply(
      `${named.name} comes from ${named.origin}. Taste notes: ${named.tasteNotes.join(", ")}. ` +
        `Price: ${priceRange(named.variants.map((v) => v.pricePaise))}. ` +
        `Brew with ${named.brewWaterMl} ml at ${named.brewTempC} °C for ${named.brewTimeSec} s.`,
      NONE,
      [
        {
          name: named.name,
          priceRange: priceRange(named.variants.map((v) => v.pricePaise)),
          href: `/products/${named.slug}`,
        },
      ],
    );
  }
  if (intent.kind === "suggest") {
    const products = await suggest(intent.type, intent.notes);
    if (products.length === 0)
      return reply(
        "I couldn't find a match right now. Try browsing all products.",
      );
    return reply("You might like:", NONE, products);
  }
  return reply(
    "I can suggest a tea or coffee, answer questions about a product (name it), or report an issue.",
  );
}
