import { NextRequest, NextResponse } from "next/server";
import { loadVerification } from "@/lib/store";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await loadVerification(id);
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({
    name: `Vellum Invoice ${row.form.invoiceNumber}`,
    description: row.report.explanation,
    image: row.previewDataUrl || "",
    attributes: [
      { trait_type: "Issuer", value: row.form.issuer },
      { trait_type: "Debtor", value: row.form.debtor },
      { trait_type: "Invoice", value: row.form.invoiceNumber },
      { trait_type: "Face Value (USD)", value: row.form.faceValueUsd },
      { trait_type: "Risk Score", value: row.report.riskScore },
      { trait_type: "Passed", value: row.report.passed ? "Yes" : "No" },
    ],
    vellum: {
      id: row.id,
      docHash: row.docHash,
      verificationHash: row.verificationHash,
      report: row.report,
      form: row.form,
      docCid: row.docCid,
      metaCid: row.metaCid,
    },
  });
}
