import { ProviderError } from '../interfaces';

/**
 * Split an array into fixed-size chunks for batched API requests.
 */
export function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Throw a typed ProviderError when an upstream HTTP response is not OK.
 */
export function assertHttpOk(
  res: Response,
  providerName: string,
  label: string,
  options: { authErrorMessage?: string; rateLimitMessage?: string } = {}
): void {
  if (res.status === 429) {
    throw new ProviderError(
      'rate_limited',
      providerName,
      options.rateLimitMessage ?? `${label} rate limited (429)`,
      true
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError(
      'auth_error',
      providerName,
      options.authErrorMessage ?? `${label} API key rejected (${res.status})`,
      false
    );
  }
  if (!res.ok) {
    throw new ProviderError(
      'upstream_error',
      providerName,
      `${label} HTTP ${res.status}`,
      res.status >= 500
    );
  }
}
