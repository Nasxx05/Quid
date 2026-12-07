import { z } from 'zod';
import { SOL_MINT, redactAddressesForLog } from '@/core/address';
import type { OutOfScopeSummary } from '@/core/types';
import type { RawBalanceInput } from '@/core/valuation';
import {
  ProviderError,
  type BalanceFetchResult,
  type BalanceSource,
} from '../interfaces';
import { assertHttpOk } from './http';

const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const FUNGIBLE_INTERFACES = new Set(['FungibleToken', 'FungibleAsset']);

const HeliusAssetSchema = z.object({
  interface: z.string().nullish(),
  id: z.string(),
  burnt: z.boolean().nullish(),
  compression: z
    .object({
      compressed: z.boolean().nullish(),
    })
    .nullish()
    .catch(undefined),
  content: z
    .object({
      metadata: z
        .object({
          name: z.string().nullish(),
          symbol: z.string().nullish(),
          token_standard: z.string().nullish(),
        })
        .nullish()
        .catch(undefined),
      links: z
        .object({
          image: z.string().nullish(),
        })
        .nullish()
        .catch(undefined),
      files: z
        .array(
          z
            .object({
              uri: z.string().nullish(),
              cdn_uri: z.string().nullish(),
              mime: z.string().nullish(),
            })
            .catch({})
        )
        .nullish()
        .catch(undefined),
    })
    .nullish()
    .catch(undefined),
  token_info: z
    .object({
      symbol: z.string().nullish(),
      balance: z.union([z.number(), z.string()]).nullish(),
      decimals: z.number().int().min(0).max(18).nullish().catch(undefined),
      token_program: z.string().nullish(),
    })
    .nullish()
    .catch(undefined),
});

const HeliusResponseSchema = z.object({
  jsonrpc: z.string().nullish(),
  error: z
    .object({
      code: z.number().nullish(),
      message: z.string().nullish(),
    })
    .nullish()
    .catch(undefined),
  result: z
    .object({
      total: z.number().nullish(),
      limit: z.number().nullish(),
      page: z.number().nullish(),
      nativeBalance: z
        .object({
          lamports: z.union([z.number(), z.string()]).nullish(),
        })
        .nullish()
        .catch(undefined),
      items: z
        .array(z.unknown())
        .nullish()
        .transform((v) => v ?? []),
    })
    .nullish(),
});

