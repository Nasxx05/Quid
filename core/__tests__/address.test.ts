import { describe, expect, it } from 'vitest';
import {
  SOL_MINT,
  USDC_MINT,
  isValidSolanaAddress,
  redactAddressesForLog,
  truncateAddress,
  validateSolanaAddress,
} from '../address';

describe('core/address', () => {
  it('accepts valid 32-byte Solana Base58 addresses', () => {
    expect(isValidSolanaAddress('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe(true);
    expect(isValidSolanaAddress(SOL_MINT)).toBe(true);
    expect(isValidSolanaAddress(USDC_MINT)).toBe(true);
    expect(isValidSolanaAddress('  7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU  ')).toBe(true);
    expect(validateSolanaAddress('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBeNull();
  });

  it('rejects empty, Ethereum, forbidden-Base58-char, and wrong-byte-length addresses', () => {
    expect(isValidSolanaAddress('')).toBe(false);
    expect(validateSolanaAddress('')).toMatch(/Enter a Solana wallet address/i);

    const eth = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';
    expect(isValidSolanaAddress(eth)).toBe(false);
    expect(validateSolanaAddress(eth)).toMatch(/Ethereum/i);

    // Forbidden characters: 0, O, I, l
    expect(isValidSolanaAddress('0xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe(false);
    expect(isValidSolanaAddress('OxKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe(false);
    expect(isValidSolanaAddress('IxKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe(false);
    expect(isValidSolanaAddress('lxKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe(false);

    // Too short
    expect(isValidSolanaAddress('7xKXtg2CW87d97TXJSD')).toBe(false);

    // 44 chars of 'z' overflows 32 bytes (33 bytes)
    expect(isValidSolanaAddress('z'.repeat(44))).toBe(false);
    expect(validateSolanaAddress('z'.repeat(44))).toMatch(/32 bytes/i);
  });

  it('truncates addresses for display and redacts addresses in log strings', () => {
    const addr = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
    expect(truncateAddress(addr, 4, 4)).toBe('7xKX...gAsU');
    expect(truncateAddress(addr, 6, 6)).toBe('7xKXtg...osgAsU');
    expect(truncateAddress('short', 4, 4)).toBe('short');

    const logMsg = `Failed fetching balances for ${addr} with mint ${USDC_MINT} at https://mainnet.helius-rpc.com/?api-key=secret-key-123`;
    const redacted = redactAddressesForLog(logMsg);
    expect(redacted).not.toContain(addr);
    expect(redacted).not.toContain(USDC_MINT);
    expect(redacted).not.toContain('secret-key-123');
    expect(redacted).toBe(
      'Failed fetching balances for [redacted-address] with mint [redacted-address] at https://mainnet.helius-rpc.com/?api-key=[redacted]'
    );
  });
});
