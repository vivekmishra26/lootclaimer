import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  AUTHOR_GITHUB,
  AUTHOR_GITHUB_URL,
  BMC_URL,
  BMC_USERNAME,
  ISSUES_URL,
  MAX_ISSUE_URL_LENGTH,
  NEW_ISSUE_URL,
  RELEASES_URL,
  REPO_SLUG,
  REPO_URL,
  REPORT_FALLBACK_BODY,
  REPORT_PROBLEM_URL,
  SUPPORT,
  buildIssueUrl,
  buildProblemIssueUrl,
} from '@/config/links';

const root = process.cwd();

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel));
    else if (/\.(ts|tsx|js|mjs|json|html)$/.test(name)) out.push(rel);
  }
  return out;
}

describe('project facts', () => {
  it('uses the exact values from the project facts', () => {
    expect(AUTHOR_GITHUB).toBe('vivekmishra26');
    expect(AUTHOR_GITHUB_URL).toBe('https://github.com/vivekmishra26');
    expect(REPO_SLUG).toBe('lootclaimer');
    expect(REPO_URL).toBe('https://github.com/vivekmishra26/lootclaimer');
    expect(ISSUES_URL).toBe('https://github.com/vivekmishra26/lootclaimer/issues');
    expect(NEW_ISSUE_URL).toBe('https://github.com/vivekmishra26/lootclaimer/issues/new/choose');
    expect(RELEASES_URL).toBe('https://github.com/vivekmishra26/lootclaimer/releases');
    expect(BMC_USERNAME).toBe('vivek.mishra');
    expect(BMC_URL).toBe('https://buymeacoffee.com/vivek.mishra');
  });

  it('SUPPORT mirrors the facts', () => {
    expect(SUPPORT).toEqual({ enabled: true, bmcUrl: BMC_URL, githubUrl: REPO_URL, issuesUrl: ISSUES_URL });
  });

  it('tooling mirror scripts/lib/project-facts.mjs has the same facts', () => {
    const facts = readFileSync(join(root, 'scripts/lib/project-facts.mjs'), 'utf8');
    expect(facts).toContain(`AUTHOR_GITHUB = '${AUTHOR_GITHUB}'`);
    expect(facts).toContain(`REPO_SLUG = '${REPO_SLUG}'`);
    expect(facts).toContain(`BMC_USERNAME = '${BMC_USERNAME}'`);
    expect(facts).toContain('/new/choose');
    expect(facts).toContain('/releases');
    expect(facts).toContain("TARGET_VERSION = '1.1.0'");
  });
});

describe('links are not hardcoded outside config/links.ts', () => {
  it('github.com and buymeacoffee URLs appear only in config/links.ts', () => {
    const files = [
      ...walk('adapters'),
      ...walk('components'),
      ...walk('config'),
      ...walk('core'),
      ...walk('entrypoints'),
      ...walk('hooks'),
      'wxt.config.ts',
    ];
    const offenders: string[] = [];
    for (const rel of files) {
      if (rel === 'config/links.ts') continue;
      const text = readFileSync(join(root, rel), 'utf8');
      if (/github\.com\//i.test(text) || /buymeacoffee/i.test(text)) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});

describe('buildIssueUrl', () => {
  it('encodes template, title, body and labels', () => {
    const url = buildIssueUrl({
      template: 'problem-report',
      title: 'Problem & more',
      body: 'line 1\nline "2" = 100%',
      labels: ['problem-report', 'store:epic'],
    });
    expect(url.startsWith(`${REPO_URL}/issues/new?`)).toBe(true);
    const params = new URL(url).searchParams;
    expect(params.get('template')).toBe('problem-report.yml');
    expect(params.get('title')).toBe('Problem & more');
    expect(params.get('body')).toBe('line 1\nline "2" = 100%');
    expect(params.get('labels')).toBe('problem-report,store:epic');
  });

  it('keeps an explicit .yml template suffix and builds an empty URL without params', () => {
    expect(new URL(buildIssueUrl({ template: 'store-changed.yml' })).searchParams.get('template')).toBe('store-changed.yml');
    expect(buildIssueUrl({})).toBe(`${REPO_URL}/issues/new`);
  });

  it('REPORT_PROBLEM_URL opens the problem-report template', () => {
    const params = new URL(REPORT_PROBLEM_URL).searchParams;
    expect(params.get('template')).toBe('problem-report.yml');
    expect(params.get('labels')).toBe('problem-report');
  });
});

describe('buildProblemIssueUrl', () => {
  it('includes a short scrubbed report as the prefilled body', () => {
    const report = 'LootClaimer problem report\nVersion: 1.1.0\nhealth=ok';
    const url = buildProblemIssueUrl(report);
    expect(url.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
    expect(new URL(url).searchParams.get('body')).toBe(report);
    expect(new URL(url).searchParams.get('template')).toBe('problem-report.yml');
  });

  it('falls back to the paste-the-report text when the URL would be too long', () => {
    const huge = 'LootClaimer problem report\n' + 'x'.repeat(9000);
    const url = buildProblemIssueUrl(huge);
    expect(url.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
    const body = new URL(url).searchParams.get('body') ?? '';
    expect(body).toBe(REPORT_FALLBACK_BODY);
    expect(body).toContain('Copy problem report');
    expect(url).not.toContain('x'.repeat(100));
  });
});
