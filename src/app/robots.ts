import type { MetadataRoute } from "next";

/** Crawlers may index the shop; private and API paths are disallowed. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/api",
        "/account",
        "/cart",
        "/checkout",
        "/orders",
        "/subscribe",
      ],
    },
  };
}
