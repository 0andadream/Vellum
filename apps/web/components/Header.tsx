"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton } from "@rainbow-me/rainbowkit";

const links = [
  { href: "/originate", label: "Originate" },
  { href: "/pool", label: "Pool" },
  { href: "/market", label: "Market" },
  { href: "/portfolio", label: "Portfolio" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-paper/10 bg-ink/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-paper text-ink font-serif text-lg leading-none">
            V
          </span>
          <span className="font-serif text-xl tracking-tight">Vellum</span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-paper/70 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={path?.startsWith(l.href) ? "text-gold-200" : "hover:text-paper"}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <ConnectButton chainStatus="icon" showBalance={false} />
      </div>
    </header>
  );
}
