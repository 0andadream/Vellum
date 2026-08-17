"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import type { StoredVerification } from "@/lib/types";
import { addresses, hasContracts } from "@/lib/config";
import { invoiceNftAbi } from "@/lib/abi";
import { formatUsdc, parseUsdc, riskLabel } from "@/lib/format";

export default function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { address, isConnected } = useAccount();
  const [row, setRow] = useState<StoredVerification | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const { data: hash, writeContract, isPending, error: writeErr } = useWriteContract();
  const { isLoading: confirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    fetch(`/api/verify?id=${id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Verification not found");
        setRow(await r.json());
      })
      .catch((e) => setErr(e.message));
  }, [id]);

  async function mint() {
    if (!row || !address) return;
    setSigning(true);
    setErr(null);
    try {
      const res = await fetch("/api/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, to: address }),
      });
      const auth = await res.json();
      if (!res.ok) throw new Error(auth.error || "Signer unavailable");
      writeContract({
        address: addresses().invoiceNft,
        abi: invoiceNftAbi,
        functionName: "mintWithAuth",
        args: [
          auth.to,
          auth.tokenURI,
          auth.docHash,
          auth.verificationHash,
          BigInt(auth.riskScore),
          BigInt(auth.faceValue),
          BigInt(auth.dueDate),
          BigInt(auth.deadline),
          auth.signature,
        ],
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Mint failed");
    } finally {
      setSigning(false);
    }
  }

  if (err && !row) return <p className="text-wax-400">{err}</p>;
  if (!row) return <p className="text-paper/50">Loading underwriting memo…</p>;

  const { report, form } = row;
  const rec = parseUsdc(String(report.recommendedPriceUsdc));

  return (
    <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
      <div>
        <p className="chip">Step 2 · Underwriting</p>
        <h1 className="mt-4 font-serif text-4xl">{form.invoiceNumber}</h1>
        <p className="mt-2 text-paper/60">
          {form.issuer} → {form.debtor}
        </p>

        <div className="mt-8 flex flex-wrap items-end gap-6">
          <Stat label="Gate" value={report.passed ? "PASS" : "FAIL"} tone={report.passed ? "ok" : "bad"} />
          <Stat label="Authenticity" value={`${Math.round(report.authenticity)}`} />
          <Stat label="Risk" value={`${Math.round(report.riskScore)} · ${riskLabel(report.riskScore)}`} />
          <Stat label="Face" value={`$${Number(form.faceValueUsd).toLocaleString()}`} />
          <Stat label="Bid hint" value={`$${formatUsdc(rec)}`} />
        </div>

        <p className="mt-8 max-w-2xl text-[17px] leading-relaxed text-paper/80">{report.explanation}</p>

        {report.fraudFlags.length > 0 && (
          <ul className="mt-6 space-y-2">
            {report.fraudFlags.map((f) => (
              <li key={f.code} className="rounded-lg border border-wax/40 bg-wax/10 px-4 py-3 text-sm">
                <span className="font-mono text-xs uppercase text-wax-400">{f.severity}</span>
                <span className="ml-2">{f.detail}</span>
              </li>
            ))}
          </ul>
        )}

        <dl className="mt-8 grid gap-3 text-sm md:grid-cols-2">
          {Object.entries(report.fieldMatch).map(([k, ok]) => (
            <div key={k} className="flex justify-between rounded-md bg-ink-800/70 px-3 py-2">
              <dt className="capitalize text-paper/50">{k}</dt>
              <dd>{ok ? "Match" : "Mismatch"}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-6 break-all font-mono text-[11px] text-paper/35">
          doc {row.docHash}
          <br />
          report {row.verificationHash}
          {row.metaCid ? (
            <>
              <br />
              ipfs://{row.metaCid}
            </>
          ) : null}
        </p>

        <div className="mt-8">
          {!report.passed ? (
            <p className="text-sm text-wax-400">Mint is blocked. Fix the document and originate again.</p>
          ) : !hasContracts() ? (
            <p className="text-sm text-gold-200">
              Contracts are not configured. Deploy, then set NEXT_PUBLIC_INVOICE_NFT /
              MARKETPLACE / USDC to mint.
            </p>
          ) : !isConnected ? (
            <ConnectButton />
          ) : isSuccess ? (
            <div className="space-y-3">
              <p className="text-emerald-300">Minted. Open your portfolio to list it.</p>
              <Link href="/portfolio" className="btn-gold">
                Go to portfolio
              </Link>
            </div>
          ) : (
            <button className="btn-gold" disabled={signing || isPending || confirming} onClick={mint}>
              {signing || isPending || confirming ? "Minting on X Layer…" : "Mint verified NFT"}
            </button>
          )}
          {(err || writeErr) && <p className="mt-3 text-sm text-wax-400">{err || writeErr?.message}</p>}
          {hash && <p className="mt-2 break-all font-mono text-[11px] text-paper/40">{hash}</p>}
        </div>
      </div>

      <div>
        {row.previewDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.previewDataUrl}
            alt="Uploaded invoice"
            className="shadow-paper w-full rounded-sm border border-paper/10"
          />
        ) : (
          <div className="paper rounded-sm p-8">
            <p className="text-xs uppercase tracking-[0.16em] text-ink/40">{row.fileName}</p>
            <p className="mt-3 font-serif text-2xl text-ink">{form.invoiceNumber}</p>
            <p className="mt-2 text-sm text-ink/60">Document pinned {row.docCid ? `ipfs://${row.docCid}` : "locally"}.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-[0.16em] text-paper/40">{label}</p>
      <p
        className={`mt-1 font-serif text-2xl ${
          tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-wax-400" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
