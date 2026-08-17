# Vellum

**AI-verified invoices, tokenized and traded on X Layer.**

BuildX AI Season hackathon MVP. One asset class: SME invoice financing / accounts receivable.

1. Connect a wallet (OKX Wallet / RainbowKit).
2. Upload an invoice (PDF or image) + claim form.
3. Grok 4.6 underwrites it (authenticity, arithmetic, fraud, risk, bid hint).
4. On **PASS**, mint an ERC-721 on X Layer. Metadata + document hash live on IPFS (Pinata) or `/api/meta/:id`.
5. List into escrow. Buyer pays **native USDC**. NFT transfers.
6. Or **deposit the NFT into `VellumPool`** → receive fungible **vINV** (vanilla ERC-20) → trade vINV/USDC on OKX DEX, or redeem USDC after mocked repayment.

Repo: https://github.com/0andadream/Vellum

---

## 3-minute demo

1. Open the app → **Connect** OKX Wallet on **X Layer Testnet**.
2. **Originate → Load FAIL fixture → Verify.** Watch Grok (or the local underwriter) reject the £14,400 / £6,500 mismatch. Mint stays locked.
3. **Originate → Load PASS fixture → Verify.** Gate = PASS. **Mint verified NFT**.
4. **Portfolio → Approve → List** at the recommended USDC price.
5. Switch to a second wallet → **Faucet 100k** (MockUSDC on testnet) → **Market → Approve USDC → Buy**.

Fixtures:

- `apps/web/public/fixtures/pass.jpg` — INV-2026-1842, $24,960, arithmetic clean.
- `apps/web/public/fixtures/fail.jpg` — INV-2026-0091, stated total does not match line items.

---

## Quick start

```bash
# Node 20+, pnpm, Foundry
cd Vellum
pnpm install

# contracts
cd packages/contracts
forge install OpenZeppelin/openzeppelin-contracts --no-commit
forge test -vv

# local chain (optional)
anvil
# new terminal
cp ../../.env.example .env
# set PRIVATE_KEY (anvil #0) and VERIFIER_ADDRESS (same account)
source .env
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

# app
cd ../../apps/web
cp ../../.env.example .env.local
# fill XAI_API_KEY, VERIFIER_PRIVATE_KEY, NEXT_PUBLIC_* addresses, chain id
pnpm dev
```

### X Layer testnet deploy

Official OKX network page (Aug 2026): **chain id 1952**, RPC `https://testrpc.xlayer.tech/terigon`.

The original brief listed chain id **195** (now deprecated on Chainlist). Confirm before broadcast.

```bash
cd packages/contracts
export PRIVATE_KEY=0x...
export VERIFIER_ADDRESS=0x...   # address of VERIFIER_PRIVATE_KEY
export USDC_ADDRESS=            # empty → deploys MockUSDC
export RPC_URL=https://testrpc.xlayer.tech/terigon
forge script script/Deploy.s.sol --rpc-url $RPC_URL --broadcast --legacy
```

Paste the three printed addresses into `apps/web/.env.local`.

Mainnet (196) USDC is Circle native: `0xB6CEceAB302E2E4948951eE7843FC24E92933061`.

Testnet Circle USDC is listed as `0xDec90b78111Ba2fc6FC6d84d8B9ec159A2d4b9B3` — **confirm it exists on the testnet you actually deploy to**. If you cannot get a balance, leave `USDC_ADDRESS` empty and use MockUSDC.

Faucet: https://web3.okx.com/xlayer/faucet

---

## Env

See `.env.example`.

| Key | Where | Notes |
|---|---|---|
| `XAI_API_KEY` | server | https://console.x.ai — without it, a local heuristic still gates the two fixtures |
| `VERIFIER_PRIVATE_KEY` | server | Must be the `InvoiceNFT.verifier` |
| `PINATA_JWT` | server | Optional. Without it, metadata is served from `/api/meta/:id` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | client | https://cloud.walletconnect.com |
| `NEXT_PUBLIC_CHAIN_ID` | client | `1952` testnet · `196` mainnet · `31337` anvil |
| `NEXT_PUBLIC_INVOICE_NFT` / `MARKETPLACE` / `USDC` | client | From deploy logs |

---

## Layout

```
apps/web                 Next.js 15 + Wagmi + RainbowKit
packages/contracts       Foundry · InvoiceNFT · Marketplace · MockUSDC
```

Out of scope (intentionally): trading agents, Aave, OKX DEX routing, ERC-20 fractions.
