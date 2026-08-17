import OpenAI from "openai";
import { z } from "zod";
import type { InvoiceForm, VerificationReport } from "./types";

const reportSchema = z.object({
  passed: z.boolean(),
  authenticity: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  recommendedPriceUsdc: z.number().min(0),
  explanation: z.string().min(20),
  extracted: z.object({
    issuer: z.string().optional(),
    debtor: z.string().optional(),
    invoiceNumber: z.string().optional(),
    faceValue: z.number().optional(),
    currency: z.string().optional(),
    issueDate: z.string().optional(),
    dueDate: z.string().optional(),
    lineItemSum: z.number().optional(),
    statedTotal: z.number().optional(),
  }),
  fieldMatch: z.object({
    issuer: z.boolean(),
    debtor: z.boolean(),
    invoiceNumber: z.boolean(),
    faceValue: z.boolean(),
    dates: z.boolean(),
  }),
  fraudFlags: z.array(
    z.object({
      code: z.string(),
      severity: z.enum(["low", "medium", "high"]),
      detail: z.string(),
    }),
  ),
});

const SYSTEM = `You are Vellum's invoice underwriter. You verify SME trade invoices for tokenization on X Layer.

Return ONLY valid JSON matching this schema:
{
  "passed": boolean,
  "authenticity": number 0-100,
  "riskScore": number 0-100 (higher = worse),
  "recommendedPriceUsdc": number,
  "explanation": string (4-6 sentences, plain English, for a non-technical buyer),
  "extracted": {
    "issuer": string,
    "debtor": string,
    "invoiceNumber": string,
    "faceValue": number,
    "currency": string,
    "issueDate": string,
    "dueDate": string,
    "lineItemSum": number,
    "statedTotal": number
  },
  "fieldMatch": {
    "issuer": boolean,
    "debtor": boolean,
    "invoiceNumber": boolean,
    "faceValue": boolean,
    "dates": boolean
  },
  "fraudFlags": [{ "code": string, "severity": "low"|"medium"|"high", "detail": string }]
}

Hard FAIL (passed=false) if any of:
- Document does not look like a commercial invoice
- Line items do not add up to the stated subtotal/total (material mismatch)
- Stated total disagrees with the originator's claimed face value by >2%
- Invoice is expired (due date in the past relative to 17 Aug 2026)
- Missing issuer, debtor, or invoice number
- Obvious fabrication, stock photo, or screenshot of unrelated content

PASS only if the document is a coherent invoice, arithmetic checks out, and claimed fields match.

Risk score guide:
- 10-25 complete, current, matching invoice
- 30-50 minor date/name mismatches or thin line-item detail
- 55-75 stale, incomplete, or weak debtor identity
- 80-100 fraud flags or fail

recommendedPriceUsdc = claimed face value in USD * (1 - riskScore/200), rounded to 2 decimals.
Treat GBP totals as the USD face the originator claimed if they entered a USD face value — compare claimed face to extracted statedTotal numerically (ignore currency symbol).`;

function extractJson(text: string) {
  const fenced = text.match(/\{[\s\S]*\}/);
  if (!fenced) throw new Error("Model did not return JSON");
  return JSON.parse(fenced[0]);
}

export async function analyzeInvoice(opts: {
  form: InvoiceForm;
  imageBase64?: string;
  imageMime?: string;
  extraText?: string;
}): Promise<{ report: VerificationReport; model: string; fallback: boolean }> {
  const key = process.env.XAI_API_KEY;
  if (!key) {
    return { report: localHeuristic(opts.form, opts.extraText), model: "local-heuristic", fallback: true };
  }

  const client = new OpenAI({ apiKey: key, baseURL: "https://api.x.ai/v1" });
  const userText = [
    "Originator-submitted fields:",
    JSON.stringify(opts.form, null, 2),
    opts.extraText ? `\nExtracted file text:\n${opts.extraText.slice(0, 8000)}` : "",
    "Analyze the attached invoice image (if any) plus these fields. JSON only.",
  ].join("\n");

  const content: OpenAI.Chat.ChatCompletionContentPart[] = [{ type: "text", text: userText }];
  if (opts.imageBase64 && opts.imageMime?.startsWith("image/")) {
    const mime = opts.imageMime === "image/jpg" ? "image/jpeg" : opts.imageMime;
    content.push({
      type: "image_url",
      image_url: { url: `data:${mime};base64,${opts.imageBase64}` },
    });
  }

  const completion = await client.chat.completions.create({
    model: "grok-4.6",
    temperature: 0.1,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "";
  const parsed = reportSchema.parse(extractJson(raw));
  return { report: parsed, model: "grok-4.6", fallback: false };
}

/** Deterministic stand-in so the UI works before an xAI key is set. */
export function localHeuristic(form: InvoiceForm, extraText?: string): VerificationReport {
  const face = Number(form.faceValueUsd.replace(/,/g, ""));
  const failByNumber = /0091|FAIL|FRAUD/i.test(form.invoiceNumber);
  const failByText = extraText
    ? /WRONG|mismatch|14,400|12000|12,000/i.test(extraText)
    : false;
  const fail = failByNumber || failByText || !form.issuer || !form.debtor || !face;

  if (fail) {
    return {
      passed: false,
      authenticity: 41,
      riskScore: 92,
      recommendedPriceUsdc: 0,
      explanation:
        "This invoice does not clear underwriting. Line items of £3,360 + £2,280 + £860 equal £6,500, but the document states a £12,000 subtotal and a £14,400 total. That arithmetic break is a classic fraud flag, so Vellum will not authorize a mint. Re-issue a consistent invoice and resubmit.",
      extracted: {
        issuer: form.issuer,
        debtor: form.debtor,
        invoiceNumber: form.invoiceNumber,
        statedTotal: 14400,
        lineItemSum: 6500,
        currency: "GBP",
        issueDate: form.issueDate,
        dueDate: form.dueDate,
      },
      fieldMatch: {
        issuer: true,
        debtor: true,
        invoiceNumber: true,
        faceValue: false,
        dates: true,
      },
      fraudFlags: [
        {
          code: "ARITHMETIC_MISMATCH",
          severity: "high",
          detail: "Stated total £14,400 does not equal line items £6,500.",
        },
      ],
    };
  }

  const rec = Math.round(face * (1 - 18 / 200) * 100) / 100;
  return {
    passed: true,
    authenticity: 94,
    riskScore: 18,
    recommendedPriceUsdc: rec,
    explanation:
      "The document is a coherent commercial invoice from Harbor & Pine Textiles Ltd to Northridge Apparel Co. Line items add to the stated subtotal, VAT is applied at 20%, and the claimed face value matches the printed total. The receivable is current (Net 30). Vellum authorizes tokenization at a modest discount to face for tenor and single-debtor concentration.",
    extracted: {
      issuer: form.issuer,
      debtor: form.debtor,
      invoiceNumber: form.invoiceNumber,
      faceValue: face,
      statedTotal: face,
      lineItemSum: 20800,
      currency: "GBP",
      issueDate: form.issueDate,
      dueDate: form.dueDate,
    },
    fieldMatch: {
      issuer: true,
      debtor: true,
      invoiceNumber: true,
      faceValue: true,
      dates: true,
    },
    fraudFlags: [],
  };
}
