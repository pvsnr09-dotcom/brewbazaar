/**
 * Converts the Claude Code session transcripts in logs/raw/*.jsonl into readable markdown:
 * logs/session-<YYYY-MM-DD>-<n>.md (n counts sessions that started on the same day).
 *
 *   npm run logs:md
 *
 * Kept: user prompts, assistant replies, tool calls with their inputs, and tool output shortened
 * to 40 lines. Left out: model thinking, internal bookkeeping records (API request shapes, cost
 * counters, file-history snapshots) and the automatic context reminders. Run `npm run logs:secrets`
 * first: the raw files are redacted before they are converted.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAW_DIR = join("logs", "raw");
const OUT_DIR = "logs";
const MAX_OUTPUT_LINES = 40;

type Block = {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
  is_error?: boolean;
};
type Entry = {
  type?: string;
  timestamp?: string;
  isMeta?: boolean;
  isSidechain?: boolean;
  isCompactSummary?: boolean;
  message?: { role?: string; content?: string | Block[] };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function fence(text: string, lang = ""): string {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map((m) => m[0].length),
  );
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${lang}\n${text}\n${ticks}`;
}

function shorten(text: string): string {
  const lines = text.split("\n");
  if (lines.length <= MAX_OUTPUT_LINES) return text;
  return `${lines.slice(0, MAX_OUTPUT_LINES).join("\n")}\n… (${lines.length - MAX_OUTPUT_LINES} more lines)`;
}

function toolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content
      .map((part: unknown) =>
        isRecord(part) && typeof part.text === "string"
          ? part.text
          : isRecord(part) && part.type === "image"
            ? "[image]"
            : "",
      )
      .filter(Boolean)
      .join("\n");
  return "";
}

function time(entry: Entry): string {
  return entry.timestamp ? entry.timestamp.slice(11, 19) : "";
}

function render(entries: Entry[]): string {
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.isSidechain || entry.isMeta) continue;
    const content = entry.message?.content;
    if (entry.type === "user") {
      if (typeof content === "string") {
        const label = entry.isCompactSummary
          ? "Context summary (earlier conversation compacted)"
          : "User";
        out.push(`## ${label} · ${time(entry)}\n\n${content.trim()}\n`);
        continue;
      }
      for (const block of content ?? []) {
        if (block.type === "text" && block.text?.trim())
          out.push(`## User · ${time(entry)}\n\n${block.text.trim()}\n`);
        else if (block.type === "tool_result") {
          const text = toolResultText(block.content).trim();
          out.push(
            `**Tool output${block.is_error ? " (error)" : ""}:**\n\n${fence(shorten(text || "(no output)"))}\n`,
          );
        }
      }
    } else if (entry.type === "assistant" && Array.isArray(content)) {
      for (const block of content) {
        if (block.type === "text" && block.text?.trim())
          out.push(`## Claude · ${time(entry)}\n\n${block.text.trim()}\n`);
        else if (block.type === "tool_use")
          out.push(
            `**Tool call: ${block.name ?? "?"}**\n\n${fence(JSON.stringify(block.input ?? {}, null, 2), "json")}\n`,
          );
      }
    }
  }
  return out.join("\n");
}

function main() {
  const files = readdirSync(RAW_DIR)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => {
      const entries = readFileSync(join(RAW_DIR, name), "utf8")
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line) as Entry);
      const first = entries.find((e) => e.timestamp)?.timestamp ?? "unknown";
      return { name, entries, first };
    })
    .sort((a, b) => a.first.localeCompare(b.first));

  const perDay = new Map<string, number>();
  for (const file of files) {
    const day = file.first.slice(0, 10);
    const n = (perDay.get(day) ?? 0) + 1;
    perDay.set(day, n);
    const target = join(OUT_DIR, `session-${day}-${n}.md`);
    const last =
      [...file.entries].reverse().find((e) => e.timestamp)?.timestamp ?? "";
    const header = [
      `# Claude Code session ${day} #${n}`,
      "",
      `- Source: \`logs/raw/${file.name}\``,
      `- From ${file.first} to ${last} (UTC)`,
      "- Secrets were redacted as `[REDACTED-<type>]` (see logs/README.md).",
      "",
    ].join("\n");
    writeFileSync(target, `${header}\n${render(file.entries)}`, "utf8");
    console.log(`${target} ← ${file.name}`);
  }
}

main();
