import { NextRequest, NextResponse } from "next/server";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, type Hex, type Address } from "viem";
import { loadVerification } from "@/lib/store";
import { configuredChain, EIP712_DOMAIN_NAME, EIP712_DOMAIN_VERSION, MINT_TYPES } from "@/lib/config";
import { invoiceNftAbi } from "@/lib/abi";
import { parseUsdc } from "@/lib/format";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const pk = process.env.VERIFIER_PRIVATE_KEY as Hex | undefined;
  const nft = process.env.NEXT_PUBLIC_INVOICE_NFT as Address | undefined;
  if (!pk) return NextResponse.json({ error: "VERIFIER_PRIVATE_KEY not set" }, { status: 503 });
  if (!nft) return NextResponse.json({ error: "NEXT_PUBLIC_INVOICE_NFT not set" }, { status: 503 });

  const body = (await req.json()) as { id?: string; to?: Address };
  if (!body.id || !body.to) return NextResponse.json({ error: "id and to required" }, { status: 400 });

  const row = await loadVerification(body.id);
  if (!row) return NextResponse.json({ error: "verification not found" }, { status: 404 });
  if (!row.report.passed) return NextResponse.json({ error: "verification failed — mint blocked" }, { status: 403 });

  const chain = configuredChain();
  const client = createPublicClient({ chain, transport: http() });
  const nonce = await client.readContract({
    address: nft,
    abi: invoiceNftAbi,
    functionName: "nonces",
    args: [body.to],
  });

  const due = Math.floor(new Date(row.form.dueDate + "T00:00:00Z").getTime() / 1000);
  const faceValue = parseUsdc(row.form.faceValueUsd);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
  const account = privateKeyToAccount(pk.startsWith("0x") ? pk : (`0x${pk}` as Hex));

  const message = {
    to: body.to,
    tokenURI: row.tokenURI,
    docHash: row.docHash,
    verificationHash: row.verificationHash,
    riskScore: BigInt(Math.round(row.report.riskScore)),
    faceValue,
    dueDate: BigInt(due),
    deadline,
    nonce,
  };

  const signature = await account.signTypedData({
    domain: {
      name: EIP712_DOMAIN_NAME,
      version: EIP712_DOMAIN_VERSION,
      chainId: chain.id,
      verifyingContract: nft,
    },
    types: MINT_TYPES,
    primaryType: "MintAuthorization",
    message,
  });

  return NextResponse.json({
    to: body.to,
    tokenURI: row.tokenURI,
    docHash: row.docHash,
    verificationHash: row.verificationHash,
    riskScore: message.riskScore.toString(),
    faceValue: faceValue.toString(),
    dueDate: due,
    deadline: deadline.toString(),
    nonce: nonce.toString(),
    signature,
    verifier: account.address,
  });
}
