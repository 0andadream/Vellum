"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, usePublicClient, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { addresses, hasContracts } from "@/lib/config";
import { marketplaceAbi, erc20Abi, invoiceNftAbi } from "@/lib/abi";
import { formatUsdc, shortAddr } from "@/lib/format";

type Row = {
  listingId: bigint;
  seller: `0x${string}`;
  tokenId: bigint;
  price: bigint;
  invoice?: string;
  issuer?: string;
};

export default function MarketPage() {
  const client = usePublicClient();
  const { address } = useAccount();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const addrs = addresses();

  const { data: nextId } = useReadContract({
    address: addrs.marketplace,
    abi: marketplaceAbi,
    functionName: "nextListingId",
    query: { enabled: hasContracts() },
  });

  useEffect(() => {
    if (!client || !hasContracts() || !nextId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const out: Row[] = [];
      for (let i = 1n; i < nextId; i++) {
        const L = await client.readContract({
          address: addrs.marketplace,
          abi: marketplaceAbi,
          functionName: "listings",
          args: [i],
        });
        const [seller, , tokenId, price, active] = L;
        if (!active) continue;
        let invoice: string | undefined;
        let issuer: string | undefined;
        try {
          const uri = await client.readContract({
            address: addrs.invoiceNft,
            abi: invoiceNftAbi,
            functionName: "tokenURI",
            args: [tokenId],
          });
          if (uri.startsWith("http")) {
            const meta = await fetch(uri).then((r) => r.json());
            invoice = meta?.vellum?.form?.invoiceNumber;
            issuer = meta?.vellum?.form?.issuer;
          }
        } catch {
          /* ignore */
        }
        out.push({ listingId: i, seller, tokenId, price, invoice, issuer });
      }
      if (!cancelled) {
        setRows(out);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, nextId, addrs.marketplace, addrs.invoiceNft]);

  if (!hasContracts()) {
    return (
      <Empty
        title="Marketplace is dark"
        body="Deploy InvoiceNFT, Marketplace, and USDC, then set the NEXT_PUBLIC_* addresses."
      />
    );
  }

  return (
    <div>
      <p className="chip">Desk</p>
      <h1 className="mt-4 font-serif text-4xl md:text-5xl">Invoice market</h1>
      <p className="mt-3 max-w-xl text-paper/60">
        Listed receivables sit in escrow. Buy pulls USDC from you and delivers the NFT.
      </p>

      {loading && <p className="mt-10 text-paper/40">Reading listings…</p>}
      {!loading && rows.length === 0 && (
        <Empty title="No live paper" body="Originate and list an invoice to open the desk." />
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {rows.map((r) => (
          <article key={r.listingId.toString()} className="rounded-xl border border-paper/10 bg-ink-800/50 p-5">
            <p className="font-mono text-xs text-gold">#{r.tokenId.toString()}</p>
            <h2 className="mt-1 font-serif text-2xl">{r.invoice ?? `Invoice NFT ${r.tokenId}`}</h2>
            <p className="mt-1 text-sm text-paper/55">{r.issuer ?? shortAddr(r.seller)}</p>
            <p className="mt-4 font-serif text-3xl">${formatUsdc(r.price)}</p>
            <div className="mt-5 flex items-center justify-between">
              <Link href={`/asset/${r.tokenId}`} className="text-sm text-gold-200">
                Details
              </Link>
              {address?.toLowerCase() === r.seller.toLowerCase() ? (
                <span className="text-xs text-paper/40">Your listing</span>
              ) : (
                <BuyButton listingId={r.listingId} price={r.price} />
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function BuyButton({ listingId, price }: { listingId: bigint; price: bigint }) {
  const addrs = addresses();
  const { address } = useAccount();
  const { data: allowance } = useReadContract({
    address: addrs.usdc,
    abi: erc20Abi,
    functionName: "allowance",
    args: address ? [address, addrs.marketplace] : undefined,
    query: { enabled: Boolean(address) },
  });
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isLoading } = useWaitForTransactionReceipt({ hash });
  const needApprove = (allowance ?? 0n) < price;

  return (
    <button
      className="btn-gold !px-4 !py-2 text-xs"
      disabled={!address || isPending || isLoading}
      onClick={() => {
        if (needApprove) {
          writeContract({
            address: addrs.usdc,
            abi: erc20Abi,
            functionName: "approve",
            args: [addrs.marketplace, price],
          });
        } else {
          writeContract({
            address: addrs.marketplace,
            abi: marketplaceAbi,
            functionName: "buy",
            args: [listingId],
          });
        }
      }}
    >
      {isPending || isLoading ? "Confirm in wallet…" : needApprove ? "Approve USDC" : "Buy"}
    </button>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-12 rounded-xl border border-paper/10 p-10 text-center">
      <h2 className="font-serif text-3xl">{title}</h2>
      <p className="mx-auto mt-3 max-w-md text-sm text-paper/55">{body}</p>
      <Link href="/originate" className="btn-gold mt-6">
        Originate
      </Link>
    </div>
  );
}
