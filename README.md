# Quid — Read-Only Solana Portfolio Liquidity Analyzer

Quid analyzes a public Solana wallet address (no wallet connection, private keys, or transaction execution) and compares **spot reference value** against **simulated USDC DEX exit proceeds** across **25%, 50%, 75%, and 100%** sell sizes.

## How It Works

1. **Balances** (`HeliusBalanceSource`): Fetches native SOL, wrapped wSOL, SPL, and Token-2022 balances, merges SOL + wSOL, and excludes NFTs and LP receipts.
2. **Prices** (`CoinGeckoPriceSource` + `JupiterPriceSource`): Looks up spot USD prices and marks holdings under `$1` (excluding USDC) as grouped dust.
3. **Quotes** (`JupiterQuoteSource`): Streams 100% sell-size quotes largest-first, then quotes 25%, 50%, and 75% independently, and probes unpriced holdings for zero-liquidity (`No route`) status.

When `HELIUS_API_KEY`, `COINGECKO_PRO_API_KEY`, and `JUPITER_API_KEY` are not configured, `/api/health` reports `defaultMode: "fixture"` and the app uses deterministic sample data in `providers/fixtures/`.

## Project Structure

- `app/` — Next.js App Router pages, global styles, and `/api/health`, `/api/analyze`, `/api/analyze/retry` routes.
- `components/` — React UI screens (`LandingScreen`, `ProgressScreen`, `ReportScreen`, `HoldingsScreen`, `ScenariosScreen`, `TokenDetailPanel`).
- `core/` — Pure valuation math (`decimal.js` & `bigint`), Solana Base58 validation, dust grouping, liquidity classification, freshness checks, and formatting.
- `providers/` — Analysis pipeline, shared rate-limited/cached queue, live API clients (`providers/live/`), and offline fixtures (`providers/fixtures/`).
- `tests/e2e/` — Playwright end-to-end browser tests.

## Getting Started

1. Copy `.env.example` to `.env.local` and optionally fill in server API keys (`HELIUS_API_KEY`, `COINGECKO_PRO_API_KEY`, `JUPITER_API_KEY`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```

## Available Commands

- `npm run dev` — Start local Next.js dev server
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm test` — Run Vitest unit and API route tests
- `npm run build` — Build production bundle
- `npm start` — Serve production build
- `npm run test:e2e` — Run Playwright end-to-end tests (requires `npm run build` first)
