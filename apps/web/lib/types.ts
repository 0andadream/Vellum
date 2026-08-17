export type InvoiceForm = {
  issuer: string;
  debtor: string;
  invoiceNumber: string;
  faceValueUsd: string;
  issueDate: string;
  dueDate: string;
};

export type FraudFlag = {
  code: string;
  severity: "low" | "medium" | "high";
  detail: string;
};

export type ExtractedInvoice = {
  issuer?: string;
  debtor?: string;
  invoiceNumber?: string;
  faceValue?: number;
  currency?: string;
  issueDate?: string;
  dueDate?: string;
  lineItemSum?: number;
  statedTotal?: number;
};

export type VerificationReport = {
  passed: boolean;
  authenticity: number;
  riskScore: number;
  recommendedPriceUsdc: number;
  explanation: string;
  extracted: ExtractedInvoice;
  fieldMatch: {
    issuer: boolean;
    debtor: boolean;
    invoiceNumber: boolean;
    faceValue: boolean;
    dates: boolean;
  };
  fraudFlags: FraudFlag[];
};

export type StoredVerification = {
  id: string;
  createdAt: string;
  form: InvoiceForm;
  report: VerificationReport;
  docHash: `0x${string}`;
  verificationHash: `0x${string}`;
  docCid?: string;
  metaCid?: string;
  tokenURI: string;
  fileName: string;
  mimeType: string;
  previewDataUrl?: string;
};
