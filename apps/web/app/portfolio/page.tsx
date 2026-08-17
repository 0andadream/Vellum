"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, usePublicClient, useWriteContract, useWaitForTransactionReceipt, useReadContract } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { addresses, hasContracts, hasPool } from "@/lib/config";
import { invoiceNftAbi, marketplaceAbi, erc20Abi, vellumPoolAbi } from "@/lib/abi";
import { formatUsdc, parseUsdc } from "@/lib/format";

type Holding = {
  tokenId: bigint;
  invoice?: string;
  face?: string;
};

export default function PortfolioPage() {
  const { address, isConnected } = useAccount();
  const client = usePublicClient();
  const addrs = addresses();
  const [held, setHeld] = useState<Holding[]>([]);
  const [loading, setLoading] = useState(false);

  const { data: nextId } = useReadContract({
    address: addrs.invoiceNft,
    abi: invoiceNftAbi,
    functionName: "nextId",
    query: { enabled: hasContracts() && isConnected },
  });

  const { data: usdcBal } = useReadContract({
    address: addrs.usdc,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address && addrs.usdc) },
  });

  const { writeContract, isPending } = useWriteContract();

  useEffect(() => {
    if (!client || !address || !nextId || !hasContracts()) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const out: Holding[] = [];
      for (let i = 1n; i < nextId; i++) {
        try {
          const owner = await client.readContract({
            address: addrs.invoiceNft,
            abi: invoiceNftAbi,
            functionName: "ownerOf",
            args: [i],
          });
          if (owner.toLowerCase() !== address.toLowerCase()) continue;
          let invoice: string | undefined;
          let face: string | undefined;
          try {
            const uri = await client.readContract({
              address: addrs.invoiceNft,
              abi: invoiceNftAbi,
              functionName: "tokenURI",
              args: [i],
            });
            if (uri.startsWith("http")) {
              const meta = await fetch(uri).then((r) => r.json());
              invoice = meta?.vellum?.form?.invoiceNumber;
              face = meta?.vellum?.form?.faceValueUsd;
            }
          } catch {
            /* ignore */
          }
          out.push({ tokenId: i, invoice, face });
        } catch {
          /* burned / missing */
        }
      }
      if (!cancelled) {
        setHeld(out);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, address, nextId, addrs.invoiceNft]);

  if (!isConnected) {
    return (
      <div className="py-16 text-center">
        <h1 className="font-serif text-4xl">Connect to see your paper</h1>
        <div className="mt-6 flex justify-center">
          <ConnectButton />
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="chip">Holdings</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-serif text-4xl md:text-5xl">Portfolio</h1>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-[0.16em] text-paper/40">USDC</p>
          <p className="font-serif text-2xl">${formatUsdc(usdcBal ?? 0n)}</p>
          {addrs.usdc && (
            <button
              className="btn-ghost mt-2 !px-3 !py-1 text-xs"
              disabled={isPending}
              onClick={() =>
                writeContract({
                  address: addrs.usdc,
                  abi: erc20Abi,
                  functionName: "faucet",
                })
              }
            >
              Faucet 100k (MockUSDC)
            </button>
          )}
        </div>
      </div>

      {loading && <p className="mt-10 text-paper/40">Scanning your NFTs…</p>}
      {!loading && held.length === 0 && (
        <p className="mt-10 text-paper/50">
          No invoices yet.{" "}
          <Link href="/originate" className="text-gold-200">
            Originate one
          </Link>
          .
        </p>
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {held.map((h) => (
          <article key={h.tokenId.toString()} className="rounded-xl border border-paper/10 bg-ink-800/50 p-5">
            <p className="font-mono text-xs text-gold">#{h.tokenId.toString()}</p>
            <h2 className="mt-1 font-serif text-2xl">{h.invoice ?? `Invoice ${h.tokenId}`}</h2>
            {h.face && <p className="mt-2 text-paper/60">Face ${Number(h.face).toLocaleString()}</p>}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Link href={`/asset/${h.tokenId}`} className="text-sm text-gold-200">
                Open
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <DepositButton tokenId={h.tokenId} />
                <ListForm tokenId={h.tokenId} suggested={h.face} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function DepositButton({ tokenId }: { tokenId: bigint }) {
  const addrs = addresses();
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isLoading } = useWaitForTransactionReceipt({ hash });
  const { data: approved } = useReadContract({
    address: addrs.invoiceNft,
    abi: invoiceNftAbi,
    functionName: "getApproved",
    args: [tokenId],
    query: { enabled: hasPool() },
  });
  const { data: preview } = useReadContract({
    address: addrs.pool,
    abi: vellumPoolAbi,
    functionName: "previewDeposit",
    args: [tokenId],
    query: { enabled: hasPool() },
  });
  if (!hasPool()) return null;
  const needApprove = approved?.toLowerCase() !== addrs.pool.toLowerCase();
  const shares = preview?.[0];

  return (
    <button
      className="btn-ghost !px-3 !py-1.5 text-xs"
      disabled={isPending || isLoading}
      title={shares !== undefined ? `≈ ${formatUsdc(shares)} vINV` : "Deposit into vINV pool"}
      onClick={() => {
        if (needApprove) {
          writeContract({
            address: addrs.invoiceNft,
            abi: invoiceNftAbi,
            functionName: "approve",
            args: [addrs.pool, tokenId],
          });
        } else {
          writeContract({
            address: addrs.pool,
            abi: vellumPoolAbi,
            functionName: "deposit",
            args: [tokenId],
          });
        }
      }}
    >
      {needApprove ? "Approve pool" : shares !== undefined ? `Pool · ${formatUsdc(shares)} vINV` : "Deposit pool"}
    </button>
  );
}

function ListForm({ tokenId, suggested }: { tokenId: bigint; suggested?: string }) {
  const addrs = addresses();
  const [price, setPrice] = useState(suggested ?? "");
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isLoading } = useWaitForTransactionReceipt({ hash });
  const { data: approved } = useReadContract({
    address: addrs.invoiceNft,
    abi: invoiceNftAbi,
    functionName: "getApproved",
    args: [tokenId],
  });
  const needApprove = approved?.toLowerCase() !== addrs.marketplace.toLowerCase();

  return (
    <div className="flex items-center gap-2">
      <input
        className="!w-28 !py-1.5"
        placeholder="USDC"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
      />
      <button
        className="btn-gold !px-3 !py-1.5 text-xs"
        disabled={!price || isPending || isLoading}
        onClick={() => {
          if (needApprove) {
            writeContract({
              address: addrs.invoiceNft,
              abi: invoiceNftAbi,
              functionName: "approve",
              args: [addrs.marketplace, tokenId],
            });
          } else {
            writeContract({
              address: addrs.marketplace,
              abi: marketplaceAbi,
              functionName: "list",
              args: [addrs.invoiceNft, tokenId, parseUsdc(price)],
            });
          }
        }}
      >
        {needApprove ? "Approve" : "List"}
      </button>
    </div>
  );
}
