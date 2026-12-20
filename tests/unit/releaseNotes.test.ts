import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const script = join(root, 'scripts/extract-release-notes.mjs');

function run(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync('node', [script, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? 1, stdout: String(e.stdout ?? ''), stderr: String(e.stderr ?? '') };
  }
}

describe('release notes extractor', () => {
  it('extracts the 1.1.0 section from CHANGELOG.md for v1.1.0 and 1.1.0', () => {
    const a = run(['v1.1.0']);
    const b = run(['1.1.0']);
    expect(a.status).toBe(0);
    expect(b.status).toBe(0);
    expect(a.stdout).toBe(b.stdout);
    expect(a.stdout).toContain('### Added');
    expect(a.stdout).toContain('Brand assets');
    expect(a.stdout).not.toContain('## [1.0.0]');
    expect(a.stdout).not.toContain('## [Unreleased]');
  });

  it('extracts the 1.1.1 section and stops at the 1.1.0 heading', () => {
    const r = run(['v1.1.1']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Version bumped to 1.1.1');
    expect(r.stdout).not.toContain('## [1.1.0]');
    expect(r.stdout).not.toContain('Brand assets');
  });

  it('extracts the 1.0.0 section and stops at the next heading', () => {
    const r = run(['v1.0.0']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('First release');
    expect(r.stdout).toContain('itch.io');
    expect(r.stdout).not.toContain('## [1.1.0]');
  });

  it('fails with a clear message for a version that has no section', () => {
    const r = run(['v9.9.9']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('No CHANGELOG section for version 9.9.9');
  });

  it('requires an argument', () => {
    const r = run([]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('Usage:');
  });

  it('CHANGELOG.md has the expected top-level sections', () => {
    const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    for (const heading of ['## [Unreleased]', '## [1.1.1]', '## [1.1.0]', '## [1.0.0]']) {
      expect(changelog).toContain(heading);
    }
  });
});
