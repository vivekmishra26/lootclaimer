import { setReactInputValue } from '@/adapters/gog/redeem';

export interface GenericRedeemOptions {
  doc: Document;
  code: string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  timeoutMs?: number;
}

function visible(element: HTMLElement) {
  for (let el: HTMLElement | null = element; el; el = el.parentElement) {
    const style = el.ownerDocument.defaultView?.getComputedStyle(el);
    if (
      el.hidden ||
      el.getAttribute('aria-hidden') === 'true' ||
      style?.display === 'none' ||
      style?.visibility === 'hidden'
    )
      return false;
  }
  return true;
}

function findForm(doc: Document) {
  const candidates = Array.from(doc.querySelectorAll<HTMLInputElement>('input')).filter((input) => {
    if (input.type !== 'text' || input.disabled || input.readOnly || !visible(input)) return false;
    const label = [
      input.id,
      input.name,
      input.placeholder,
      input.getAttribute('aria-label'),
      input.autocomplete,
      ...Array.from(input.labels ?? []).map((l) => l.textContent),
    ].join(' ');
    if (
      !/redeem|activation|product.?key|gift.?code|game.?code|promo.?code|voucher/i.test(
        label + ' ' + (input.form?.textContent ?? ''),
      )
    )
      return false;
    return (
      /code|product.?key/i.test(label) &&
      !/verif|security|auth|one.time|post(al)?|zip|pin|pass|captcha|otp|mfa|two.factor|confirmation/i.test(
        label,
      )
    );
  });
  if (candidates.length !== 1) return;
  const input = candidates[0]!;
  const scope = input.form ?? input.closest('[role="form"], [role="dialog"], main');
  if (!scope || scope.querySelector('input[type="password"],input[type="email"],input[autocomplete="one-time-code"]')) return;
  const buttons = Array.from(scope.querySelectorAll<HTMLElement>('button,[role="button"]')).filter(
    (b) =>
      visible(b) && /^(redeem|activate)( (a |your )?(code|key|product))?$/i.test(b.textContent?.trim() ?? ''),
  );
  if (buttons.length === 1) return { input, button: buttons[0]! };
}

const success =
  /\b(?:code (?:was |has been )?(?:successfully )?redeemed|redeemed successfully|added to your (?:library|account))\b/i;
const rejection =
  /invalid|already (?:been )?(?:used|redeemed)|expired|not valid|could ?n.?t redeem|something went wrong|unsuccessful|not redeemed/i;
function messages(doc: Document) {
  return Array.from(
    doc.querySelectorAll<HTMLElement>(
      '[role="alert"],[role="status"],[role="dialog"],main h1,main h2,.success,.error',
    ),
  )
    .filter(visible)
    .map((el) => el.textContent?.trim() || '');
}

export async function redeemGenericCode({
  doc,
  code,
  sleep,
  now,
  timeoutMs = 30_000,
}: GenericRedeemOptions): Promise<{ ok: boolean; note?: string }> {
  const deadline = now() + timeoutMs;
  const page = doc.URL;
  const manual = { ok: false, note: 'Check the code on the store page. Your copy is saved.' };
  let form = findForm(doc);
  while (!form && now() < deadline && doc.URL === page) {
    await sleep(500);
    form = findForm(doc);
  }
  if (!form || doc.URL !== page || !code.trim() || form.input.value) return manual;
  setReactInputValue(doc, form.input, code);
  await sleep(350);
  const current = findForm(doc);
  if (
    doc.URL !== page ||
    current?.input !== form.input ||
    current.input.value !== code ||
    current.button.matches(':disabled,[aria-disabled="true"]')
  )
    return manual;
  const before = new Set(messages(doc));
  current.button.click();
  while (now() < deadline) {
    await sleep(600);
    if (doc.URL !== page) return manual;
    const changed = messages(doc).filter((text) => !before.has(text));
    if (changed.some((text) => rejection.test(text))) return manual;
    if (
      changed.some(
        (text) =>
          success.test(text) &&
          !/\b(if|when|until|once|not|never|cannot|unable|failed|fail|error|before|after|no)\b|n['’]t\b/i.test(
            text,
          ),
      )
    )
      return { ok: true };
  }
  return manual;
}
