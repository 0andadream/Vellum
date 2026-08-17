"use client";

import { use, useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { addresses, hasContracts } from "@/lib/config";
import { invoiceNftAbi } from "@/lib/abi";
import { formatDate, formatUsdc, riskLabel, shortAddr } from "@/lib/format";

export default function AssetPage({ params }: { params: Promise<{ tokenId: string }> }) {
  const { tokenId } = use(params);
  const id = BigInt(tokenId);
  const client = usePublicClient();
  const addrs = addresses();
  const [state, setState] = useState<{
    owner?: string;
    uri?: string;
    risk?: number;
    face?: bigint;
    due?: number;
    originator?: string;
    invoice?: string;
    issuer?: string;
    debtor?: string;
    explanation?: string;
  }>({});

  useEffect(() => {
    if (!client || !hasContracts()) return;
    (async () => {
      const [owner, uri, asset] = await Promise.all([
        client.readContract({ address: addrs.invoiceNft, abi: invoiceNftAbi, functionName: "ownerOf", args: [id] }),
        client.readContract({ address: addrs.invoiceNft, abi: invoiceNftAbi, functionName: "tokenURI", args: [id] }),
        client.readContract({ address: addrs.invoiceNft, abi: invoiceNftAbi, functionName: "assets", args: [id] }),
      ]);
      const [, , riskScore, faceValue, dueDate, originator] = asset;
      let invoice, issuer, debtor, explanation;
      try {
        if (uri.startsWith("http") || uri.startsWith("ipfs://")) {
          const url = uri.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${uri.slice(7)}` : uri;
          const meta = await fetch(url).then((r) => r.json());
          invoice = meta?.vellum?.form?.invoiceNumber ?? meta?.name;
          issuer = meta?.vellum?.form?.issuer;
          debtor = meta?.vellum?.form?.debtor;
          explanation = meta?.description;
        }
      } catch {
        /* ignore */
      }
      setState({
        owner,
        uri,
        risk: Number(riskScore),
        face: faceValue,
        due: Number(dueDate),
        originator,
        invoice,
        issuer,
        debtor,
        explanation,
      });
    })();
  }, [client, addrs.invoiceNft, id]);

  return (
    <div className="mx-auto max-w-3xl">
      <p className="chip">Token #{tokenId}</p>
      <h1 className="mt-4 font-serif text-4xl md:text-5xl">{state.invoice ?? `Invoice NFT ${tokenId}`}</h1>
      <p className="mt-3 text-paper/60">
        {state.issuer} {state.debtor ? `→ ${state.debtor}` : null}
      </p>

      <dl className="mt-10 grid gap-4 md:grid-cols-2">
        <Fact k="Owner" v={shortAddr(state.owner)} />
        <Fact k="Originator" v={shortAddr(state.originator)} />
        <Fact k="Face" v={state.face !== undefined ? `$${formatUsdc(state.face)}` : "—"} />
        <Fact k="Due" v={state.due ? formatDate(state.due) : "—"} />
        <Fact k="Risk" v={state.risk !== undefined ? `${state.risk} · ${riskLabel(state.risk)}` : "—"} />
        <Fact k="Metadata" v={state.uri ?? "—"} />
      </dl>

      {state.explanation && (
        <p className="mt-10 text-lg leading-relaxed text-paper/75">{state.explanation}</p>
      )}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-ink-800/60 px-4 py-3">
      <dt className="text-[11px] uppercase tracking-[0.16em] text-paper/40">{k}</dt>
      <dd className="mt-1 break-all text-sm">{v}</dd>
    </div>
  );
}
