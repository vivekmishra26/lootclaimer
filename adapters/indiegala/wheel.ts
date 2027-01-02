import type { ClaimOutcome, ContentCtx, FreeGame } from '@/core/types';

export function dailyWheel(now: number): FreeGame {
  const date = new Date(now).toISOString().slice(0, 10);
  return {
    platform: 'indiegala',
    key: 'wheel/' + date,
    title: 'IndieGala daily wheel',
    url: 'https://www.indiegala.com/',
    extra: { wheel: true },
    endDate: new Date(Date.parse(date) + 86400000).toISOString(),
  };
}

function shown(el: HTMLElement) {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = node.ownerDocument.defaultView?.getComputedStyle(node);
    if (
      node.hidden ||
      node.getAttribute('aria-hidden') === 'true' ||
      node.matches('[inert], template, dialog:not([open])') ||
      style?.display === 'none' ||
      style?.visibility === 'hidden' ||
      style?.visibility === 'collapse' ||
      style?.opacity === '0' ||
      /(?:^| )(?:opacity-0|display-none(?:-important)?)(?: |$)/.test(node.className)
    )
      return false;
  }
  return true;
}

function visibleText(root: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const value = node.textContent?.trim();
      if (value) parts.push(value);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    if (!shown(el)) return;
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(root);
  return parts.join(' ');
}

export function freeSpin(doc: Document) {
  const readyEl = doc.querySelector<HTMLElement>('.menu-fortune-wheel a');
  if (!readyEl || !shown(readyEl) || !/^wheel of fortune ready!$/i.test(readyEl.textContent?.trim() ?? ''))
    return null;
  const wheel = doc.querySelector<HTMLElement>('.popup-time-prize .fortune-wheel-cont');
  const button = wheel?.querySelector<HTMLButtonElement>('.fortune-wheel-outer > button');
  if (!wheel || !shown(wheel) || !button || !shown(button) || button.matches(':disabled, [aria-disabled="true"]'))
    return null;
  const bottoms = Array.from(wheel.querySelectorAll<HTMLElement>('.fortune-wheel-bottom')).filter(shown);
  if (!bottoms.length) return null;
  const terms = visibleText(wheel);
  if (
    !/^(?:free )?spin(?: for free)?$/i.test(button.textContent?.trim() ?? '') ||
    !/\b(?:free (?:daily )?spin|spin for free)\b/i.test(bottoms.map(visibleText).join(' ')) ||
    /[$€£¥₹]|\b(?:buy|credits?|galacredit|galasilver|silver|paid|costs?|purchase|subscribe|deposit|pay|coins?|tokens?|instead|after|usd|eur|gbp|fees?|charges?|tickets?|gems?|points?|bundle|spend|requires?|qualify|minimum|not a free|no free)\b/i.test(
      terms,
    )
  )
    return null;
  return button;
}

export function wheelReward(doc: Document) {
  const result = doc.querySelector<HTMLElement>('.popup-time-prize .fortune-wheel-results');
  if (!result || !shown(result) || !/you win:/i.test(result.textContent ?? '')) return null;
  const prize = result.querySelector('h4 span:last-child')?.textContent?.trim();
  if (!prize || /you win:/i.test(prize)) return null;
  const text = result.textContent ?? '';
  const key = /steam/i.test(text) ? text.match(/\b[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2,4}\b/i)?.[0] : undefined;
  return { key, needsReview: /steam/i.test(text) && !key };
}

const spun = new WeakSet<Document>();
export async function spinWheel(
  ctx: ContentCtx,
  doc: Document,
  save: (key: string) => Promise<boolean>,
): Promise<ClaimOutcome> {
  if (spun.has(doc)) {
    const reward = wheelReward(doc);
    if (reward && !reward.needsReview && !reward.key) return { kind: 'wheel-reward' };
    if (reward?.key && (await save(reward.key).catch(() => false))) return { kind: 'wheel-reward' };
    return { kind: 'unconfirmed' };
  }
  const deadline = ctx.now() + 12000;
  let button = freeSpin(doc);
  while (!button && ctx.now() < deadline) {
    await ctx.sleep(500);
    button = freeSpin(doc);
  }
  if (!button || wheelReward(doc)) return { kind: 'wheel-skipped' };
  spun.add(doc);
  button.click();
  const end = ctx.now() + 30000;
  while (ctx.now() < end) {
    await ctx.sleep(500);
    const reward = wheelReward(doc);
    if (!reward) continue;
    if (reward.needsReview || (reward.key && !(await save(reward.key).catch(() => false)))) {
      await ctx.bringToFront();
      return { kind: 'needs-user', reason: 'gate' };
    }
    return { kind: 'wheel-reward' };
  }
  // Preserve the tab and any key that might arrive late.
  await ctx.bringToFront();
  return { kind: 'needs-user', reason: 'gate' };
}
