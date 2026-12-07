const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_INDEX = new Map<string, number>(
  BASE58_ALPHABET.split('').map((ch, idx) => [ch, idx])
);
const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/**
 * Decode a Base58 string into raw bytes. Returns null if any character is invalid.
 */
export function decodeBase58(value: string): Uint8Array | null {
  if (!value) return null;

  const bytes: number[] = [0];
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    const digit = BASE58_INDEX.get(ch);
    if (digit === undefined) return null;

    let carry = digit;
    for (let j = 0; j < bytes.length; j += 1) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  // Leading '1's in Base58 represent leading zero bytes.
  let leadingZeros = 0;
  for (let i = 0; i < value.length && value[i] === '1'; i += 1) {
    leadingZeros += 1;
  }

  // Note: if input is all '1's, bytes has a single trailing 0 from initialization.
  const significantBytes = bytes.length === 1 && bytes[0] === 0 && leadingZeros > 0 ? [] : bytes.reverse();
  const out = new Uint8Array(leadingZeros + significantBytes.length);
  out.set(significantBytes, leadingZeros);
  return out;
}

/**
 * Validate a Solana public key address: Base58 format (32–44 chars) decoding to 32 bytes.
 */
export function isValidSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!BASE58_REGEX.test(trimmed)) return false;
  const decoded = decodeBase58(trimmed);
  return decoded !== null && decoded.length === 32;
}

/**
 * Return a detailed validation error message, or null if the address is valid.
 */
export function validateSolanaAddress(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Enter a Solana wallet address (Base58 public key, 32–44 characters).';
  }
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    return 'Invalid Solana address format. Ethereum (0x…) addresses are not supported on Solana.';
  }
  if (!BASE58_REGEX.test(trimmed)) {
    return 'Invalid Solana address format. Expected 32–44 Base58 characters (no 0, O, I, or l).';
  }
  const decoded = decodeBase58(trimmed);
  if (!decoded || decoded.length !== 32) {
    return 'Invalid Solana public key. Decoded address must be exactly 32 bytes.';
  }
  return null;
}

/**
 * Truncate a Solana address for safe on-screen display (e.g. "7xKXtg...sgAsU").
 */
export function truncateAddress(address: string, head = 4, tail = 4): string {
  const trimmed = address.trim();
  if (trimmed.length <= head + tail + 3) return trimmed;
  return `${trimmed.slice(0, head)}...${trimmed.slice(-tail)}`;
}

/**
 * Scrub any Base58 address-like tokens and query-string API keys before logging or returning errors.
 */
export function redactAddressesForLog(message: string): string {
  return message
    .replace(/([?&]api[-_]?key=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '[redacted-address]');
}
