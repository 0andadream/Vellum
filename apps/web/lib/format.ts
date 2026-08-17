import { formatUnits, parseUnits } from "viem";

export const USDC_DECIMALS = 6;

export function parseUsdc(value: string) {
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return 0n;
  return parseUnits(cleaned, USDC_DECIMALS);
}

export function formatUsdc(value: bigint | number | string) {
  const n = typeof value === "bigint" ? value : BigInt(value);
  const as = Number(formatUnits(n, USDC_DECIMALS));
  return as.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function shortAddr(addr?: string) {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatDate(unix: number) {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function riskLabel(score: number) {
  if (score <= 25) return "Low";
  if (score <= 55) return "Moderate";
  if (score <= 80) return "Elevated";
  return "High";
}
