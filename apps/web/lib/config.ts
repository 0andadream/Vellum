import { anvil, xLayer, xLayerTestnet } from "./chains";
import type { Address } from "viem";

export const APP_NAME = "Vellum";

export function configuredChainId() {
  const raw = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "1952");
  return raw || 1952;
}

export function configuredChain() {
  const id = configuredChainId();
  if (id === 196) return xLayer;
  if (id === 31337) return anvil;
  return xLayerTestnet;
}

export function addresses() {
  return {
    invoiceNft: (process.env.NEXT_PUBLIC_INVOICE_NFT || "") as Address,
    marketplace: (process.env.NEXT_PUBLIC_MARKETPLACE || "") as Address,
    usdc: (process.env.NEXT_PUBLIC_USDC || "") as Address,
    pool: (process.env.NEXT_PUBLIC_VELLUM_POOL || "") as Address,
  };
}

export function hasContracts() {
  const a = addresses();
  return Boolean(a.invoiceNft && a.marketplace && a.usdc);
}

export function hasPool() {
  return Boolean(addresses().pool);
}

export const MINT_TYPES = {
  MintAuthorization: [
    { name: "to", type: "address" },
    { name: "tokenURI", type: "string" },
    { name: "docHash", type: "bytes32" },
    { name: "verificationHash", type: "bytes32" },
    { name: "riskScore", type: "uint256" },
    { name: "faceValue", type: "uint256" },
    { name: "dueDate", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

export const EIP712_DOMAIN_NAME = "VellumInvoiceNFT";
export const EIP712_DOMAIN_VERSION = "1";
