const SAFE_REDEEM_NOTES = new Set([
  'Check the code on the store page. Your copy is saved.',
  'Redeem code box not found (page changed?)',
  'Redeem code box already contains text',
  'Continue button not found',
  'Redeem button did not become available',
  'GOG rejected the code (used, invalid or expired)',
  'Redemption was not confirmed',
]);

export function safeRedeemNote(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_REDEEM_NOTES.has(value) ? value : undefined;
}
