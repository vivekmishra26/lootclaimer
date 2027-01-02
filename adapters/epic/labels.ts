/** Every text a claim step matches, in one place. */

export interface EpicLabels {
  get: string[];
  owned: string[];
  loading: string[];
  buyNow: string[];
  continue: string[];
  freeOrder: string[];
  paidOrder: string[];
  total: string[];
  deviceNotSupported: string[];
  regionGate: string[];
  errorGate: string[];
  ageGate: string[];
  done: string[];
}

export function normalizeLabel(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function hasLabel(labels: readonly string[], text: string): boolean {
  const normalized = normalizeLabel(text);
  if (!normalized) return false;
  return labels.some((label) => normalized === label || normalized.startsWith(`${label} `));
}

export function containsPhrase(phrases: readonly string[], text: string): boolean {
  const normalized = normalizeLabel(text);
  return phrases.some((p) => normalized.includes(p));
}

/** Built-in label sets. The page is forced to English; these cover the main store languages as fallback. */
export const BUILTIN_LABELS: EpicLabels = {
  get: [
    'get', 'get free', 'get game', 'claim',
    'اقتناء', 'احصل', 'holen', 'kostenlos holen', 'gratis', 'obtener', 'obtenir', 'ottieni', 'ottieni gratis',
    '入手', '無料で入手', '받기', '무료로 받기', 'zdobądź', 'pobierz', 'obter', 'получить', 'бесплатно',
    'ดาวน์โหลด', 'al', 'ücretsiz al', '获取', '獲取', '免費取得',
  ],
  owned: ['in library', '已拥有', '已在库中', '在收藏库中', 'dans la bibliothèque', 'in der bibliothek', 'en la biblioteca', 'nella libreria', 'ライブラリに所有', '라이브러리에 있음', 'w bibliotece', 'na biblioteca', 'в библиотеке', 'kütüphanede'],
  loading: ['loading', 'جارٍ التحميل', 'wird geladen', 'cargando', 'chargement', 'caricamento in corso', 'ロード中', '불러오는 중', 'ładowanie', 'carregando', 'загрузка', 'กำลังโหลด', 'yükleniyor', '正在载入', '正在載入'],
  buyNow: ['buy now', 'اشترِ الآن', 'jetzt kaufen', 'comprar ahora', 'acheter', 'compra ora', '今すぐ購入', '지금 구매', 'kup teraz', 'compre agora', 'купить сейчас', 'ซื้อเลยตอนนี้', 'hemen kap', '立即购买', '立即購買', 'buy'],
  continue: ['continue', 'weiter', 'continuar', 'continuer', 'continua', '続ける', '계속', 'kontynuuj', 'продолжить', 'devam et', '继续', '繼續'],
  freeOrder: ['add to library', 'إضافة إلى المكتبة', 'aggiungi alla libreria', 'ライブラリに追加', '라이브러리에 추가', 'dodaj do biblioteki', 'adicionar à biblioteca', 'เพิ่มไปยังคลัง', 'kütüphaneye ekle', '添加至游戏库', '添加到游戏库', '新增至收藏庫', '加入收藏庫', 'agregar a la biblioteca', 'place order', 'order now', 'get', 'confirm order', '完成订单', 'añadir a la biblioteca', 'ajouter à la bibliothèque', 'zur bibliothek hinzufügen', 'добавить в библиотеку'],
  paidOrder: ['place order', 'place your order', 'complete order', 'pay', 'pay now', 'purchase', 'complete purchase', 'confirm purchase', 'buy now'],
  total: ['total', 'order total', 'total due', 'gesamt', 'total ttc', 'totale', 'المجموع', 'الإجمالي', '合计', 'รวม', 'toplam', 'łącznie', 'razem', '合計', '합계', 'итого', '总计', '總計'],
  deviceNotSupported: ['not supported', 'not compatible', 'unsupported', 'no compatible', 'incompatible'],
  regionGate: ['غير متاح في منطقتك', 'non disponibile nella tua regione', 'お住まいの地域ではご利用いただけません', '해당 지역에서 이용할 수 없습니다', 'niedostępne w twoim regionie', 'não está disponível na sua região', 'недоступно в вашем регионе', 'ไม่พร้อมให้บริการในภูมิภาคของคุณ', 'bölgenizde mevcut değil', '在您所在的地区不可用', '您所在的地區無法使用','not available in your region', 'not available in your country', 'unavailable in your region', 'no disponible en tu región', 'nicht in deiner region', 'non disponible dans votre région'],
  errorGate: ['this content is currently unavailable','content unavailable', 'something went wrong', 'this content is unavailable', 'page not found'],
  ageGate: ['date of birth', 'age', 'birthday', 'birth date', 'you must be', 'mature'],
  done: ['purchase done', 'order confirmed', 'thank you for your order', 'payment successful', 'now in your library'],
};

/** Paid-order buttons are never clicked unless the order total proves the order is free. */
export const PAID_LABEL_PATTERN = /^(?:place (?:your )?order|complete order|pay(?: now| [\d.,]+)?|(?:complete |confirm )?purchase|buy now)$/;
const NON_CLAIM_ACTION_PATTERN = /\b(?:trial|demo|started|support|help|subscribe|subscription|membership)\b/i;

export function isNonClaimAction(text: string): boolean {
  return NON_CLAIM_ACTION_PATTERN.test(normalizeLabel(text));
}

export function isPaidOrderLabel(text: string, labels: EpicLabels = BUILTIN_LABELS): boolean {
  const normalized = normalizeLabel(text);
  return hasLabel(labels.paidOrder, normalized) || PAID_LABEL_PATTERN.test(normalized);
}

export function isGetLabel(text: string, labels: EpicLabels = BUILTIN_LABELS): boolean {
  const normalized = normalizeLabel(text);
  if (!normalized) return false;
  if (isPaidOrderLabel(normalized, labels) || isNonClaimAction(normalized)) return false;
  if (hasLabel(labels.owned, normalized) || hasLabel(labels.buyNow, normalized) || hasLabel(labels.loading, normalized)) return false;
  return hasLabel(labels.get, normalized);
}

export function isOwnedLabel(text: string, labels: EpicLabels = BUILTIN_LABELS): boolean {
  return hasLabel(labels.owned, text);
}

export function isBuyNowLabel(text: string, labels: EpicLabels = BUILTIN_LABELS): boolean {
  return hasLabel(labels.buyNow, text);
}

export function isLoadingLabel(text: string, labels: EpicLabels = BUILTIN_LABELS): boolean {
  return hasLabel(labels.loading, text);
}
