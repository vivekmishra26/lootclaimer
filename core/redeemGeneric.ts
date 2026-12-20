import { setReactInputValue, findButtonByText } from '@/adapters/gog/redeem.ts';

export interface GenericRedeemOptions {
  doc: Document;
  code: string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  timeoutMs?: number;
}

const SUCCESS_PATTERN = /you now own|added to your (library|account)|redeemed successfully|code (was )?redeemed|success|enjoy your|now available|thank you/i;
const FAILURE_PATTERN = /invalid|already (been )?(used|redeemed)|expired|not valid|could ?n.?t redeem|something went wrong/i;

function findCodeInput(doc: Document): HTMLInputElement | null {
  const explicit = doc.querySelector(
    'input[name*="code" i], input[id*="code" i], input[placeholder*="code" i], input[aria-label*="code" i], input[type="text"], input:not([type])',
  ) as HTMLInputElement | null;
  if (!explicit) return null;
  const style = doc.defaultView?.getComputedStyle ? doc.defaultView.getComputedStyle(explicit) : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return null;
  return explicit;
}

/**
 * Generic redeem-form filler for Microsoft Store and Legacy Games: fill the code box
 * with a React-safe setter, click the primary action, and wait for a success or error text.
 */
export async function redeemGenericCode(options: GenericRedeemOptions): Promise<{ ok: boolean; note?: string }> {
  const { doc, code, sleep, now } = options;
  const deadline = now() + (options.timeoutMs ?? 30_000);

  let input: HTMLInputElement | null = null;
  while (now() < deadline && !input) {
    input = findCodeInput(doc);
    if (!input) await sleep(700);
  }
  if (!input) return { ok: false, note: 'Code box not found on the redeem page' };

  setReactInputValue(doc, input, code);
  await sleep(300);

  const button = findButtonByText(doc, /^(redeem|apply|submit|continue|next|activate)\b/i);
  if (!button) return { ok: false, note: 'Redeem button not found' };
  button.click();

  while (now() < deadline) {
    await sleep(700);
    const text = doc.body?.textContent ?? '';
    if (FAILURE_PATTERN.test(text)) return { ok: false, note: 'The store rejected the code (invalid, used or expired)' };
    if (SUCCESS_PATTERN.test(text)) return { ok: true };
  }
  return { ok: false, note: 'Redeem page did not confirm the code in time' };
}
