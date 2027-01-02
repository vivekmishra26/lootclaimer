import { setReactInputValue } from '@/adapters/gog/redeem';
import type { ContentCtx } from '@/core/types';
import { isStoreElementVisible } from '@/core/visible';
import { readSteamLoginState } from './list';

const submitted = new WeakSet<Document>();
function confirmed(doc: Document) {
  const result = doc.querySelector<HTMLElement>('#registerkey_success, #registerkey_success_text');
  return (
    !!result &&
    isStoreElementVisible(result) &&
    /activation successful|successfully activated|successfully added to your (?:steam )?(?:account|library)/i.test(
      result.textContent ?? '',
    )
  );
}

export async function activateSteamKey(ctx: ContentCtx, doc: Document, key: string) {
  const manual = { ok: false, needsUser: true };
  if (
    !/^https:\/\/store\.steampowered\.com\/account\/registerkey\/?(?:\?[^#]*)?$/.test(doc.URL) ||
    !/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2,4}$/i.test(key)
  )
    return { ok: false };
  if (confirmed(doc)) return { ok: true };
  if (submitted.has(doc)) return { ok: false };
  const input = doc.querySelector<HTMLInputElement>('input#product_key');
  const agree = doc.querySelector<HTMLInputElement>('input#accept_ssa[type=checkbox]');
  const button = doc.querySelector<HTMLElement>('#register_btn');
  if (
    readSteamLoginState(doc) !== true ||
    !input ||
    !isStoreElementVisible(input) ||
    input.type !== 'text' ||
    input.disabled ||
    input.readOnly ||
    !button ||
    !isStoreElementVisible(button) ||
    !agree ||
    !isStoreElementVisible(agree) ||
    (input.value && input.value !== key)
  )
    return manual;
  if (!input.value) setReactInputValue(doc, input, key);
  // Only the user can accept Steam's subscriber agreement.
  if (
    !agree.checked ||
    input.value !== key ||
    button.matches(':disabled,.disabled,[aria-disabled=true]') ||
    !/^(continue|activate|register)$/i.test(button.textContent?.trim() ?? '')
  )
    return manual;
  submitted.add(doc);
  button.click();
  for (let i = 0; i < 30; i++) {
    await ctx.sleep(500);
    if (confirmed(doc)) return { ok: true };
    const errEl = doc.querySelector<HTMLElement>('#registerkey_error_text');
    if (errEl && isStoreElementVisible(errEl) && errEl.textContent?.trim()) break;
  }
  return { ok: false };
}
