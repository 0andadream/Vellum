"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { addresses, hasPool } from "@/lib/config";
import { vellumPoolAbi, erc20Abi } from "@/lib/abi";
import { formatUsdc, parseUsdc, shortAddr } from "@/lib/format";

const STATUS = ["None", "Active", "Repaid", "Defaulted"] as const;

type Row = {
  tokenId: bigint;
  depositor: `0x${string}`;
  faceValue: bigint;
  adjustedValue: bigint;
  creditedValue: bigint;
  bufferedValue: bigint;
  riskScore: number;
  status: number;
};

export default function PoolPage() {
  const addrs = addresses();
  const { address, isConnected } = useAccount();
  const client = usePublicClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [redeemAmt, setRedeemAmt] = useState("");

  const enabled = hasPool();
  const pool = addrs.pool;

  const { data: poolValue } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "poolValue",
    query: { enabled },
  });
  const { data: bufferValue } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "bufferValue",
    query: { enabled },
  });
  const { data: cash } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "cash",
    query: { enabled },
  });
  const { data: supply } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "totalSupply",
    query: { enabled },
  });
  const { data: bufferBps } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "bufferBps",
    query: { enabled },
  });
  const { data: count } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "depositedCount",
    query: { enabled },
  });
  const { data: vinvBal } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: enabled && Boolean(address) },
  });
  const { data: previewOut } = useReadContract({
    address: pool,
    abi: vellumPoolAbi,
    functionName: "previewRedeem",
    args: redeemAmt ? [parseUsdc(redeemAmt)] : undefined,
    query: { enabled: enabled && Boolean(redeemAmt) },
  });

  const { writeContract, data: hash, isPending, error } = useWriteContract();
  const { isLoading } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (!client || !enabled || count === undefined) return;
    let cancelled = false;
    (async () => {
      const out: Row[] = [];
      for (let i = 0n; i < count; i++) {
        const tokenId = await client.readContract({
          address: pool,
          abi: vellumPoolAbi,
          functionName: "depositedIds",
          args: [i],
        });
        const pos = await client.readContract({
          address: pool,
          abi: vellumPoolAbi,
          functionName: "positions",
          args: [tokenId],
        });
        const [depositor, faceValue, adjustedValue, creditedValue, bufferedValue, riskScore, , status] = pos;
        out.push({
          tokenId,
          depositor,
          faceValue,
          adjustedValue,
          creditedValue,
          bufferedValue,
          riskScore: Number(riskScore),
          status: Number(status),
        });
      }
      if (!cancelled) setRows(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [client, enabled, count, pool, hash]);

  if (!enabled) {
    return (
      <div className="rounded-xl border border-paper/10 p-10 text-center">
        <h1 className="font-serif text-3xl">Pool is not configured</h1>
        <p className="mt-3 text-sm text-paper/55">Set NEXT_PUBLIC_VELLUM_POOL and restart the app.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="chip">vINV · fungible layer</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl md:text-5xl">Invoice pool</h1>
          <p className="mt-3 max-w-xl text-paper/60">
            Deposit a verified Invoice NFT. The pool haircuts by Grok&apos;s risk score, skims a{" "}
            {bufferBps !== undefined ? `${Number(bufferBps) / 100}%` : "5%"} first-loss buffer, and
            mints unrestricted vINV — the ERC-20 that can pair with USDC on OKX DEX.
          </p>
        </div>
        <Link href="/portfolio" className="btn-gold">
          Deposit from portfolio
        </Link>
      </div>

      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="NAV (poolValue)" value={`$${formatUsdc(poolValue ?? 0n)}`} />
        <Stat label="First-loss buffer" value={`$${formatUsdc(bufferValue ?? 0n)}`} />
        <Stat label="Cash (redeemable)" value={`$${formatUsdc(cash ?? 0n)}`} />
        <Stat label="vINV supply" value={formatUsdc(supply ?? 0n)} />
      </div>

      <section className="mt-12 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-paper/10 bg-ink-800/40 p-6">
          <h2 className="font-serif text-2xl">Your vINV</h2>
          {!isConnected ? (
            <div className="mt-4">
              <ConnectButton />
            </div>
          ) : (
            <>
              <p className="mt-3 font-serif text-4xl">{formatUsdc(vinvBal ?? 0n)}</p>
              <p className="mt-1 text-sm text-paper/50">
                Redeem pays USDC only after a mocked repayment fills cash. Until then, trade vINV.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <input
                  className="!w-36"
                  placeholder="shares"
                  value={redeemAmt}
                  onChange={(e) => setRedeemAmt(e.target.value)}
                />
                <button
                  className="btn-gold !px-4 !py-2 text-xs"
                  disabled={!redeemAmt || isPending || isLoading}
                  onClick={() =>
                    writeContract({
                      address: pool,
                      abi: vellumPoolAbi,
                      functionName: "redeem",
                      args: [parseUsdc(redeemAmt)],
                    })
                  }
                >
                  Redeem
                </button>
                <button
                  className="btn-ghost !px-3 !py-2 text-xs"
                  disabled={!vinvBal}
                  onClick={() => setRedeemAmt(formatUsdc(vinvBal ?? 0n).replace(/,/g, ""))}
                >
                  Max
                </button>
              </div>
              {previewOut !== undefined && redeemAmt && (
                <p className="mt-2 text-xs text-paper/45">≈ ${formatUsdc(previewOut)} USDC</p>
              )}
            </>
          )}
        </div>

        <div className="rounded-xl border border-paper/10 bg-ink-800/40 p-6">
          <h2 className="font-serif text-2xl">Why this makes volume</h2>
          <p className="mt-3 text-sm leading-relaxed text-paper/70">
            One NFT is a sale. vINV is a market. Same AI-passed paper, now a standard ERC-20 with
            no transfer hooks, so a vINV/USDC pool on OKX DEX can print continuous flow instead of
            waiting for a buyer of the whole invoice.
          </p>
        </div>
      </section>

      <h2 className="mt-14 font-serif text-3xl">Deposited invoices</h2>
      {rows.length === 0 && (
        <p className="mt-4 text-paper/50">
          Empty. Originate a PASS invoice, mint it, then deposit from{" "}
          <Link href="/portfolio" className="text-gold-200">
            Portfolio
          </Link>
          .
        </p>
      )}
      <div className="mt-6 space-y-3">
        {rows.map((r) => (
          <article
            key={r.tokenId.toString()}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-paper/10 bg-ink-800/40 px-5 py-4"
          >
            <div>
              <p className="font-mono text-xs text-gold">#{r.tokenId.toString()}</p>
              <p className="font-serif text-xl">Face ${formatUsdc(r.faceValue)}</p>
              <p className="text-xs text-paper/50">
                adj ${formatUsdc(r.adjustedValue)} · credit ${formatUsdc(r.creditedValue)} · buf $
                {formatUsdc(r.bufferedValue)} · risk {r.riskScore} · {shortAddr(r.depositor)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip">{STATUS[r.status] ?? r.status}</span>
              {r.status === 1 && (
                <>
                  <OracleRepay tokenId={r.tokenId} face={r.faceValue} />
                  <button
                    className="btn-ghost !px-3 !py-1.5 text-xs"
                    disabled={isPending || isLoading}
                    onClick={() =>
                      writeContract({
                        address: pool,
                        abi: vellumPoolAbi,
                        functionName: "markDefaulted",
                        args: [r.tokenId],
                      })
                    }
                  >
                    Mock default
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {error && <p className="mt-4 text-sm text-wax-400">{error.message}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-paper/10 bg-ink-800/50 px-4 py-4">
      <p className="text-[11px] uppercase tracking-[0.16em] text-paper/40">{label}</p>
      <p className="mt-1 font-serif text-2xl">{value}</p>
    </div>
  );
}

function OracleRepay({ tokenId, face }: { tokenId: bigint; face: bigint }) {
  const addrs = addresses();
  const { writeContract, isPending } = useWriteContract();
  const { address } = useAccount();
  const { data: myAllow } = useReadContract({
    address: addrs.usdc,
    abi: erc20Abi,
    functionName: "allowance",
    args: address && addrs.pool ? [address, addrs.pool] : undefined,
    query: { enabled: Boolean(address && addrs.pool) },
  });
  const needApprove = (myAllow ?? 0n) < face;

  return (
    <button
      className="btn-gold !px-3 !py-1.5 text-xs"
      disabled={isPending || !address}
      onClick={() => {
        if (needApprove) {
          writeContract({
            address: addrs.usdc,
            abi: erc20Abi,
            functionName: "approve",
            args: [addrs.pool, face],
          });
        } else {
          writeContract({
            address: addrs.pool,
            abi: vellumPoolAbi,
            functionName: "markRepaid",
            args: [tokenId, face],
          });
        }
      }}
    >
      {needApprove ? "Approve USDC" : "Mock repay"}
    </button>
  );
}
