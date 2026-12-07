'use client';

import React from 'react';
import type { SellSize } from '@/core/types';

const SIZES: SellSize[] = [25, 50, 75, 100];

interface SellSizeControlProps {
  value: SellSize;
  onChange: (size: SellSize) => void;
  sizeGaps?: Partial<Record<SellSize, string>>;
}

export const SellSizeControl: React.FC<SellSizeControlProps> = ({
  value,
  onChange,
  sizeGaps,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(SIZES[(idx + 1) % SIZES.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(SIZES[(idx - 1 + SIZES.length) % SIZES.length]);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label="Simulated sell size percentage"
      className="grid w-full grid-cols-2 gap-1 rounded-xl border border-black/8 bg-[#f5f5f4] p-1 sm:inline-grid sm:w-auto sm:grid-cols-4"
    >
      {SIZES.map((size, idx) => {
        const active = value === size;
        return (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(size)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`min-w-0 rounded-[9px] px-3 py-2 text-center transition-all sm:px-4 ${
              active
                ? 'bg-[#111111] text-white shadow-[0_2px_8px_rgba(17,17,17,0.14)]'
                : 'text-[#52525b] hover:bg-white/80 hover:text-[#111111]'
            }`}
          >
            <span className="block font-mono-tabular text-[13px] font-bold">{size}%</span>
            {sizeGaps?.[size] && (
              <span
                className={`mt-0.5 block break-words [overflow-wrap:anywhere] font-mono-tabular text-[10.5px] ${
                  active ? 'text-white/85' : 'text-[#71717a]'
                }`}
              >
                {sizeGaps[size]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
