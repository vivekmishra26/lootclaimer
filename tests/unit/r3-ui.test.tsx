import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fakeBrowser } from 'wxt/testing';
import { Footer } from '@/components/Footer.tsx';
import { SupportPrompt } from '@/components/SupportPrompt.tsx';
import { HealthDialog } from '@/components/HealthDialog.tsx';
import { Settings } from '@/components/Settings.tsx';
import { DEFAULT_SUPPORT_PROMPT, SUPPORT_PROMPT_COOLDOWN_MS } from '@/core/supportPrompt';
import { createDefaults, type Settings as SettingsType } from '@/core/storage';
import { ADAPTERS } from '@/core/registry';
import { MAX_ISSUE_URL_LENGTH, REPORT_FALLBACK_BODY, REPO_URL, SUPPORT } from '@/config/links';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2026-12-20T12:00:00Z');
let roots: Root[] = [];

async function render(element: React.ReactElement): Promise<{ container: HTMLElement; root: Root }> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  roots.push(root);
  return { container, root };
}

beforeEach(() => {
  fakeBrowser.reset();
  for (const r of roots) act(() => r.unmount());
  roots = [];
  document.body.innerHTML = '';
  SUPPORT.enabled = true;
});

describe('Footer', () => {
  it('renders the four links with correct hrefs and safe rel attributes', async () => {
    const { container } = await render(<Footer />);
    const links = [...container.querySelectorAll('a')];
    const byLabel = (part: string) => links.find((a) => a.getAttribute('aria-label')?.includes(part) || a.textContent?.includes(part));
    const support = byLabel('Buy Me a Coffee');
    const github = byLabel('on GitHub');
    const report = byLabel('Report a problem');
    const star = byLabel('Star');
    expect(support?.getAttribute('href')).toBe(SUPPORT.bmcUrl);
    expect(report?.getAttribute('href')).toContain(`${REPO_URL}/issues/new?`);
    expect(github?.getAttribute('href')).toBe(REPO_URL);
    expect(star?.getAttribute('href')).toBe(REPO_URL);
    for (const a of [support, github, report, star]) {
      expect(a, 'link present').toBeTruthy();
      expect(a!.getAttribute('target')).toBe('_blank');
      expect(a!.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(container.querySelector('.footer-version')?.textContent).toMatch(/^v\d+\.\d+\.\d+$/);
  });

  it('hides the donation link when SUPPORT.enabled is false', async () => {
    SUPPORT.enabled = false;
    const { container } = await render(<Footer />);
    expect(container.textContent).not.toContain('Buy Me a Coffee');
    expect(container.querySelectorAll('a').length).toBe(3);
    expect(container.textContent).toContain('GitHub');
    expect(container.textContent).toContain('Report a problem');
    expect(container.textContent).toContain('Star on GitHub');
  });
});

describe('SupportPrompt card', () => {
  it('does not show for fewer than 5 claims or when support is disabled', async () => {
    const onUpdate = vi.fn();
    const a = await render(<SupportPrompt totalClaimed={4} prompt={DEFAULT_SUPPORT_PROMPT} now={NOW} onUpdate={onUpdate} />);
    expect(a.container.querySelector('.support-card')).toBeNull();
    const b = await render(
      <SupportPrompt supportEnabled={false} totalClaimed={10} prompt={DEFAULT_SUPPORT_PROMPT} now={NOW} onUpdate={onUpdate} />,
    );
    expect(b.container.querySelector('.support-card')).toBeNull();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('shows at 5 claims, records lastShownAt, and offers the three actions', async () => {
    const onUpdate = vi.fn();
    const { container } = await render(
      <SupportPrompt totalClaimed={5} prompt={DEFAULT_SUPPORT_PROMPT} now={NOW} onUpdate={onUpdate} />,
    );
    expect(container.querySelector('.support-card')).toBeTruthy();
    expect(onUpdate).toHaveBeenCalledWith({ ...DEFAULT_SUPPORT_PROMPT, lastShownAt: NOW });
    const buttons = [...container.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(buttons).toContain('Maybe later');
    expect(buttons).toContain("Don't show again");
    const coffee = container.querySelector('a');
    expect(coffee?.textContent?.trim()).toBe('Buy me a coffee');
    expect(coffee?.getAttribute('href')).toBe(SUPPORT.bmcUrl);
    expect(coffee?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('hides when dismissed or snoozed and stays hidden for the cooldown', async () => {
    const onUpdate = vi.fn();
    const a = await render(
      <SupportPrompt totalClaimed={9} prompt={{ ...DEFAULT_SUPPORT_PROMPT, dismissed: true }} now={NOW} onUpdate={onUpdate} />,
    );
    const b = await render(
      <SupportPrompt totalClaimed={9} prompt={{ ...DEFAULT_SUPPORT_PROMPT, snoozedUntil: NOW + 1 }} now={NOW} onUpdate={onUpdate} />,
    );
    const c = await render(
      <SupportPrompt totalClaimed={9} prompt={{ ...DEFAULT_SUPPORT_PROMPT, lastShownAt: NOW - 5 * 24 * 3600 * 1000 }} now={NOW} onUpdate={onUpdate} />,
    );
    expect(a.container.querySelector('.support-card')).toBeNull();
    expect(b.container.querySelector('.support-card')).toBeNull();
    expect(c.container.querySelector('.support-card')).toBeNull();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('Maybe later snoozes for 30 days and hides the card', async () => {
    const onUpdate = vi.fn();
    const { container } = await render(
      <SupportPrompt totalClaimed={7} prompt={DEFAULT_SUPPORT_PROMPT} now={NOW} onUpdate={onUpdate} />,
    );
    const later = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Maybe later')!;
    await act(async () => later.click());
    expect(onUpdate).toHaveBeenLastCalledWith({
      ...DEFAULT_SUPPORT_PROMPT,
      lastShownAt: NOW,
      snoozedUntil: NOW + SUPPORT_PROMPT_COOLDOWN_MS,
    });
    expect(container.querySelector('.support-card')).toBeNull();
  });

  it("Don't show again dismisses permanently", async () => {
    const onUpdate = vi.fn();
    const { container } = await render(
      <SupportPrompt totalClaimed={7} prompt={DEFAULT_SUPPORT_PROMPT} now={NOW} onUpdate={onUpdate} />,
    );
    const never = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === "Don't show again")!;
    await act(async () => never.click());
    expect(onUpdate).toHaveBeenLastCalledWith({
      ...DEFAULT_SUPPORT_PROMPT,
      lastShownAt: NOW,
      dismissed: true,
    });
    expect(container.querySelector('.support-card')).toBeNull();
  });
});

describe('HealthDialog report link', () => {
  it('has Copy problem report and a Report a problem link with the scrubbed report prefilled', async () => {
    const report = 'LootClaimer problem report\nVersion: 1.1.1\nhealth=ok';
    const { container } = await render(
      <HealthDialog
        adapters={ADAPTERS}
        health={{}}
        loginState={{}}
        listOnly={false}
        onClose={() => undefined}
        onRetry={() => undefined}
        onCopyReport={() => undefined}
        report={report}
      />,
    );
    expect(container.textContent).toContain('Copy problem report');
    const link = [...container.querySelectorAll('a')].find((a) => a.textContent?.includes('Report a problem'));
    expect(link).toBeTruthy();
    const href = link!.getAttribute('href')!;
    expect(href.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
    const params = new URL(href).searchParams;
    expect(params.get('template')).toBe('problem-report.yml');
    expect(params.get('body')).toBe(report);
    expect(link!.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('uses the fallback body for a very long report', async () => {
    const { container } = await render(
      <HealthDialog
        adapters={ADAPTERS}
        health={{}}
        loginState={{}}
        listOnly={false}
        onClose={() => undefined}
        onRetry={() => undefined}
        onCopyReport={() => undefined}
        report={'x'.repeat(9000)}
      />,
    );
    const link = [...container.querySelectorAll('a')].find((a) => a.textContent?.includes('Report a problem'))!;
    const href = link.getAttribute('href')!;
    expect(href.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
    expect(new URL(href).searchParams.get('body')).toBe(REPORT_FALLBACK_BODY);
  });
});

describe('Settings About section', () => {
  const settings: SettingsType = createDefaults(NOW).settings;
  const baseProps = {
    adapters: ADAPTERS,
    settings,
    enabled: {},
    loginState: {},
    onChangeSettings: () => undefined,
    onToggleStore: () => undefined,
    onToggleNotifications: () => undefined,
  };

  it('shows name, version, license, links and disclaimer', async () => {
    const { container } = await render(<Settings {...baseProps} />);
    const about = container.querySelector('.about')!;
    expect(about).toBeTruthy();
    expect(about.textContent).toContain('LootClaimer');
    expect(about.querySelector('.about-version')?.textContent).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(about.textContent).toContain('MIT License');
    const hrefs = [...about.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain(REPO_URL);
    expect(hrefs).toContain(`${REPO_URL}/issues`);
    expect(hrefs).toContain(`${REPO_URL}/releases`);
    expect(hrefs).toContain(`${REPO_URL}/blob/main/PRIVACY.md`);
    expect(hrefs).toContain(`${REPO_URL}/blob/main/CHANGELOG.md`);
    expect(about.textContent).toMatch(/not affiliated with any store/i);
    expect(about.textContent).toMatch(/Store requests go directly to those stores/i);
    for (const a of [...about.querySelectorAll('a')]) {
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });
});
