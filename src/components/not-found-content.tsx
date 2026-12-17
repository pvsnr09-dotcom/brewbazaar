import Link from "next/link";

export function NotFoundContent({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <section
      data-testid="not-found"
      className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6"
    >
      <p className="text-sm font-semibold tracking-widest text-tea uppercase">
        404
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold">{title}</h1>
      <p className="mt-3 text-brown-muted">{message}</p>
      <Link
        href="/products"
        className="mt-8 inline-flex items-center rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
      >
        Browse all teas &amp; coffees
      </Link>
    </section>
  );
}
