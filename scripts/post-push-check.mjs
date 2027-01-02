// Post-push verifier for the maintainer. Uses only Node fetch. No tokens, no dependencies.
// Usage: npm run post-push            (or: node scripts/post-push-check.mjs)
//        node scripts/post-push-check.mjs --self-test
// Exit code 0 only when there is no FAIL. WARN lines do not fail the run.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTHOR_GITHUB,
  REPO_SLUG,
  REPO_URL,
  BMC_URL,
  PAGES_URL,
} from './lib/project-facts.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;

const RAW_BASE = `https://raw.githubusercontent.com/${AUTHOR_GITHUB}/${REPO_SLUG}/main`;
const API_BASE = `https://api.github.com/repos/${AUTHOR_GITHUB}/${REPO_SLUG}`;
const PRIVACY_URL = `${REPO_URL}/blob/main/PRIVACY.md`;

const API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'lootclaimer-post-push-check',
};

async function get(fetchImpl, url, headers = {}) {
  try {
    const res = await fetchImpl(url, { headers, redirect: 'follow' });
    return { ok: true, status: res.status, res };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Run all post-push checks against a fetch implementation. Returns { results, hasFail, hasWarn }. */
export async function runChecks(fetchImpl, version = VERSION) {
  const results = [];
  const add = (status, name, detail) => results.push({ status, name, detail });

  async function pageCheck(name, url, { warnOnly = false } = {}) {
    const r = await get(fetchImpl, url);
    if (!r.ok) {
      add(warnOnly ? 'WARN' : 'FAIL', name, `${url} could not be fetched (${r.error})`);
    } else if (r.status === 200) {
      add('PASS', name, `${url} returned 200`);
    } else {
      add(warnOnly ? 'WARN' : 'FAIL', name, `${url} returned ${r.status}`);
    }
  }

  await pageCheck('repository page', REPO_URL);
  await pageCheck('raw README.md on main', `${RAW_BASE}/README.md`);
  await pageCheck('raw LICENSE on main', `${RAW_BASE}/LICENSE`);
  await pageCheck('PRIVACY.md URL used in store listings', PRIVACY_URL);
  await pageCheck('releases page', `${REPO_URL}/releases`);

  // Check the requested tag, including prereleases.
  {
    const url = `${API_BASE}/releases/tags/v${version}`;
    const r = await get(fetchImpl, url, API_HEADERS);
    if (!r.ok) {
      add('FAIL', 'tagged release assets', `${url} could not be fetched (${r.error})`);
    } else if (r.status !== 200) {
      add('FAIL', 'tagged release assets', `${url} returned ${r.status}; push the tag first`);
    } else {
      let data;
      try {
        data = await r.res.json();
      } catch {
        data = null;
      }
      const assets = Array.isArray(data?.assets) ? data.assets.map((a) => a.name) : [];
      const needed = [
        `lootclaimer-${version}-chrome.zip`,
        `lootclaimer-${version}-firefox.zip`,
        `lootclaimer-${version}-sources.zip`,
        'SHA256SUMS.txt',
      ];
      const missing = needed.filter((name) => !assets.includes(name));
      if (missing.length === 0) {
        add('PASS', 'tagged release assets', `release ${data.tag_name ?? ''} lists ${needed.join(', ')}`.trim());
      } else {
        add('FAIL', 'tagged release assets', `missing: ${missing.join(', ')} (found: ${assets.join(', ') || 'none'})`);
      }
    }
  }

  // checks.yml workflow runs.
  {
    const url = `${API_BASE}/actions/workflows/checks.yml/runs?per_page=1`;
    const r = await get(fetchImpl, url, API_HEADERS);
    if (!r.ok) {
      add('FAIL', 'checks workflow run', `${url} could not be fetched (${r.error})`);
    } else if (r.status !== 200) {
      add('FAIL', 'checks workflow run', `${url} returned ${r.status}; check that Actions are enabled for the repository`);
    } else {
      let data;
      try {
        data = await r.res.json();
      } catch {
        data = null;
      }
      const run = Array.isArray(data?.workflow_runs) ? data.workflow_runs[0] : null;
      if (!run) {
        add('FAIL', 'checks workflow run', 'no runs found yet; wait for the first push to finish and run this again');
      } else if (run.status === 'completed' && run.conclusion === 'success') {
        add('PASS', 'checks workflow run', `latest run concluded success (${run.html_url ?? 'run ' + run.id})`);
      } else {
        add('FAIL', 'checks workflow run', `latest run is ${run.status} with conclusion ${run.conclusion}; see the Actions tab`);
      }
    }
  }

  await pageCheck('GitHub Pages site', PAGES_URL, { warnOnly: true });
  await pageCheck('Buy Me a Coffee page', BMC_URL, { warnOnly: true });

  return {
    results,
    hasFail: results.some((r) => r.status === 'FAIL'),
    hasWarn: results.some((r) => r.status === 'WARN'),
  };
}

function printResults({ results, hasFail, hasWarn }) {
  for (const r of results) console.log(`[post-push] ${r.status}  ${r.name}: ${r.detail}`);
  const fails = results.filter((r) => r.status === 'FAIL').length;
  const warns = results.filter((r) => r.status === 'WARN').length;
  const passes = results.filter((r) => r.status === 'PASS').length;
  console.log(`[post-push] summary: ${passes} PASS, ${warns} WARN, ${fails} FAIL`);
  if (hasFail) {
    console.log('[post-push] NOT READY: fix the FAIL lines above. See docs/POST_PUSH_CHECKS.md.');
  } else if (hasWarn) {
    console.log('[post-push] OK with warnings: the required checks passed. WARN lines are optional steps; see docs/POST_PUSH_CHECKS.md.');
  } else {
    console.log('[post-push] OK: all checks passed.');
  }
}

/** Mocked tests of the PASS/FAIL/WARN logic. No network is used. */
export async function selfTest() {
  const failures = [];
  const assert = (cond, label) => {
    if (!cond) failures.push(label);
  };

  const assetsAll = [
    `lootclaimer-${VERSION}-chrome.zip`,
    `lootclaimer-${VERSION}-firefox.zip`,
    `lootclaimer-${VERSION}-sources.zip`,
    'SHA256SUMS.txt',
  ];
  const baseResponses = () => ({
    [REPO_URL]: { status: 200 },
    [`${RAW_BASE}/README.md`]: { status: 200 },
    [`${RAW_BASE}/LICENSE`]: { status: 200 },
    [PRIVACY_URL]: { status: 200 },
    [`${REPO_URL}/releases`]: { status: 200 },
    [`${API_BASE}/releases/tags/v${VERSION}`]: {
      status: 200,
      json: { tag_name: `v${VERSION}`, assets: assetsAll.map((name) => ({ name })) },
    },
    [`${API_BASE}/actions/workflows/checks.yml/runs?per_page=1`]: {
      status: 200,
      json: { workflow_runs: [{ id: 1, status: 'completed', conclusion: 'success', html_url: 'https://github.com/run/1' }] },
    },
    [PAGES_URL]: { status: 200 },
    [BMC_URL]: { status: 200 },
  });
  const fetchFrom = (responses) => async (url) => {
    const r = responses[url];
    if (!r) throw new Error(`unexpected url ${url}`);
    return { status: r.status, json: async () => r.json };
  };
  const statusOf = (out, name) => out.results.find((r) => r.name === name)?.status;

  // 1. All good.
  {
    const out = await runChecks(fetchFrom(baseResponses()), VERSION);
    assert(!out.hasFail && !out.hasWarn, 'all-good should have no FAIL or WARN');
    assert(out.results.every((r) => r.status === 'PASS'), 'all-good should be all PASS');
    assert(out.results.length === 9, `all-good should run 9 checks, got ${out.results.length}`);
  }

  // 2. Repository 404 is a FAIL.
  {
    const res = baseResponses();
    res[REPO_URL] = { status: 404 };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail, 'repo 404 must be FAIL');
    assert(statusOf(out, 'repository page') === 'FAIL', 'repo page check must be FAIL on 404');
  }

  // 3. Missing release asset is a FAIL.
  {
    const res = baseResponses();
    res[`${API_BASE}/releases/tags/v${VERSION}`] = {
      status: 200,
      json: { tag_name: `v${VERSION}`, assets: assetsAll.filter((n) => !n.includes('firefox')).map((name) => ({ name })) },
    };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail, 'missing release asset must be FAIL');
    assert(statusOf(out, 'tagged release assets') === 'FAIL', 'tagged release assets must be FAIL');
    assert(out.results.find((r) => r.name === 'tagged release assets').detail.includes('firefox'), 'FAIL detail names the missing zip');
  }

  // 4. Latest checks run with failure conclusion is a FAIL.
  {
    const res = baseResponses();
    res[`${API_BASE}/actions/workflows/checks.yml/runs?per_page=1`] = {
      status: 200,
      json: { workflow_runs: [{ id: 2, status: 'completed', conclusion: 'failure' }] },
    };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail, 'failed checks workflow must be FAIL');
    assert(statusOf(out, 'checks workflow run') === 'FAIL', 'checks workflow run must be FAIL');
  }

  // 5. No checks runs yet is a FAIL.
  {
    const res = baseResponses();
    res[`${API_BASE}/actions/workflows/checks.yml/runs?per_page=1`] = { status: 200, json: { workflow_runs: [] } };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail && statusOf(out, 'checks workflow run') === 'FAIL', 'no workflow runs must be FAIL');
  }

  // 6. Actions API 403 is a FAIL with an Actions hint.
  {
    const res = baseResponses();
    res[`${API_BASE}/actions/workflows/checks.yml/runs?per_page=1`] = { status: 403 };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail && /Actions are enabled/.test(out.results.find((r) => r.name === 'checks workflow run').detail), '403 must mention Actions');
  }

  // 7. Pages 404 is a WARN, not a FAIL.
  {
    const res = baseResponses();
    res[PAGES_URL] = { status: 404 };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(!out.hasFail, 'Pages 404 must not be FAIL');
    assert(out.hasWarn && statusOf(out, 'GitHub Pages site') === 'WARN', 'Pages 404 must be WARN');
  }

  // 8. Buy Me a Coffee 404 is a WARN, not a FAIL.
  {
    const res = baseResponses();
    res[BMC_URL] = { status: 404 };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(!out.hasFail, 'BMC 404 must not be FAIL');
    assert(out.hasWarn && statusOf(out, 'Buy Me a Coffee page') === 'WARN', 'BMC 404 must be WARN');
  }

  // 9. Network error on a required page is a FAIL; on Pages it is a WARN.
  {
    const res = baseResponses();
    delete res[`${RAW_BASE}/LICENSE`];
    delete res[PAGES_URL];
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(statusOf(out, 'raw LICENSE on main') === 'FAIL', 'network error on LICENSE must be FAIL');
    assert(statusOf(out, 'GitHub Pages site') === 'WARN', 'network error on Pages must be WARN');
    assert(out.hasFail, 'network error on required check must set hasFail');
  }

  // 10. Release API 404 (tag not pushed) is a FAIL.
  {
    const res = baseResponses();
    res[`${API_BASE}/releases/tags/v${VERSION}`] = { status: 404 };
    const out = await runChecks(fetchFrom(res), VERSION);
    assert(out.hasFail && /push the tag/.test(out.results.find((r) => r.name === 'tagged release assets').detail), 'release 404 must mention pushing the tag');
  }

  if (failures.length > 0) {
    console.error(`[post-push --self-test] FAIL: ${failures.length} assertion(s)`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log('[post-push --self-test] OK: 10 scenarios passed (all PASS, repo 404, missing asset, failed workflow, no runs, Actions 403, Pages 404 WARN, BMC 404 WARN, network errors, release 404)');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) {
    await selfTest();
  } else {
    if (typeof fetch !== 'function') {
      console.error('[post-push] this Node version has no global fetch. Use Node 18 or newer.');
      process.exit(1);
    }
    const out = await runChecks(fetch, VERSION);
    printResults(out);
    process.exit(out.hasFail ? 1 : 0);
  }
}
