export interface VisibilityOptions {
  allowAriaHidden?: boolean;
}

function parentOrHost(node: Element): Element | null {
  if (node.parentElement) return node.parentElement;
  const root = typeof node.getRootNode === 'function' ? node.getRootNode() : null;
  if (root && 'host' in root) {
    const host = (root as ShadowRoot).host;
    return host && host.nodeType === 1 ? host : null;
  }
  return null;
}

function isInsideTemplateFragment(node: Element): boolean {
  const root = typeof node.getRootNode === 'function' ? node.getRootNode() : null;
  return Boolean(root && root.nodeType === 11 && !('host' in root));
}

function hasZeroScale(transform: string): boolean {
  if (!transform || transform === 'none') return false;
  if (/\bscale(?:[XY])?\(\s*0(?:\.0+)?\s*\)/i.test(transform)) return true;
  if (/\bscale(?:3d)?\(\s*0(?:\.0+)?\s*,/i.test(transform)) return true;
  if (/\bscale(?:3d)?\(\s*[^,]+,\s*0(?:\.0+)?\s*(?:,|\))/i.test(transform)) return true;
  const matrix = transform.match(/\bmatrix\(\s*([^)]+)\)/i);
  if (matrix?.[1]) {
    const parts = matrix[1].split(',').map((v) => parseFloat(v.trim()));
    if (parts.length >= 4 && parts.slice(0, 4).every(Number.isFinite)) {
      const [a, b, c, d] = parts as [number, number, number, number];
      if ((a === 0 && b === 0) || (c === 0 && d === 0)) return true;
    }
  }
  return false;
}

function isHiddenStyle(
  style: {
    display?: string;
    visibility?: string;
    opacity?: string;
    clipPath?: string;
    transform?: string;
    overflow?: string;
    overflowX?: string;
    overflowY?: string;
    width?: string;
    height?: string;
  } | null,
): boolean {
  if (!style) return false;
  if (style.display === 'none') return true;
  if (style.visibility === 'hidden' || style.visibility === 'collapse') return true;
  if (style.opacity != null && style.opacity !== '') {
    const opacity = parseFloat(style.opacity);
    if (Number.isFinite(opacity) && opacity <= 0.01) return true;
  }
  if (style.clipPath && /\binset\(\s*100%/i.test(style.clipPath)) return true;
  if (style.transform && hasZeroScale(style.transform)) return true;
  const clipsX = style.overflow === 'hidden' || style.overflowX === 'hidden';
  const clipsY = style.overflow === 'hidden' || style.overflowY === 'hidden';
  const zeroW = style.width === '0' || style.width === '0px';
  const zeroH = style.height === '0' || style.height === '0px';
  if ((clipsX && zeroW) || (clipsY && zeroH)) return true;
  return false;
}

export function isStoreElementVisible(el: Element, options?: VisibilityOptions): boolean {
  if (isInsideTemplateFragment(el)) return false;
  const allowAriaHidden = options?.allowAriaHidden === true;
  const win = el.ownerDocument?.defaultView ?? null;
  let node: Element | null = el;
  let prev: Element | null = null;
  let depth = 0;

  while (node && depth++ < 128) {
    const tag = node.tagName.toUpperCase();
    if (node.hasAttribute('hidden') || node.hasAttribute('inert') || tag === 'TEMPLATE') return false;
    if (!allowAriaHidden && node.getAttribute('aria-hidden') === 'true') return false;
    if (tag === 'DIALOG' && !node.hasAttribute('open')) return false;
    if (tag === 'DETAILS' && !node.hasAttribute('open')) {
      const inDirectSummary = prev !== null && prev.tagName.toUpperCase() === 'SUMMARY' && prev.parentElement === node;
      if (!inDirectSummary) return false;
    }
    const inline = (node as HTMLElement).style ?? null;
    if (isHiddenStyle(inline)) return false;
    if (win) {
      const computed = win.getComputedStyle(node);
      if (isHiddenStyle(computed)) return false;
    }
    prev = node;
    node = parentOrHost(node);
  }
  return true;
}
