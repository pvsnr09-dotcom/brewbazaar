/**
 * Generates public/products/<slug>.svg for every seed product.
 * Tea: leaf motif on a green-tinted background. Coffee: bean motif that darkens with roast level.
 * Each SVG is self-contained (viewBox, system fonts, no external images) and kept under 4 KB.
 *
 * Usage: npm run images:generate
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RoastLevel } from "@prisma/client";
import { products, type SeedProduct } from "../prisma/seed-data/products";

const OUT_DIR = join(process.cwd(), "public", "products");
const MAX_BYTES = 4096;

const ROAST_COLOURS: Record<
  RoastLevel,
  { bean: string; crease: string; label: string }
> = {
  LIGHT: { bean: "#b9824d", crease: "#7a4b22", label: "Light roast" },
  MEDIUM: { bean: "#8b5a2b", crease: "#4f2f14", label: "Medium roast" },
  MEDIUM_DARK: {
    bean: "#6a3d1c",
    crease: "#2f1a0b",
    label: "Medium-dark roast",
  },
  DARK: { bean: "#3f2414", crease: "#1a0e07", label: "Dark roast" },
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Small deterministic hash so each product's motif is placed a little differently. */
function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Splits a name into at most two lines of about 24 characters each. */
function wrapName(name: string, max = 24): string[] {
  if (name.length <= max) return [name];
  const words = name.split(" ");
  let first = "";
  while (words.length && (first + " " + words[0]).trim().length <= max) {
    first = (first + " " + words.shift()).trim();
  }
  return [first, words.join(" ")];
}

const LEAF = "M0-62C34-40 36 30 0 62C-36 30-34-40 0-62Z";
const BEAN =
  "M0-60C34-60 46-20 46 4C46 38 26 60 0 60C-26 60-46 38-46 4C-46-20-34-60 0-60Z";

function teaMotif(seed: number): string {
  const a = -30 + (seed % 25);
  const b = 25 + ((seed >> 5) % 25);
  const leaf = (
    x: number,
    y: number,
    rot: number,
    scale: number,
    fill: string,
  ) =>
    `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})"><path d="${LEAF}" fill="${fill}"/><path d="M0-52V54M0-20L-16-34M0 0L16-14M0 20L-14 8" stroke="#e4efdd" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
  return (
    `<circle cx="200" cy="118" r="88" fill="#cfe3c3"/>` +
    leaf(176, 120, a, 1.15, "#3d6b35") +
    leaf(232, 112, b, 0.85, "#6f9a5e")
  );
}

function coffeeMotif(seed: number, roast: RoastLevel): string {
  const { bean, crease } = ROAST_COLOURS[roast];
  const a = -35 + (seed % 20);
  const b = 20 + ((seed >> 5) % 25);
  const beanShape = (x: number, y: number, rot: number, scale: number) =>
    `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})"><path d="${BEAN}" fill="${bean}"/><path d="M2-52C-18-20 20 18-2 52" stroke="${crease}" stroke-width="7" fill="none" stroke-linecap="round"/></g>`;
  return (
    `<circle cx="200" cy="118" r="88" fill="#f1d6a9"/>` +
    beanShape(172, 122, a, 1) +
    beanShape(236, 108, b, 0.8)
  );
}

function productSvg(product: SeedProduct): string {
  const seed = hash(product.slug);
  const isTea = product.type === "TEA";
  const background = isTea ? "#e4efdd" : "#f8e7c9";
  const accent = isTea ? "#3d6b35" : "#94560b";
  const kind = isTea
    ? "TEA"
    : `COFFEE · ${ROAST_COLOURS[product.roastLevel ?? "MEDIUM"].label.toUpperCase()}`;
  const motif = isTea
    ? teaMotif(seed)
    : coffeeMotif(seed, product.roastLevel ?? "MEDIUM");
  const lines = wrapName(product.name);
  const nameY = lines.length === 1 ? 252 : 240;
  const name = lines
    .map(
      (line, i) =>
        `<tspan x="200" y="${nameY + i * 26}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300" role="img" aria-label="${escapeXml(product.name)}">`,
    `<title>${escapeXml(product.name)}</title>`,
    `<rect width="400" height="300" fill="${background}"/>`,
    motif,
    `<text x="200" y="${lines.length === 1 ? 222 : 214}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="600" letter-spacing="2" fill="${accent}">${escapeXml(kind)}</text>`,
    `<text text-anchor="middle" font-family="Georgia, Cambria, 'Times New Roman', serif" font-size="22" font-weight="700" fill="#3a2419">${name}</text>`,
    `</svg>`,
    "",
  ].join("\n");
}

/**
 * Generic images for products added in the admin without an image URL (Phase 5): one for tea and
 * one per coffee roast, named like src/lib/product-image.ts expects. Committed, so the app never
 * writes files at runtime.
 */
function placeholders(): { file: string; svg: string }[] {
  const make = (
    slug: string,
    type: SeedProduct["type"],
    roastLevel: SeedProduct["roastLevel"],
  ) => ({
    file: `${slug}.svg`,
    svg: productSvg({
      slug,
      name: "BrewBazaar",
      type,
      roastLevel,
    } as SeedProduct),
  });
  return [
    make("_placeholder-tea", "TEA", null),
    ...(Object.keys(ROAST_COLOURS) as RoastLevel[]).map((roast) =>
      make(
        `_placeholder-coffee-${roast.toLowerCase().replace("_", "-")}`,
        "COFFEE",
        roast,
      ),
    ),
  ];
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const { file, svg } of placeholders())
    writeFileSync(join(OUT_DIR, file), svg);
  let largest = 0;
  for (const product of products) {
    const svg = productSvg(product);
    const bytes = Buffer.byteLength(svg, "utf8");
    if (bytes >= MAX_BYTES) {
      throw new Error(
        `${product.slug}.svg is ${bytes} bytes (limit ${MAX_BYTES}).`,
      );
    }
    largest = Math.max(largest, bytes);
    writeFileSync(join(OUT_DIR, `${product.slug}.svg`), svg);
  }
  console.log(
    `Wrote ${products.length} SVGs to public/products (largest ${largest} bytes, limit ${MAX_BYTES}).`,
  );
}

main();
