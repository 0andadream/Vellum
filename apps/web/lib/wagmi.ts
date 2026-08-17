"use client";

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { okxWallet, metaMaskWallet, walletConnectWallet, injectedWallet } from "@rainbow-me/rainbowkit/wallets";
import { xLayer, xLayerTestnet, anvil } from "./chains";

export const wagmiConfig = getDefaultConfig({
  appName: "Vellum",
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "vellum-hackathon-demo",
  chains: [xLayerTestnet, xLayer, anvil],
  wallets: [
    {
      groupName: "Recommended",
      wallets: [okxWallet, metaMaskWallet, injectedWallet, walletConnectWallet],
    },
  ],
  ssr: true,
});