function sanitizeTokenText(
  value: string | null | undefined,
  maxLen: number,
  fallback: string
): string {
  const cleaned = (value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizeImageUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  let candidate = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!candidate || candidate.length > 512) return undefined;

  if (candidate.startsWith('ipfs://')) {
    const path = candidate.slice('ipfs://'.length).replace(/^ipfs\//i, '');
    candidate = `https://ipfs.io/ipfs/${path}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function extractHeliusLogoUrl(item: z.infer<typeof HeliusAssetSchema>): string | undefined {
  const files = item.content?.files ?? [];
  const imageFile =
    files.find((f) => !f.mime || f.mime.toLowerCase().startsWith('image/')) ?? files[0];

  return (
    sanitizeImageUrl(imageFile?.cdn_uri) ??
    sanitizeImageUrl(item.content?.links?.image) ??
    sanitizeImageUrl(imageFile?.uri)
  );
}

function toIntegerString(value: number | string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^\d+$/.test(trimmed) ? trimmed : null;
  }
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.trunc(value).toString();
}

export interface HeliusBalanceSourceOptions {
  apiKey: string;
  rpcUrl?: string;
  pageLimit?: number;
  maxPages?: number;
  fetchFn?: typeof fetch;
}

export class HeliusBalanceSource implements BalanceSource {
  readonly name = 'Helius DAS getAssetsByOwner';
  private readonly rpcUrl: string;
  private readonly pageLimit: number;
  private readonly maxPages: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: HeliusBalanceSourceOptions) {
    const key = options.apiKey.trim();
    if (!key) {
      throw new ProviderError('auth_error', 'Helius DAS', 'HELIUS_API_KEY is missing', false);
    }
    this.rpcUrl =
      options.rpcUrl?.trim() || `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`;
    this.pageLimit = options.pageLimit ?? 1000;
    this.maxPages = options.maxPages ?? 50;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async getBalances(ownerAddress: string, signal?: AbortSignal): Promise<BalanceFetchResult> {
    const balances: RawBalanceInput[] = [];
    const outOfScope: OutOfScopeSummary = {
      nftsExcluded: 0,
      lpExcluded: 0,
      stakedExcluded: 0,
      note: 'NFTs, LP positions, and staked SOL/positions are out of scope and excluded from valuation.',
    };

    let page = 1;
    let capturedNative = false;

    while (page <= this.maxPages) {
      const response = await this.fetchFn(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `quid-assets-p${page}`,
          method: 'getAssetsByOwner',
          params: {
            ownerAddress,
            page,
            limit: this.pageLimit,
            options: {
              showFungible: true,
              showNativeBalance: page === 1,
              showZeroBalance: false,
              showCollectionMetadata: false,
            },
          },
        }),
        signal,
      });

      assertHttpOk(response, this.name, 'Helius RPC', {
        rateLimitMessage: 'Helius RPC rate limit exceeded',
        authErrorMessage: 'Helius API key rejected',
      });

      let rawJson: unknown;
      try {
        rawJson = await response.json();
      } catch {
        throw new ProviderError('invalid_response', this.name, 'Invalid JSON from Helius RPC', false);
      }

      const parsed = HeliusResponseSchema.safeParse(rawJson);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const detail = issue ? `${issue.path.join('.') || 'root'}: ${issue.message}` : 'unknown';
        throw new ProviderError(
          'invalid_response',
          this.name,
          `Unexpected response schema from Helius getAssetsByOwner (${detail})`,
          false
        );
      }

      if (parsed.data.error) {
        throw new ProviderError(
          'upstream_error',
          this.name,
          redactAddressesForLog(parsed.data.error.message ?? 'Helius RPC returned an error'),
          false
        );
      }

      const result = parsed.data.result;
      if (!result) {
        throw new ProviderError('invalid_response', this.name, 'Missing result in Helius response', false);
      }

      if (!capturedNative && result.nativeBalance?.lamports !== undefined) {
        const lamportsStr = toIntegerString(result.nativeBalance.lamports);
        if (lamportsStr && BigInt(lamportsStr) > 0n) {
          balances.push({
            mintAddress: SOL_MINT,
            symbol: 'SOL',
            name: 'Solana',
            rawAmount: lamportsStr,
            decimals: 9,
            tokenProgram: 'native',
          });
        }
        capturedNative = true;
      }

      for (const rawItem of result.items) {
        const itemParsed = HeliusAssetSchema.safeParse(rawItem);
        if (!itemParsed.success) continue;
        const item = itemParsed.data;
        if (item.burnt) continue;

        const iface = item.interface ?? '';
        const isFungible = FUNGIBLE_INTERFACES.has(iface) && Boolean(item.token_info);
        const nameHint = (item.content?.metadata?.name ?? '').toLowerCase();
        const symbolHint = (item.token_info?.symbol ?? item.content?.metadata?.symbol ?? '').toLowerCase();

        if (!isFungible || item.compression?.compressed) {
          if (nameHint.includes('whirlpool') || /\blp\b/.test(nameHint) || nameHint.includes('position')) {
            outOfScope.lpExcluded += 1;
          } else {
            outOfScope.nftsExcluded += 1;
          }
          continue;
        }

        // Exclude fungible AMM LP tokens where clearly marked as LP receipts
        if (
          symbolHint.endsWith('-lp') ||
          symbolHint.includes('lp-') ||
          nameHint.includes('liquidity pool') ||
          nameHint.includes('lp token')
        ) {
          outOfScope.lpExcluded += 1;
          continue;
        }

        const rawAmount = toIntegerString(item.token_info?.balance);
        const decimals = item.token_info?.decimals;
        if (!rawAmount || BigInt(rawAmount) <= 0n || decimals === undefined || decimals === null) {
          continue;
        }

        const tokenProgram =
          item.token_info?.token_program === TOKEN_2022_PROGRAM_ID ? 'token-2022' : 'spl';
        const fallbackSym = `${item.id.slice(0, 4)}…`;
        const symbol = sanitizeTokenText(
          item.token_info?.symbol ?? item.content?.metadata?.symbol,
          32,
          fallbackSym
        );
        const name = sanitizeTokenText(
          item.content?.metadata?.name,
          96,
          symbol !== fallbackSym ? symbol : 'SPL Token'
        );
        const logoUrl = extractHeliusLogoUrl(item);

        balances.push({
          mintAddress: item.id,
          symbol,
          name,
          rawAmount,
          decimals,
          tokenProgram,
          ...(logoUrl ? { logoUrl } : {}),
        });
      }

      if (result.items.length < this.pageLimit) {
        break;
      }
      page += 1;
    }

    return {
      balances,
      outOfScope,
      sourceName: this.name,
      fetchedAt: new Date().toISOString(),
    };
  }
}
