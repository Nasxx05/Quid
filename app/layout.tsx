import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';

export const metadata: Metadata = {
  title: 'Quid — Read-Only Solana Portfolio Liquidity Analysis',
  description:
    'Read-only Solana portfolio liquidity analysis comparing spot reference value to simulated DEX exit proceeds.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#fafaf9] text-[#111111] antialiased selection:bg-[#111111] selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}
