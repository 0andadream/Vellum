import { NextRequest, NextResponse } from "next/server";
import { keccak256 } from "viem";
import { analyzeInvoice } from "@/lib/grok";
import { pinFile, pinJSON } from "@/lib/pinata";
import { saveVerification, loadVerification } from "@/lib/store";
import type { InvoiceForm, StoredVerification } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function asForm(data: FormData): InvoiceForm {
  return {
    issuer: String(data.get("issuer") ?? ""),
    debtor: String(data.get("debtor") ?? ""),
    invoiceNumber: String(data.get("invoiceNumber") ?? ""),
    faceValueUsd: String(data.get("faceValueUsd") ?? ""),
    issueDate: String(data.get("issueDate") ?? ""),
    dueDate: String(data.get("dueDate") ?? ""),
  };
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const row = await loadVerification(id);
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function POST(req: NextRequest) {
  const data = await req.formData();
  const file = data.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }

  const form = asForm(data);
  if (!form.issuer || !form.debtor || !form.invoiceNumber || !form.faceValueUsd) {
    return NextResponse.json({ error: "missing invoice fields" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const docHash = keccak256(bytes);
  const mime = file.type || "application/octet-stream";
  const isImage = mime.startsWith("image/");
  const isPdf = mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  let extraText = "";
  if (isPdf) {
    extraText = `[PDF uploaded: ${file.name}, ${bytes.byteLength} bytes. Analyze using the originator fields; treat filename and size as weak signals only.]`;
  }

  const imageBase64 = isImage ? Buffer.from(bytes).toString("base64") : undefined;
  const preview = isImage ? `data:${mime};base64,${imageBase64}` : undefined;

  const { report, model, fallback } = await analyzeInvoice({
    form,
    imageBase64,
    imageMime: mime,
    extraText,
  });

  const canonical = JSON.stringify({
    passed: report.passed,
    authenticity: report.authenticity,
    riskScore: report.riskScore,
    recommendedPriceUsdc: report.recommendedPriceUsdc,
    extracted: report.extracted,
    fieldMatch: report.fieldMatch,
    fraudFlags: report.fraudFlags,
    docHash,
    form,
  });
  const verificationHash = keccak256(Buffer.from(canonical));

  const id = crypto.randomUUID();
  const origin = req.nextUrl.origin;

  const docCid = await pinFile(`vellum-doc-${id}-${file.name}`, bytes, mime);

  const metadata = {
    name: `Vellum Invoice ${form.invoiceNumber}`,
    description: report.explanation,
    image: docCid ? `ipfs://${docCid}` : preview ?? "",
    external_url: `${origin}/verify/${id}`,
    attributes: [
      { trait_type: "Issuer", value: form.issuer },
      { trait_type: "Debtor", value: form.debtor },
      { trait_type: "Invoice", value: form.invoiceNumber },
      { trait_type: "Face Value (USD)", value: form.faceValueUsd },
      { trait_type: "Risk Score", value: report.riskScore },
      { trait_type: "Passed", value: report.passed ? "Yes" : "No" },
      { trait_type: "Due Date", value: form.dueDate },
    ],
    vellum: {
      id,
      docHash,
      verificationHash,
      report,
      form,
      model,
      fallback,
    },
  };

  const metaCid = report.passed ? await pinJSON(`vellum-meta-${id}`, metadata) : undefined;
  const tokenURI = metaCid ? `ipfs://${metaCid}` : `${origin}/api/meta/${id}`;

  const stored: StoredVerification = {
    id,
    createdAt: new Date().toISOString(),
    form,
    report,
    docHash,
    verificationHash,
    docCid,
    metaCid,
    tokenURI,
    fileName: file.name,
    mimeType: mime,
    previewDataUrl: preview,
  };
  await saveVerification(stored);

  return NextResponse.json({ ...stored, model, fallback, previewDataUrl: preview ? "omitted" : undefined });
}
