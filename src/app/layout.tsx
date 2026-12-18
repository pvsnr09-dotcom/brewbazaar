import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ChatLauncher } from "@/components/chat-launcher";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "BrewBazaar | Loose tea & coffee, chosen by taste",
    template: "%s | BrewBazaar",
  },
  description:
    "Loose-leaf teas and freshly roasted coffees from India and around the world. Choose by taste notes, origin and roast.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-cream font-sans text-brown">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line text-brown-muted">
          <div className="mx-auto max-w-6xl px-4 py-6 text-sm sm:px-6">
            BrewBazaar: loose tea &amp; coffee, chosen by taste.
          </div>
        </footer>
        <ChatLauncher />
      </body>
    </html>
  );
}
