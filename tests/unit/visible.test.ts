// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { isStoreElementVisible } from '@/core/visible';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('isStoreElementVisible', () => {
  it('hides standard hidden attributes, aria-hidden (by default), template, inert, and closed dialog', () => {
    document.body.innerHTML = `
      <div hidden><button id="h">H</button></div>
      <div inert><button id="i">I</button></div>
      <div aria-hidden="true"><button id="a">A</button></div>
      <dialog><button id="dc">D</button></dialog>
      <dialog open><button id="do">DO</button></dialog>
      <template><button id="t">T</button></template>
    `;
    expect(isStoreElementVisible(document.getElementById('h')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('i')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('a')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('a')!, { allowAriaHidden: true })).toBe(true);
    expect(isStoreElementVisible(document.getElementById('dc')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('do')!)).toBe(true);
    const tpl = document.querySelector('template')!;
    expect(isStoreElementVisible(tpl.content.querySelector('#t')!)).toBe(false);
  });

  it('keeps allowAriaHidden from bypassing hidden or display:none', () => {
    document.body.innerHTML = `
      <div hidden aria-hidden="true"><span id="x">-100%</span></div>
      <div style="display:none" aria-hidden="true"><span id="y">-100%</span></div>
    `;
    expect(isStoreElementVisible(document.getElementById('x')!, { allowAriaHidden: true })).toBe(false);
    expect(isStoreElementVisible(document.getElementById('y')!, { allowAriaHidden: true })).toBe(false);
  });

  it('hides content inside closed details except direct summary', () => {
    document.body.innerHTML = `
      <details><summary><span id="s">More</span></summary><button id="b">Claim</button></details>
      <details open><button id="bo">Claim</button></details>
    `;
    expect(isStoreElementVisible(document.getElementById('s')!)).toBe(true);
    expect(isStoreElementVisible(document.getElementById('b')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('bo')!)).toBe(true);
  });

  it('hides CSS-suppressed opacity, visibility, clip-path, scale(0), and zero-size overflow:hidden', () => {
    document.body.innerHTML = `
      <div style="opacity:0.001"><button id="op">Claim</button></div>
      <div style="opacity:0.5"><button id="ok">Claim</button></div>
      <div style="visibility:collapse"><button id="vc">Claim</button></div>
      <div style="clip-path:inset(100%)"><button id="cp">Claim</button></div>
      <div style="transform:scale(0)"><button id="sc">Claim</button></div>
      <div style="transform:scaleX(0)"><button id="sx">Claim</button></div>
      <div style="transform:matrix(0, 0, 0, 1, 0, 0)"><button id="mx">Claim</button></div>
      <div style="width:0px;height:0px;overflow:hidden"><button id="ov">Claim</button></div>
    `;
    expect(isStoreElementVisible(document.getElementById('op')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('ok')!)).toBe(true);
    expect(isStoreElementVisible(document.getElementById('vc')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('cp')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('sc')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('sx')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('mx')!)).toBe(false);
    expect(isStoreElementVisible(document.getElementById('ov')!)).toBe(false);
  });

  it('walks across shadow roots to check hidden hosts', () => {
    const host = document.createElement('div');
    host.style.display = 'none';
    const root = host.attachShadow({ mode: 'open' });
    const btn = document.createElement('button');
    root.append(btn);
    document.body.append(host);
    expect(isStoreElementVisible(btn)).toBe(false);
    host.style.display = 'block';
    expect(isStoreElementVisible(btn)).toBe(true);
  });

  it('checks inline styles safely on detached documents without defaultView', () => {
    const detached = document.implementation.createHTMLDocument('detached');
    detached.body.innerHTML = '<div style="display:none"><button id="d">Claim</button></div><button id="v">Ok</button>';
    expect(detached.defaultView).toBeNull();
    expect(isStoreElementVisible(detached.getElementById('d')!)).toBe(false);
    expect(isStoreElementVisible(detached.getElementById('v')!)).toBe(true);
  });
});
