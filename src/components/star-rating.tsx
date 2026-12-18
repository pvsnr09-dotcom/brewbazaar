/**
 * Five stars filled in proportion to the rating, announced as text ("Rated 4.3 out of 5").
 * The filled row is a clipped copy over an outline row, so no SVG ids are needed.
 */
export function StarRating({
  value,
  size = "md",
  testId,
}: {
  value: number;
  size?: "sm" | "md";
  testId?: string;
}) {
  const clamped = Math.min(5, Math.max(0, value));
  const label = `Rated ${Number.isInteger(clamped) ? clamped : clamped.toFixed(1)} out of 5`;
  const text = size === "sm" ? "text-base" : "text-xl";
  return (
    <span
      role="img"
      aria-label={label}
      data-testid={testId}
      className={`relative inline-block leading-none tracking-wider ${text}`}
    >
      <span aria-hidden="true" className="text-brown/25">
        ★★★★★
      </span>
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 overflow-hidden whitespace-nowrap text-coffee"
        style={{ width: `${(clamped / 5) * 100}%` }}
      >
        ★★★★★
      </span>
    </span>
  );
}
