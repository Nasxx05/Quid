'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCoverageNote } from '@/core/format';
import { applyFreshnessToHolding } from '@/core/freshness';
import { computeTotals } from '@/core/valuation';
import type {
  DatasetPresetId,
  SellSize,
  TokenHolding,
  WalletAnalysis,
} from '@/core/types';
import { readAnalysisEventStream } from './analysisStream';
import { HoldingsScreen } from './HoldingsScreen';
import { LandingScreen } from './LandingScreen';
import { ProgressScreen, type ProgressState } from './ProgressScreen';
import { ReportScreen } from './ReportScreen';
import { ScenariosScreen } from './ScenariosScreen';
import { TokenDetailPanel } from './TokenDetailPanel';

export type ScreenId = 'landing' | 'progress' | 'report' | 'holdings' | 'scenarios';

const FRESHNESS_POLL_INTERVAL_MS = 5000;

const NAV_ITEMS: Array<{ id: ScreenId; label: string }> = [
  { id: 'landing', label: 'Search' },
  { id: 'report', label: 'Report' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'scenarios', label: 'Scenarios' },
];

/**
 * Root client application shell managing wallet analysis state, SSE streaming, and screen navigation.
 */
export function QuidApp() {
  const [screen, setScreen] = useState<ScreenId>('landing');
  const [analysis, setAnalysis] = useState<WalletAnalysis | null>(null);
  const [sellSize, setSellSize] = useState<SellSize>(100);
  const [inspectedTokenId, setInspectedTokenId] = useState<string | null>(null);
  const [landingDraftAddress, setLandingDraftAddress] = useState('');
  const [serverModeInfo, setServerModeInfo] = useState<{
    defaultMode: 'live' | 'fixture';
    missingEnvVars: string[];
  } | null>(null);
  const [retryingTokenId, setRetryingTokenId] = useState<string | null>(null);
  const [pendingChecks, setPendingChecks] = useState(0);
  const [progress, setProgress] = useState<ProgressState>({
    address: '',
    stage: 'balances',
    totalHoldings: 0,
    dustCount: 0,
    resolved100Count: 0,
    quotableCount: 0,
    streamedHoldings: [],
  });

  const abortRef = useRef<AbortController | null>(null);
  const lastAnalyzeArgsRef = useRef<{ address: string; presetId?: DatasetPresetId } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            defaultMode?: 'live' | 'fixture';
            missingEnvVars?: string[];
          } | null
        ) => {
          if (!active || !data?.defaultMode) return;
          setServerModeInfo({
            defaultMode: data.defaultMode,
            missingEnvVars: Array.isArray(data.missingEnvVars) ? data.missingEnvVars : [],
          });
        }
      )
      .catch(() => {});

    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (
      !analysis ||
      analysis.wholeFailed ||
      analysis.isEmpty ||
      analysis.isStale ||
      analysis.holdings.length === 0
    ) {
      return;
    }
    const hasFreshQuoted = analysis.holdings.some(
      (h) => h.quoteStatus === 'Quoted' && !h.noSwapNeeded
    );
    if (!hasFreshQuoted) return;

    const timer = setInterval(() => {
      const now = Date.now();
      setAnalysis((prev) => {
        if (!prev || prev.isStale) return prev;
        const nextHoldings = prev.holdings.map((h) => applyFreshnessToHolding(h, now));
        const becameStale = nextHoldings.some((h) => h.quoteStatus === 'Stale');
        if (!becameStale) return prev;
        return {
          ...prev,
          isStale: true,
          holdings: nextHoldings,
        };
      });
    }, FRESHNESS_POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [analysis]);

  const inspectedToken: TokenHolding | null =
    analysis?.holdings.find((h) => h.id === inspectedTokenId) ?? null;

  const startStreamingAnalysis = useCallback(
    async (address: string, presetId?: DatasetPresetId) => {
      const trimmedAddress = address.trim();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      lastAnalyzeArgsRef.current = { address: trimmedAddress, presetId };
      setLandingDraftAddress(trimmedAddress);
      setInspectedTokenId(null);
      setRetryingTokenId(null);
      setPendingChecks(0);
      setAnalysis(null);
      setProgress({
        address: trimmedAddress,
        stage: 'balances',
        totalHoldings: 0,
        dustCount: 0,
        resolved100Count: 0,
        quotableCount: 0,
        streamedHoldings: [],
      });
      setScreen('progress');

      try {
        // Only send explicit fixture mode when a preset is chosen; otherwise let the server
        // authoritatively resolve live vs fixture mode from its current environment config.
        const requestBody = presetId
          ? { address: trimmedAddress, mode: 'fixture' as const, presetId }
          : { address: trimmedAddress };

        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        if (abortRef.current !== controller || controller.signal.aborted) return;

        if (!response.ok || !response.body) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          setProgress((prev) => ({
            ...prev,
            stage: 'error',
            errorMessage: payload?.error ?? `Request failed (${response.status}).`,
          }));
          return;
        }

        let transitionedToReport = false;

        await readAnalysisEventStream(
          response.body,
          (event) => {
            if (abortRef.current !== controller || controller.signal.aborted) return;

            if (event.type === 'stage') {
              setProgress((prev) => ({ ...prev, stage: event.stage }));
            } else if (event.type === 'balances_loaded') {
              setProgress((prev) => ({
                ...prev,
                totalHoldings: event.totalHoldings,
                dustCount: event.dustCount,
              }));
            } else if (event.type === 'holding_updated') {
              setProgress((prev) => {
                const exists = prev.streamedHoldings.some((h) => h.id === event.holding.id);
                const nextList = exists
                  ? prev.streamedHoldings.map((h) =>
                      h.id === event.holding.id ? event.holding : h
                    )
                  : [...prev.streamedHoldings, event.holding];
                return {
                  ...prev,
                  resolved100Count: event.resolved100Count,
                  quotableCount: event.quotableCount,
                  streamedHoldings: nextList,
                };
              });
            } else if (event.type === 'report_ready') {
              if (event.analysis.address !== trimmedAddress) return;
              if (event.analysis.mode === 'live') {
                transitionedToReport = true;
                setAnalysis(event.analysis);
                setPendingChecks(event.pendingChecks);
                setScreen((prev) => (prev === 'progress' ? 'report' : prev));
              }
            } else if (event.type === 'analysis_updated') {
              if (event.analysis.address !== trimmedAddress) return;
              if (event.analysis.mode === 'live') {
                setAnalysis(event.analysis);
                setPendingChecks(event.pendingChecks);
              }
            } else if (event.type === 'complete' || event.type === 'error') {
              if (event.analysis.address !== trimmedAddress) return;
              transitionedToReport = true;
              setPendingChecks(0);
              setAnalysis(event.analysis);
              setScreen((prev) =>
                event.type === 'error' || prev === 'progress' ? 'report' : prev
              );
            }
          },
          controller.signal
        );

        if (abortRef.current !== controller || controller.signal.aborted) return;

        if (!transitionedToReport) {
          setProgress((prev) => ({
            ...prev,
            stage: 'error',
            errorMessage: 'Analysis stream ended before completing. Please retry.',
          }));
        }
      } catch (err) {
        if (
          abortRef.current !== controller ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setProgress((prev) => ({
          ...prev,
          stage: 'error',
          errorMessage: 'Network error while streaming liquidity analysis.',
        }));
      }
    },
    []
  );

  const handleRefresh = useCallback(() => {
    if (!analysis) return;
    const targetPreset =
      analysis.mode === 'fixture'
        ? analysis.presetId === 'stale-data'
          ? 'illustrative'
          : analysis.presetId
        : undefined;
    void startStreamingAnalysis(analysis.address, targetPreset);
  }, [analysis, startStreamingAnalysis]);

  const handleRetryFailedToken = useCallback(
    async (holding: TokenHolding) => {
      if (!analysis) return;
      const targetAddress = analysis.address;
      setRetryingTokenId(holding.id);
      try {
        const res = await fetch('/api/analyze/retry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            address: targetAddress,
            mintAddress: holding.mintAddress,
            rawAmount: holding.rawAmount,
            decimals: holding.decimals,
            symbol: holding.symbol,
            name: holding.name,
            unitPriceUsd: holding.unitPriceUsd,
            mode: analysis.mode,
            presetId: holding.quoteStatus === 'Failed' ? analysis.presetId : undefined,
          }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
          setAnalysis((prev) => {
            if (!prev || prev.address !== targetAddress) return prev;
            return {
              ...prev,
              holdings: prev.holdings.map((h) =>
                h.id === holding.id
                  ? { ...h, statusNote: errPayload?.error ?? `Retry failed (${res.status}).` }
                  : h
              ),
            };
          });
          return;
        }

        const data = (await res.json()) as { holding?: TokenHolding };
        if (!data.holding) return;

        setAnalysis((prev) => {
          if (!prev || prev.address !== targetAddress) return prev;
          const updatedHoldings = prev.holdings.map((h) =>
            h.id === holding.id
              ? { ...data.holding!, id: h.id, logoUrl: data.holding!.logoUrl ?? h.logoUrl }
              : h
          );
          const totals = computeTotals(updatedHoldings, 100, prev.dust);
          return {
            ...prev,
            holdings: updatedHoldings,
            coverageNote: formatCoverageNote(totals, prev.dust.count),
          };
        });
      } catch {
        setAnalysis((prev) => {
          if (!prev || prev.address !== targetAddress) return prev;
          return {
            ...prev,
            holdings: prev.holdings.map((h) =>
              h.id === holding.id
                ? { ...h, statusNote: 'Network error while retrying quote. Please try again.' }
                : h
            ),
          };
        });
      } finally {
        setRetryingTokenId(null);
      }
    },
    [analysis]
  );

  const handleRetryAllFailedTokens = useCallback(async () => {
    if (!analysis) return;
    const failed = analysis.holdings.filter((h) => h.quoteStatus === 'Failed');
    for (const holding of failed) {
      await handleRetryFailedToken(holding);
    }
  }, [analysis, handleRetryFailedToken]);

  const handleRetryWholeAnalysis = useCallback(() => {
    if (!analysis) return;
    const nextPreset =
      analysis.presetId === 'whole-failed' ? 'illustrative' : analysis.presetId;
    void startStreamingAnalysis(analysis.address, nextPreset);
  }, [analysis, startStreamingAnalysis]);

  return (
    <div className="flex min-h-screen flex-col bg-[#fafaf9] text-[#111111]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-[#111111] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Sticky Minimalist Header matching Quid landing aesthetic */}
      <header className="sticky top-0 z-30 border-b border-black/8 bg-white/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => {
              if (screen !== 'progress') setLandingDraftAddress('');
              setScreen('landing');
            }}
            className="text-left text-[19px] font-bold tracking-[-0.025em] text-[#111111]"
          >
            Quid
          </button>

          <nav
            aria-label="Primary navigation"
            className="inline-flex items-center gap-1 overflow-x-auto rounded-full border border-black/8 bg-[#f5f5f4] p-1"
          >
            {NAV_ITEMS.map((item) => {
              const disabled = item.id !== 'landing' && !analysis;
              const active =
                screen === item.id || (screen === 'progress' && item.id === 'landing');
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (disabled) return;
                    if (item.id === 'landing' && screen !== 'progress') {
                      setLandingDraftAddress('');
                    }
                    setScreen(item.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-white text-[#111111] shadow-[0_2px_6px_rgba(17,17,17,0.06)]'
                      : disabled
                        ? 'cursor-not-allowed text-[#a1a1aa]'
                        : 'text-[#52525b] hover:text-[#111111]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" tabIndex={-1} className="flex-1">
        {screen === 'landing' && (
          <LandingScreen
            initialAddress={landingDraftAddress}
            serverModeInfo={serverModeInfo}
            onAnalyze={(addr) => void startStreamingAnalysis(addr)}
          />
        )}

        {screen === 'progress' && (
          <ProgressScreen
            progress={progress}
            onCancel={() => {
              abortRef.current?.abort();
              setScreen('landing');
            }}
            onRetry={() => {
              if (!lastAnalyzeArgsRef.current) return;
              void startStreamingAnalysis(
                lastAnalyzeArgsRef.current.address,
                lastAnalyzeArgsRef.current.presetId
              );
            }}
          />
        )}

        {screen === 'report' && analysis && (
          <ReportScreen
            key={`${analysis.id}:${analysis.address}`}
            analysis={analysis}
            sellSize={sellSize}
            onChangeSellSize={setSellSize}
            onRefresh={handleRefresh}
            onRetryFailedToken={(h) => void handleRetryFailedToken(h)}
            onRetryAllFailedTokens={() => void handleRetryAllFailedTokens()}
            onRetryWholeAnalysis={handleRetryWholeAnalysis}
            onInspectToken={(h) => setInspectedTokenId(h.id)}
            onBackToSearch={() => {
              setLandingDraftAddress('');
              setScreen('landing');
            }}
            onNavigateHoldings={() => setScreen('holdings')}
            onNavigateScenarios={() => setScreen('scenarios')}
            retryingTokenId={retryingTokenId}
            pendingChecks={pendingChecks}
          />
        )}

        {screen === 'holdings' && analysis && (
          <HoldingsScreen
            key={`${analysis.id}:${analysis.address}`}
            holdings={analysis.holdings}
            dust={analysis.dust}
            sellSize={sellSize}
            onInspectToken={(h) => setInspectedTokenId(h.id)}
            onRetryToken={(h) => void handleRetryFailedToken(h)}
            retryingTokenId={retryingTokenId}
          />
        )}

        {screen === 'scenarios' && analysis && (
          <ScenariosScreen
            key={`${analysis.id}:${analysis.address}`}
            analysis={analysis}
            activeSellSize={sellSize}
            onSelectSellSize={setSellSize}
            onInspectToken={(h) => setInspectedTokenId(h.id)}
            onOpenReportAtSize={(sz) => {
              setSellSize(sz);
              setScreen('report');
            }}
          />
        )}
      </main>

      <footer className="mt-12 border-t border-black/8 bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[#71717a] sm:px-6">
          <span>
            <strong className="font-semibold text-[#111111]">Quid</strong> · Quotes are estimates,
            not guaranteed proceeds; network fees excluded.
          </span>
          <span className="font-mono-tabular">
            Read-only · No wallet connection
          </span>
        </div>
      </footer>

      <TokenDetailPanel
        holding={inspectedToken}
        activeSellSize={sellSize}
        onClose={() => setInspectedTokenId(null)}
        onRetryToken={(h) => void handleRetryFailedToken(h)}
        retryingTokenId={retryingTokenId}
      />
    </div>
  );
}
