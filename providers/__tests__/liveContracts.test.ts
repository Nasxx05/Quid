import { describe, expect, it, vi } from 'vitest';
import { SOL_MINT, USDC_MINT } from '@/core/address';
import { FIXTURE_MINTS, SAMPLE_WALLET_ADDRESS } from '../fixtures/data';
import { CoinGeckoPriceSource } from '../live/coingeckoPrices';
import { HeliusBalanceSource } from '../live/heliusBalances';
import { CompositePriceSource, JupiterPriceSource } from '../live/jupiterPrices';
import { JupiterQuoteSource } from '../live/jupiterQuotes';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('providers/live contract tests', () => {
  it('HeliusBalanceSource paginates getAssetsByOwner, reads SPL + Token-2022 + native SOL, and excludes NFTs/LP', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as {
        method: string;
        params: { page: number; options: Record<string, boolean> };
      };
      expect(payload.method).toBe('getAssetsByOwner');
      expect(payload.params.options.showFungible).toBe(true);

      if (payload.params.page === 1) {
        return jsonResponse({
          jsonrpc: '2.0',
          result: {
            page: 1,
            limit: 2,
            nativeBalance: { lamports: 12_000_000_000 },
            items: [
              {
                interface: 'FungibleToken',
                id: FIXTURE_MINTS.JUP,
                token_info: {
                  symbol: 'JUP\u0000',
                  balance: 615_673_100,
                  decimals: 6,
                  token_program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                },
                content: {
                  metadata: { name: 'Jupiter' },
                  links: { image: 'https://static.jup.ag/jup/icon.png' },
                  files: [
                    {
                      cdn_uri: 'https://cdn.helius-rpc.com/cdn-cgi/image//https://static.jup.ag/jup/icon.png',
                      uri: 'https://static.jup.ag/jup/icon.png',
                      mime: 'image/png',
                    },
                  ],
                },
              },
              {
                interface: 'V1_NFT',
                id: 'Nft1111111111111111111111111111111111111111',
                burnt: null,
                compression: { compressed: null },
                content: {
                  metadata: { name: 'Cool Ape #1', symbol: null },
                  links: { image: null },
                  files: [{ uri: null, cdn_uri: null, mime: null }],
                },
              },
            ],
          },
        });
      }

      return jsonResponse({
        jsonrpc: '2.0',
        result: {
          page: 2,
          limit: 2,
          nativeBalance: null,
          items: [
            {
              interface: 'FungibleAsset',
              id: FIXTURE_MINTS.MOSS,
              token_info: {
                symbol: 'MOSS',
                balance: '10400000000',
                decimals: 6,
                token_program: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
              },
              content: {
                metadata: { name: 'Moss Protocol' },
                links: { image: 'javascript:alert(1)' },
                files: [{ uri: 'ipfs://QmExampleTokenHash', mime: 'image/png' }],
              },
            },
          ],
        },
      });
    });

    const source = new HeliusBalanceSource({
      apiKey: 'test-helius-key',
      pageLimit: 2,
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    const res = await source.getBalances(SAMPLE_WALLET_ADDRESS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.outOfScope.nftsExcluded).toBe(1);
    expect(res.balances).toHaveLength(3);

    expect(res.balances[0]).toMatchObject({
      mintAddress: SOL_MINT,
      rawAmount: '12000000000',
      tokenProgram: 'native',
    });
    expect(res.balances[1]).toMatchObject({
      mintAddress: FIXTURE_MINTS.JUP,
      symbol: 'JUP',
      tokenProgram: 'spl',
      logoUrl: 'https://cdn.helius-rpc.com/cdn-cgi/image//https://static.jup.ag/jup/icon.png',
    });
    expect(res.balances[2]).toMatchObject({
      mintAddress: FIXTURE_MINTS.MOSS,
      tokenProgram: 'token-2022',
      logoUrl: 'https://ipfs.io/ipfs/QmExampleTokenHash',
    });
  });

  it('CoinGeckoPriceSource batches /simple/token_price/solana with header and falls back to onchain price endpoint', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(url);
      calls.push(urlStr);
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-cg-pro-api-key']).toBe('test-cg-key');

      if (urlStr.includes('/simple/token_price/solana')) {
        return jsonResponse({
          [SOL_MINT]: { usd: 174.25 },
        });
      }

      if (urlStr.includes('/onchain/simple/networks/solana/token_price/')) {
        return jsonResponse({
          data: {
            attributes: {
              token_prices: {
                [`solana:${FIXTURE_MINTS.MOSS}`]: '0.0512',
              },
            },
          },
        });
      }

      return jsonResponse({}, 404);
    });

    const source = new CoinGeckoPriceSource({
      apiKey: 'test-cg-key',
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    const prices = await source.getPrices([SOL_MINT, USDC_MINT, FIXTURE_MINTS.MOSS]);
    expect(calls[0]).toContain('https://pro-api.coingecko.com/api/v3/simple/token_price/solana');
    expect(calls[1]).toContain(
      `https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/${FIXTURE_MINTS.MOSS}`
    );

    expect(prices.get(SOL_MINT)?.unitPriceUsd).toBe(174.25);
    expect(prices.get(SOL_MINT)?.priceSource).toBe('CoinGecko Pro spot');
    expect(prices.get(FIXTURE_MINTS.MOSS)?.unitPriceUsd).toBe(0.0512);
    expect(prices.get(FIXTURE_MINTS.MOSS)?.priceSource).toBe('CoinGecko Pro on-chain fallback');
    expect(prices.has(USDC_MINT)).toBe(false);
  });

  it('JupiterQuoteSource calls /swap/v2/order without taker, counts distinct pools, and distinguishes No route vs 429', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlObj = new URL(String(url));
      expect(urlObj.origin + urlObj.pathname).toBe('https://api.jup.ag/swap/v2/order');
      expect(urlObj.searchParams.has('taker')).toBe(false);
      expect(urlObj.searchParams.get('outputMint')).toBe(USDC_MINT);
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-api-key']).toBe('test-jup-key');

      const inputMint = urlObj.searchParams.get('inputMint');
      if (inputMint === FIXTURE_MINTS.NOVA) {
        return jsonResponse({ error: 'Failed to get quotes' }, 400);
      }
      if (inputMint === FIXTURE_MINTS.PEBL) {
        return jsonResponse({ error: 'Rate limit exceeded' }, 429);
      }

      return jsonResponse({
        inputMint,
        outputMint: USDC_MINT,
        inAmount: '10400000000',
        outAmount: '214860000',
        priceImpactPct: '0.58',
        routePlan: [
          { swapInfo: { ammKey: 'pool1', label: 'Raydium' }, percent: 40 },
          { swapInfo: { ammKey: 'pool2', label: 'Meteora DLMM' }, percent: 35 },
          { swapInfo: { ammKey: 'pool3', label: 'Orca Whirlpool' }, percent: 25 },
        ],
      });
    });

    const source = new JupiterQuoteSource({
      apiKey: 'test-jup-key',
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    const quote = await source.getQuote({
      inputMint: FIXTURE_MINTS.MOSS,
      rawAmount: '10400000000',
      decimals: 6,
      sellSize: 100,
    });
    expect(quote.outUsdcRawAmount).toBe('214860000');
    expect(quote.poolCount).toBe(3);
    expect(quote.routeSummary).toContain('Raydium + Meteora DLMM + Orca Whirlpool');

    await expect(
      source.getQuote({
        inputMint: FIXTURE_MINTS.NOVA,
        rawAmount: '5620000000',
        decimals: 6,
        sellSize: 100,
      })
    ).rejects.toMatchObject({ code: 'no_route', retryable: false });

    await expect(
      source.getQuote({
        inputMint: FIXTURE_MINTS.PEBL,
        rawAmount: '18000000000',
        decimals: 6,
        sellSize: 100,
      })
    ).rejects.toMatchObject({ code: 'rate_limited', retryable: true });
  });

  it('CompositePriceSource falls back to JupiterPriceSource v3 for mints unpriced by CoinGecko', async () => {
    const cgFetch = vi.fn(async () =>
      jsonResponse({
        [SOL_MINT]: { usd: 174.0 },
      })
    );
    const jupFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(url);
      expect(urlStr).toContain('https://api.jup.ag/price/v3?ids=');
      expect(urlStr).not.toContain(SOL_MINT);
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-api-key']).toBe('test-jup-key');
      return jsonResponse({
        [FIXTURE_MINTS.MOSS]: { usdPrice: 0.049 },
      });
    });

    const composite = new CompositePriceSource(
      new CoinGeckoPriceSource({
        apiKey: 'test-cg-key',
        fetchFn: cgFetch as unknown as typeof fetch,
      }),
      [
        new JupiterPriceSource({
          apiKey: 'test-jup-key',
          fetchFn: jupFetch as unknown as typeof fetch,
        }),
      ]
    );

    const prices = await composite.getPrices([SOL_MINT, FIXTURE_MINTS.MOSS, FIXTURE_MINTS.AIRX]);
    expect(prices.get(SOL_MINT)?.priceSource).toBe('CoinGecko Pro spot');
    expect(prices.get(FIXTURE_MINTS.MOSS)?.unitPriceUsd).toBe(0.049);
    expect(prices.get(FIXTURE_MINTS.MOSS)?.priceSource).toBe('Jupiter Price v3 fallback');
    expect(prices.has(FIXTURE_MINTS.AIRX)).toBe(false);
  });
});
