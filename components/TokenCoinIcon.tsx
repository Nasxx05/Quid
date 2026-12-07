'use client';

import React, { useId, useState } from 'react';
import { SOL_MINT, USDC_MINT } from '@/core/address';

interface TokenCoinIconProps {
  symbol: string;
  mintAddress?: string;
  logoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tile?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<TokenCoinIconProps['size']>,
  { tile: string; svg: string; img: string }
> = {
  xs: { tile: 'h-6 w-6 rounded-lg', svg: 'h-4 w-4', img: 'h-4 w-4' },
  sm: { tile: 'h-8 w-8 rounded-[10px]', svg: 'h-5 w-5', img: 'h-6 w-6' },
  md: { tile: 'h-10 w-10 rounded-xl', svg: 'h-6 w-6', img: 'h-7 w-7' },
  lg: { tile: 'h-12 w-12 rounded-2xl', svg: 'h-7 w-7', img: 'h-8 w-8' },
};

const PALETTES: ReadonlyArray<[string, string]> = [
  ['#111111', '#3f3f46'],
  ['#0f172a', '#0ea5e9'],
  ['#064e3b', '#10b981'],
  ['#312e81', '#6366f1'],
  ['#7c2d12', '#f97316'],
  ['#701a75', '#d946ef'],
];

function hashSymbol(sym: string): number {
  let h = 0;
  for (let i = 0; i < sym.length; i++) {
    h = (h * 31 + sym.charCodeAt(i)) >>> 0;
  }
  return h;
}

export const TokenCoinIcon: React.FC<TokenCoinIconProps> = ({
  symbol,
  mintAddress,
  logoUrl,
  size = 'sm',
  tile = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const upper = symbol.trim().toUpperCase();
  const dims = SIZE_CLASSES[size];

  const isSol = upper === 'SOL' || upper === 'WSOL' || mintAddress === SOL_MINT;
  const isJup = upper === 'JUP' || mintAddress === 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  const isBonk = upper === 'BONK' || mintAddress === 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const isRay = upper === 'RAY' || mintAddress === '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R';
  const isUsdc = upper === 'USDC' || upper === 'USDT' || mintAddress === USDC_MINT;

  const showImage = Boolean(logoUrl && failedUrl !== logoUrl);

  let iconEl: React.ReactNode;

  if (showImage) {
    iconEl = (
      <img
        key={logoUrl}
        src={logoUrl}
        alt={`${symbol} logo`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(logoUrl ?? null)}
        className={`${dims.img} rounded-full object-cover`}
      />
    );
  } else if (isSol) {
    const gradId = `solGrad-${uid}`;
    iconEl = (
      <svg className={`coin-svg-sol ${dims.svg}`} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="4" y1="28" x2="28" y2="4" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#9945FF" />
            <stop offset="52%" stopColor="#4396E2" />
            <stop offset="100%" stopColor="#14F195" />
          </linearGradient>
        </defs>
        <path
          className="sol-bar sol-bar-1"
          d="M7.6 21.8c.25-.25.58-.39.93-.39h16.9c.58 0 .88.71.46 1.12l-3.34 3.34c-.25.25-.58.39-.93.39H4.72c-.58 0-.88-.71-.46-1.12l3.34-3.34Z"
          fill={`url(#${gradId})`}
        />
        <path
          className="sol-bar sol-bar-2"
          d="M7.6 6.13c.25-.25.58-.39.93-.39h16.9c.58 0 .88.71.46 1.12l-3.34 3.34c-.25.25-.58.39-.93.39H4.72c-.58 0-.88-.71-.46-1.12L7.6 6.13Z"
          fill={`url(#${gradId})`}
        />
        <path
          className="sol-bar sol-bar-3"
          d="M22.55 13.92c-.25-.25-.58-.39-.93-.39H4.72c-.58 0-.88.71-.46 1.12l3.34 3.34c.25.25.58.39.93.39h16.9c.58 0 .88-.71.46-1.12l-3.34-3.34Z"
          fill={`url(#${gradId})`}
        />
      </svg>
    );
  } else if (isJup) {
    const gradId = `jupGrad-${uid}`;
    iconEl = (
      <svg className={`coin-svg-jup ${dims.svg}`} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="5" y1="6" x2="27" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C7F284" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="10.5" fill="#0F172A" />
        <g className="jup-orbit">
          <path
            d="M8.5 13.8C11.2 9.8 17.5 8.8 22.8 11.6"
            stroke={`url(#${gradId})`}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M7.8 17.6C11.8 14.3 18.8 14.2 24.1 17.4"
            stroke={`url(#${gradId})`}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M10.2 21.3C14 19.3 19.2 19.6 22.7 21.8"
            stroke="#34D399"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  } else if (isBonk) {
    const gradId = `bonkBg-${uid}`;
    iconEl = (
      <svg className={`coin-svg-bonk ${dims.svg}`} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={gradId} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="60%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#EA580C" />
          </radialGradient>
        </defs>
        <circle cx="16" cy="16" r="11.5" fill={`url(#${gradId})`} />
        <g className="bonk-face">
          <path d="M9.5 13.5L10.8 8.3L14.2 11.4Z" fill="#FFF7ED" />
          <path d="M22.5 13.5L21.2 8.3L17.8 11.4Z" fill="#FFF7ED" />
          <ellipse cx="16" cy="16.8" rx="6.6" ry="5.5" fill="#FFF7ED" />
          <circle cx="13.5" cy="15.3" r="1.15" fill="#18181B" />
          <circle cx="18.5" cy="15.3" r="1.15" fill="#18181B" />
          <ellipse cx="16" cy="17.6" rx="1.4" ry="1" fill="#18181B" />
          <path
            d="M14.3 19.3C15.1 20.1 16.9 20.1 17.7 19.3"
            stroke="#18181B"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  } else if (isRay) {
    const gradId = `rayGrad-${uid}`;
    iconEl = (
      <svg className={`coin-svg-ray ${dims.svg}`} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#C026D3" />
          </linearGradient>
        </defs>
        <path
          className="ray-hex"
          d="M16 4.5L26 10.25V21.75L16 27.5L6 21.75V10.25L16 4.5Z"
          stroke={`url(#${gradId})`}
          strokeWidth="2.2"
          fill="#0F172A"
          strokeLinejoin="round"
        />
        <path
          className="ray-inner"
          d="M12.5 19.5V12.5H17C18.5 12.5 19.5 13.4 19.5 14.8C19.5 16 18.7 16.8 17.4 17L19.8 19.5M12.5 16.9H16.8"
          stroke={`url(#${gradId})`}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  } else if (isUsdc) {
    const isUsdt = upper === 'USDT';
    iconEl = (
      <svg className={dims.svg} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="11.5" fill={isUsdt ? '#10B981' : '#2775CA'} />
        <circle cx="16" cy="16" r="9.2" stroke="white" strokeOpacity="0.35" strokeWidth="1.2" />
        <path
          d="M16 9.5V22.5M18.6 13.2C18.6 11.9 17.4 11.2 16 11.2C14.5 11.2 13.5 11.9 13.5 13C13.5 14.2 14.5 14.7 16.1 15.1C17.8 15.5 18.8 16.1 18.8 17.5C18.8 18.9 17.6 19.8 16 19.8C14.3 19.8 13.2 19 13.2 17.6"
          stroke="white"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  } else {
    const [c1, c2] = PALETTES[hashSymbol(upper || 'TOK') % PALETTES.length];
    const gradId = `tokGrad-${uid}`;
    const letters = (upper.replace(/[^A-Z0-9]/g, '') || '?').slice(0, 2);
    iconEl = (
      <svg className={dims.svg} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="11.5" fill={`url(#${gradId})`} />
        <circle cx="16" cy="16" r="11" stroke="white" strokeOpacity="0.18" strokeWidth="1" />
        <text
          x="16"
          y="16.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          fontSize={letters.length > 1 ? '9.5' : '11'}
          fontWeight="700"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {letters}
        </text>
      </svg>
    );
  }

  if (!tile) {
    return <span className={`inline-flex shrink-0 items-center justify-center ${className}`}>{iconEl}</span>;
  }

  return (
    <span
      className={`coin-tile inline-flex shrink-0 items-center justify-center border border-black/8 bg-white shadow-[0_2px_6px_rgba(17,17,17,0.04)] ${dims.tile} ${className}`}
    >
      {iconEl}
    </span>
  );
};
