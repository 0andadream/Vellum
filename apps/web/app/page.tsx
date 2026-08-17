import Link from "next/link";

export default function HomePage() {
  return (
    <div className="space-y-20">
      <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="chip mb-5">X Layer · BuildX AI Season</p>
          <h1 className="font-serif text-5xl leading-[1.05] tracking-tight text-paper md:text-7xl">
            Invoice paper,
            <br />
            <span className="text-gold-200">onchain.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-paper/70">
            Vellum is an AI-gated marketplace for a single real-world asset: SME trade invoices.
            Grok reads the document, scores risk, flags fraud, and only then allows an NFT mint on
            X Layer. Deposit that NFT into the pool to mint fungible <span className="text-gold-200">vINV</span> —
            a vanilla ERC-20 that can pair with USDC on OKX DEX.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/originate" className="btn-gold">
              Originate an invoice
            </Link>
            <Link href="/pool" className="btn-ghost">
              Open the vINV pool
            </Link>
          </div>
        </div>

        <div className="paper shadow-paper rotate-1 rounded-sm p-8 md:p-10">
          <p className="text-[11px] uppercase tracking-[0.2em] text-ink/45">Underwriting memo</p>
          <h2 className="mt-2 font-serif text-3xl text-ink">INV-2026-1842</h2>
          <dl className="mt-6 space-y-3 text-sm text-ink/80">
            <div className="flex justify-between border-b border-ink/10 pb-2">
              <dt>Issuer</dt>
              <dd className="font-medium">Harbor & Pine Textiles Ltd</dd>
            </div>
            <div className="flex justify-between border-b border-ink/10 pb-2">
              <dt>Debtor</dt>
              <dd className="font-medium">Northridge Apparel Co.</dd>
            </div>
            <div className="flex justify-between border-b border-ink/10 pb-2">
              <dt>Face</dt>
              <dd className="font-medium">$24,960.00</dd>
            </div>
            <div className="flex justify-between border-b border-ink/10 pb-2">
              <dt>Risk</dt>
              <dd className="font-medium">18 · Low</dd>
            </div>
            <div className="flex justify-between">
              <dt>Gate</dt>
              <dd className="font-medium text-emerald-800">PASS — mint authorized</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-5">
        {[
          ["01", "Connect", "OKX Wallet or any injected wallet on X Layer."],
          ["02", "Upload", "Invoice PDF or image plus the claim form."],
          ["03", "Verify", "Grok checks authenticity, arithmetic, and fraud."],
          ["04", "Mint", "PASS-gated Invoice NFT on X Layer."],
          ["05", "Pool", "Deposit the NFT, mint vINV, trade vs USDC."],
        ].map(([n, t, d]) => (
          <div key={n} className="rounded-xl border border-paper/10 bg-ink-800/60 p-5">
            <p className="font-mono text-xs text-gold">{n}</p>
            <h3 className="mt-2 font-serif text-2xl">{t}</h3>
            <p className="mt-2 text-sm text-paper/60">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
