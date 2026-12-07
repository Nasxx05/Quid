'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, AlertCircle, Search, X } from 'lucide-react';
import { validateSolanaAddress } from '@/core/address';
import { SAMPLE_WALLET_ADDRESS } from '@/providers/fixtures/data';
import { TokenCoinIcon } from './TokenCoinIcon';

interface LandingScreenProps {
  initialAddress: string;
  onAnalyze: (address: string) => void;
  serverModeInfo?: {
    defaultMode: 'live' | 'fixture';
    missingEnvVars: string[];
  } | null;
}

const ECOSYSTEM_COINS = [
  { symbol: 'SOL', label: 'SOL' },
  { symbol: 'JUP', label: 'JUP' },
  { symbol: 'BONK', label: 'BONK' },
  { symbol: 'RAY', label: 'RAY' },
] as const;

export const LandingScreen: React.FC<LandingScreenProps> = ({
  initialAddress,
  onAnalyze,
  serverModeInfo,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevInitialRef = useRef(initialAddress);
  const [address, setAddress] = useState(initialAddress || '');
  const [error, setError] = useState<string | null>(() =>
    initialAddress ? validateSolanaAddress(initialAddress) : null
  );

  // Preserve any text typed into the SSR input before client hydration completed.
  useEffect(() => {
    const domVal = inputRef.current?.value;
    if (!initialAddress && domVal) {
      setAddress(domVal);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (prevInitialRef.current === initialAddress) return;
    prevInitialRef.current = initialAddress;
    setAddress(initialAddress || '');
    setError(initialAddress ? validateSolanaAddress(initialAddress) : null);
  }, [initialAddress]);

  const handleAnalyze = () => {
    const raw = address || inputRef.current?.value || '';
    const trimmed = raw.trim();
    const validationError = validateSolanaAddress(trimmed);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    onAnalyze(trimmed);
  };

  const handleClear = () => {
    setAddress('');
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.focus();
    }
  };

  return (
    <div className="mx-auto max-w-[1220px] px-4 py-10 sm:px-7 sm:py-14">
      {/* Top Eyebrow + Floating SVG Solana Coin Dock */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2.5 text-xs tracking-[0.04em]">
          <span className="font-bold text-[#111111]">QUID</span>
          <span className="text-[#d4d4d8]" aria-hidden="true">
            |
          </span>
          <span className="text-[#71717a]">Solana exit liquidity analyzer</span>
        </div>

        <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
          {ECOSYSTEM_COINS.map((coin) => (
            <span
              key={coin.symbol}
              className="dock-coin-pill inline-flex items-center gap-1.5 rounded-full border border-black/8 bg-white py-1 pr-2.5 pl-1.5 text-xs font-semibold text-[#111111] shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
            >
              <TokenCoinIcon symbol={coin.symbol} size="xs" tile={false} />
              <span>{coin.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Asymmetric Editorial Hero Split */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        <div>
          <h1 className="text-[clamp(2rem,4.4vw,3.35rem)] leading-[1.06] font-semibold tracking-[-0.035em] text-[#111111]">
            What is a Solana wallet actually worth if sold?
          </h1>
        </div>

        <div>
          <p className="text-base leading-[1.55] tracking-[-0.012em] sm:text-[17px]">
            <strong className="font-medium text-[#111111]">Paper prices ignore pool depth.</strong>{' '}
            <span className="text-[#71717a]">
              Paste any public Solana address to compare spot reference value against real Jupiter
              DEX exit quotes across 25%–100% sell sizes and flag zero-liquidity tokens.
            </span>
          </p>

          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-black/8 pt-5">
            <div>
              <span className="font-mono-tabular block text-sm font-bold text-[#111111]">
                25%–100%
              </span>
              <span className="mt-0.5 block text-xs text-[#71717a]">Independent clips</span>
            </div>
            <div>
              <span className="font-mono-tabular block text-sm font-bold text-[#111111]">
                4 tiers
              </span>
              <span className="mt-0.5 block text-xs text-[#71717a]">Deep to Severe depth</span>
            </div>
            <div>
              <span className="font-mono-tabular block text-sm font-bold text-[#111111]">
                3-stage SSE
              </span>
              <span className="mt-0.5 block text-xs text-[#71717a]">Streamed quotes</span>
            </div>
          </div>
        </div>
      </div>

      {/* Framed Workbench Card */}
      <section className="mt-10 overflow-hidden rounded-[22px] border border-black/9 bg-white shadow-[0_28px_72px_rgba(17,17,17,0.09),0_4px_16px_rgba(17,17,17,0.04)]">
        <div className="flex items-center justify-between gap-4 border-b border-black/8 bg-[#fafaf9] px-5 py-3.5">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </div>
          <span className="font-mono-tabular rounded-full border border-black/8 bg-[#f5f5f4] px-3 py-1 text-[11px] font-medium text-[#52525b]">
            Solana Mainnet
          </span>
        </div>

        <div className="space-y-6 p-5 sm:p-8">
          <div className="space-y-3">
            <label
              htmlFor="wallet-address-input"
              className="block text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]"
            >
              Solana wallet address
            </label>

            <div
              className={`flex flex-col gap-2.5 rounded-2xl border bg-white p-2 transition-all sm:flex-row sm:items-center sm:rounded-full sm:py-1.5 sm:pr-1.5 sm:pl-4 ${
                error
                  ? 'border-[#fecdd3] bg-[#fff1f2]/50'
                  : 'border-black/12 focus-within:border-[#111111] focus-within:ring-4 focus-within:ring-black/5'
              }`}
            >
              <div className="relative flex flex-1 items-center gap-2.5 px-2 sm:px-0">
                <Search className="h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                <input
                  ref={inputRef}
                  id="wallet-address-input"
                  type="text"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAnalyze();
                    }
                  }}
                  placeholder={SAMPLE_WALLET_ADDRESS}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'wallet-address-error' : 'wallet-readonly-note'}
                  className="font-mono-tabular min-w-0 flex-1 border-0 bg-transparent py-2 text-sm text-[#111111] placeholder:text-[#a1a1aa] focus:outline-none"
                />
                {address.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear wallet address"
                    title="Clear"
                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#71717a] transition-colors hover:bg-[#f5f5f4] hover:text-[#111111]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleAnalyze}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111111] px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#27272a] active:scale-[0.98]"
              >
                <span>Analyze</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div
                id="wallet-address-error"
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-2.5 text-xs font-medium text-[#be123c]"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAddress(SAMPLE_WALLET_ADDRESS);
                    setError(null);
                  }}
                  className="rounded-full border border-[#fecdd3] bg-white px-3 py-1 text-xs font-semibold text-[#be123c] hover:border-[#be123c]"
                >
                  Use sample address
                </button>
              </div>
            )}

            <p id="wallet-readonly-note" className="px-1 text-xs text-[#71717a]">
              No wallet connection, private keys, or trade execution. Public address scan only.
            </p>

            {serverModeInfo?.defaultMode === 'fixture' && (
              <div
                role="status"
                className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-xs leading-relaxed text-[#92400e]"
              >
                <strong className="font-semibold">Simulation mode active:</strong> Live Solana API
                keys are not configured on this server
                {serverModeInfo.missingEnvVars.length > 0
                  ? ` (missing: ${serverModeInfo.missingEnvVars.join(', ')})`
                  : ''}
                . Wallet searches will display sample fixture tokens instead of real on-chain
                balances until those environment variables are set on the server.
              </div>
            )}
          </div>

          {/* Warm Stone Editorial Highlights */}
          <div className="grid grid-cols-1 gap-3 border-t border-black/8 pt-6 md:grid-cols-3">
            <div className="group rounded-2xl bg-[#f5f5f4] p-4 transition-colors hover:bg-[#efeeec]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111111]">Spot vs Exit Gap</span>
                <TokenCoinIcon symbol="SOL" size="xs" />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#52525b]">
                Compares reference token prices against simulated USDC proceeds routed through live
                Solana liquidity.
              </p>
            </div>

            <div className="group rounded-2xl bg-[#f5f5f4] p-4 transition-colors hover:bg-[#efeeec]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111111]">Multi-Clip Slippage</span>
                <TokenCoinIcon symbol="JUP" size="xs" />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#52525b]">
                Each holding is quoted independently at 25%, 50%, 75%, and 100% sell sizes to
                reveal depth cliffs.
              </p>
            </div>

            <div className="group rounded-2xl bg-[#f5f5f4] p-4 transition-colors hover:bg-[#efeeec]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111111]">Zero-Liquidity Flags</span>
                <TokenCoinIcon symbol="RAY" size="xs" />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#52525b]">
                Separates unpriced tokens, dust, and pools returning no executable DEX route from
                exit totals.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
