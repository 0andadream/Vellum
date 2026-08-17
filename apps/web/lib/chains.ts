import { defineChain } from "viem";

/** X Layer mainnet — confirmed. */
export const xLayer = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.xlayer.tech"] },
  },
  blockExplorers: {
    default: { name: "OKX Explorer", url: "https://www.okx.com/web3/explorer/xlayer" },
  },
});

/**
 * Current official X Layer testnet (OKX docs, Aug 2026): chain id 1952.
 * The brief listed 195 — that id is marked deprecated on Chainlist.
 * Confirm against https://web3.okx.com/onchainos/dev-docs/xlayer/developer/build-on-xlayer/network-information
 */
export const xLayerTestnet = defineChain({
  id: 1952,
  name: "X Layer Testnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: {
    default: {
      http: ["https://testrpc.xlayer.tech/terigon", "https://xlayertestrpc.okx.com/terigon"],
    },
  },
  blockExplorers: {
    default: { name: "OKX Explorer", url: "https://www.okx.com/web3/explorer/xlayer-test" },
  },
  testnet: true,
});

export const anvil = defineChain({
  id: 31337,
  name: "Anvil",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

export const CIRCLE_USDC = {
  /** Circle-issued native USDC on X Layer mainnet. */
  196: "0xB6CEceAB302E2E4948951eE7843FC24E92933061" as const,
  /**
   * Circle-listed X Layer testnet USDC. Confirm it exists on chain 1952
   * before relying on it — otherwise deploy MockUSDC.
   */
  1952: "0xDec90b78111Ba2fc6FC6d84d8B9ec159A2d4b9B3" as const,
};

export function explorerTx(chainId: number, hash: string) {
  if (chainId === 196) return `https://www.okx.com/web3/explorer/xlayer/tx/${hash}`;
  if (chainId === 1952) return `https://www.okx.com/web3/explorer/xlayer-test/tx/${hash}`;
  return `#${hash}`;
}

export function explorerAddress(chainId: number, address: string) {
  if (chainId === 196) return `https://www.okx.com/web3/explorer/xlayer/address/${address}`;
  if (chainId === 1952) return `https://www.okx.com/web3/explorer/xlayer-test/address/${address}`;
  return `#${address}`;
}
