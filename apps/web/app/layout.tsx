import type { Metadata } from "next";
import { Newsreader, Source_Sans_3 } from "next/font/google";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
});

const geist = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Vellum — AI-verified invoices on X Layer",
  description: "Upload a trade invoice. Grok underwrites it. Passed claims mint as NFTs and trade in USDC.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${newsreader.variable} ${geist.variable}`}>
      <body className="font-sans antialiased">
        <Providers>
          <Header />
          <main className="mx-auto min-h-[calc(100vh-8.5rem)] max-w-6xl px-5 py-10">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
