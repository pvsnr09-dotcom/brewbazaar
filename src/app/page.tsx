import Link from "next/link";

export default function HomePage() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <p className="text-sm font-semibold tracking-widest text-tea uppercase">
          Tea &amp; coffee shop
        </p>
        <h1 className="mt-3 max-w-2xl font-display text-4xl leading-tight font-semibold sm:text-6xl">
          Loose tea &amp; coffee, chosen by taste
        </h1>
        <p className="mt-5 max-w-xl text-lg text-brown-muted">
          From Darjeeling to Yirgacheffe: pick by taste notes, origin and roast,
          in 100&nbsp;g and 250&nbsp;g packs.
        </p>
        <Link
          href="/products"
          className="mt-8 inline-flex items-center rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          Browse the shop
        </Link>
        <Link
          href="/taste-match"
          className="mt-8 ml-3 inline-flex items-center rounded-full border border-brown px-6 py-3 font-semibold hover:bg-brown/5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown"
        >
          Find your match
        </Link>
      </section>

      <section
        aria-label="What we sell"
        className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-2 sm:px-6"
      >
        <div className="rounded-2xl bg-tea-soft p-6">
          <h2 className="font-display text-2xl font-semibold text-tea">Tea</h2>
          <p className="mt-2">
            Darjeeling, Assam and Nilgiri, plus sencha, oolong and herbal
            blends. Floral, malty, grassy.
          </p>
        </div>
        <div className="rounded-2xl bg-coffee-soft p-6">
          <h2 className="font-display text-2xl font-semibold text-coffee">
            Coffee
          </h2>
          <p className="mt-2">
            Single origins from Chikmagalur to Colombia, light to dark roast.
            Chocolatey, fruity, nutty.
          </p>
        </div>
      </section>
    </>
  );
}
