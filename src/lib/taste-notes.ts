/** Controlled vocabulary for product taste notes (PLAN.md, "Catalogue reference data"). */
export const TASTE_NOTES = [
  "floral",
  "fruity",
  "citrus",
  "malty",
  "nutty",
  "chocolatey",
  "caramel",
  "spicy",
  "earthy",
  "smoky",
  "grassy",
  "honey",
  "berry",
  "woody",
  "minty",
] as const;

export type TasteNote = (typeof TASTE_NOTES)[number];

export function isTasteNote(value: string): value is TasteNote {
  return (TASTE_NOTES as readonly string[]).includes(value);
}

/** Display labels for the quiz ("nutty" → "Nutty"). Kept here, free of Zod, for client components. */
export const FLAVOUR_LABELS: Record<TasteNote, string> = Object.fromEntries(
  TASTE_NOTES.map((note) => [note, note[0]!.toUpperCase() + note.slice(1)]),
) as Record<TasteNote, string>;
