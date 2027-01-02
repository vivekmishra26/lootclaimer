interface PriceNode {
  getAttribute(name: string): string | null | undefined;
  readonly textContent: string | null;
}
interface PriceContainer extends PriceNode {
  querySelectorAll(selector: string): ArrayLike<PriceNode>;
}

// Shared by the search HTML parser and the live product page. An original
// (struck-through) price is expected, but every final price must agree.
export function steamFinalPrice(area: PriceContainer): 'zero' | 'missing' | 'conflict' {
  const amounts = [area, ...Array.from(area.querySelectorAll('[data-price-final]'))]
    .map((node) => node.getAttribute('data-price-final'))
    .filter((value): value is string => value != null);
  if (amounts.some((value) => !/^0+$/.test(value))) return 'conflict';

  const displayed = Array.from(area.querySelectorAll('.discount_final_price, .game_purchase_price'));
  for (const node of displayed) {
    const price = node.textContent?.trim().replace(/[\u200e\u200f]/gu, '') ?? '';
    if (!/^(?:free|gratis|kostenlos|gratuit|gratuito|бесплатно|無料|免费|免費|무료|(?:\p{Sc}|[A-Z]{1,3}\$)?\s*0+(?:[.,]0+)?\s*(?:\p{Sc}|USD|EUR|GBP|INR|руб\.?|zł)?)$/iu.test(price))
      return 'conflict';
  }
  return amounts.length || displayed.length ? 'zero' : 'missing';
}
