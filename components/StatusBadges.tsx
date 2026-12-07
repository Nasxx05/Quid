'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Ban,
  HelpCircle,
  Layers,
  BarChart2,
  AlertCircle,
  AlertOctagon,
  GitFork,
  Info,
  RefreshCw,
} from 'lucide-react';
import { GLOSSARY } from '@/core/format';
import type { LiquidityTier, QuoteStatus } from '@/core/types';

export const QuoteStatusBadge: React.FC<{ status: QuoteStatus; compact?: boolean }> = ({
  status,
  compact = false,
}) => {
  const styles: Record<
    QuoteStatus,
    { bg: string; border: string; text: string; label: string; Icon: React.ElementType }
  > = {
    Quoted: {
      bg: 'bg-[#ecfdf5]',
      border: 'border-[#a7f3d0]',
      text: 'text-[#047857]',
      label: 'Quoted',
      Icon: CheckCircle2,
    },
    Unquoted: {
      bg: 'bg-[#f4f4f5]',
      border: 'border-black/10',
      text: 'text-[#52525b]',
      label: 'Unpriced',
      Icon: HelpCircle,
    },
    'No route': {
      bg: 'bg-[#fff1f2]',
      border: 'border-[#fecdd3]',
      text: 'text-[#be123c]',
      label: 'No route',
      Icon: Ban,
    },
    Failed: {
      bg: 'bg-[#fff1f2]',
      border: 'border-[#fecdd3]',
      text: 'text-[#be123c]',
      label: 'Failed',
      Icon: AlertTriangle,
    },
    Stale: {
      bg: 'bg-[#fffbeb]',
      border: 'border-[#fde68a]',
      text: 'text-[#b45309]',
      label: 'Stale',
      Icon: Clock,
    },
  };

  const { bg, border, text, label, Icon } = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${bg} ${border} ${text} ${
        compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-0.5 text-xs'
      }`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export const LiquidityBadge: React.FC<{
  tier: LiquidityTier | null;
  fragmented?: boolean;
  compact?: boolean;
}> = ({ tier, fragmented = false, compact = false }) => {
  if (!tier) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-[#f4f4f5] px-2.5 py-0.5 text-[11px] font-semibold text-[#52525b]">
        <HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Unknown</span>
      </span>
    );
  }

  const styles: Record<
    LiquidityTier,
    { bg: string; border: string; text: string; Icon: React.ElementType }
  > = {
    Deep: {
      bg: 'bg-[#ecfdf5]',
      border: 'border-[#a7f3d0]',
      text: 'text-[#047857]',
      Icon: Layers,
    },
    Moderate: {
      bg: 'bg-[#f4f4f5]',
      border: 'border-black/10',
      text: 'text-[#111111]',
      Icon: BarChart2,
    },
    Thin: {
      bg: 'bg-[#fffbeb]',
      border: 'border-[#fde68a]',
      text: 'text-[#b45309]',
      Icon: AlertCircle,
    },
    Severe: {
      bg: 'bg-[#fff1f2]',
      border: 'border-[#fecdd3]',
      text: 'text-[#be123c]',
      Icon: AlertOctagon,
    },
  };

  const { bg, border, text, Icon } = styles[tier];

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${bg} ${border} ${text} ${
          compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-0.5 text-xs'
        }`}
      >
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>{tier}</span>
      </span>
      {fragmented && (
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-[#fde68a] bg-[#fffbeb] font-semibold whitespace-nowrap text-[#b45309] ${
            compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-0.5 text-xs'
          }`}
          title={GLOSSARY.fragmented.explanation}
        >
          <GitFork className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Fragmented</span>
        </span>
      )}
    </span>
  );
};

export const TermTooltip: React.FC<{
  termKey: keyof typeof GLOSSARY;
  label?: string;
}> = ({ termKey, label }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const entry = GLOSSARY[termKey];

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!entry) return null;

  return (
    <span ref={containerRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-expanded={open}
        aria-label={`Explain ${entry.term}`}
        className="inline-flex items-center gap-1 rounded text-left text-[#52525b] underline decoration-black/20 decoration-dotted underline-offset-4 hover:text-[#111111] focus-visible:outline-2"
      >
        {label && <span>{label}</span>}
        <Info className="h-3.5 w-3.5 shrink-0 text-[#71717a]" aria-hidden="true" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-xl border border-black/10 bg-white p-3 text-left text-xs leading-relaxed text-[#111111] shadow-[0_8px_28px_rgba(17,17,17,0.08)]"
        >
          <span className="block font-semibold text-[#111111]">{entry.term}</span>
          <span className="mt-0.5 block font-normal text-[#52525b]">{entry.explanation}</span>
        </span>
      )}
    </span>
  );
};

export const StaleBanner: React.FC<{
  ageLabel: string;
  onRefresh: () => void;
}> = ({ ageLabel, onRefresh }) => (
  <div
    role="status"
    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-xs text-[#111111]"
  >
    <div className="flex items-center gap-2">
      <Clock className="h-3.5 w-3.5 shrink-0 text-[#b45309]" aria-hidden="true" />
      <span>
        <strong className="text-[#b45309]">Quotes stale ({ageLabel})</strong> — market depth moves
        continuously.
      </span>
    </div>
    <button
      type="button"
      onClick={onRefresh}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#b45309]/40 bg-white px-3.5 py-1 text-xs font-semibold text-[#b45309] hover:border-[#b45309]"
    >
      <RefreshCw className="h-3 w-3" aria-hidden="true" />
      <span>Refresh</span>
    </button>
  </div>
);

export const PartialFailureBanner: React.FC<{
  failedSymbols: string[];
  onRetryAll: () => void;
  retrying?: boolean;
}> = ({ failedSymbols, onRetryAll, retrying = false }) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-xs text-[#111111]"
  >
    <div className="flex items-center gap-2">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#be123c]" aria-hidden="true" />
      <span>
        <strong className="text-[#be123c]">
          {failedSymbols.length} quote failed ({failedSymbols.join(', ')})
        </strong>{' '}
        — excluded from gap totals.
      </span>
    </div>
    <button
      type="button"
      onClick={onRetryAll}
      disabled={retrying}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#fecdd3] bg-white px-3.5 py-1 text-xs font-semibold text-[#be123c] hover:border-[#be123c] disabled:opacity-50"
    >
      <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{retrying ? 'Retrying…' : `Retry ${failedSymbols.join(', ')}`}</span>
    </button>
  </div>
);
