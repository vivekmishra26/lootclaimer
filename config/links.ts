/**
 * Single source of truth for project links, the author identity and the support flag.
 * Mirrored into scripts/lib/project-facts.mjs for tooling. No other source file may hardcode these URLs.
 */

export const AUTHOR_GITHUB = 'vivekmishra26';
export const AUTHOR_GITHUB_URL = `https://github.com/${AUTHOR_GITHUB}`;
export const REPO_SLUG = 'lootclaimer';
export const REPO_URL = `${AUTHOR_GITHUB_URL}/${REPO_SLUG}`;
export const ISSUES_URL = `${REPO_URL}/issues`;
export const NEW_ISSUE_URL = `${ISSUES_URL}/new/choose`;
export const RELEASES_URL = `${REPO_URL}/releases`;
export const BMC_USERNAME = 'vivek.mishra';
export const BMC_URL = `https://buymeacoffee.com/${BMC_USERNAME}`;

export const PRIVACY_URL = `${REPO_URL}/blob/main/PRIVACY.md`;
export const CHANGELOG_URL = `${REPO_URL}/blob/main/CHANGELOG.md`;

/** Donation UI is controlled by this one flag. Set enabled to false to hide every donation element. */
export const SUPPORT: { enabled: boolean; bmcUrl: string; githubUrl: string; issuesUrl: string } = {
  enabled: true,
  bmcUrl: BMC_URL,
  githubUrl: REPO_URL,
  issuesUrl: ISSUES_URL,
};

export const MAX_ISSUE_URL_LENGTH = 6000;

export interface IssueUrlInput {
  /** Issue template file name without extension, for example "problem-report". */
  template?: string;
  title?: string;
  body?: string;
  labels?: string[];
}

/** Build a GitHub new-issue URL with query parameters. */
export function buildIssueUrl({ template, title, body, labels }: IssueUrlInput): string {
  const params = new URLSearchParams();
  if (template) params.set('template', /\.(yml|yaml|md)$/.test(template) ? template : `${template}.yml`);
  if (title) params.set('title', title);
  if (body) params.set('body', body);
  if (labels && labels.length > 0) params.set('labels', labels.join(','));
  const query = params.toString();
  return query ? `${REPO_URL}/issues/new?${query}` : `${REPO_URL}/issues/new`;
}

/** Link for the footer "Report a problem" item: opens the problem-report issue form. */
export const REPORT_PROBLEM_URL = buildIssueUrl({ template: 'problem-report', title: 'Problem report', labels: ['problem-report'] });

export const REPORT_FALLBACK_BODY =
  'The problem report is too long to prefill in a link. Open the extension popup, go to Health, press "Copy problem report", and paste it here.';

/**
 * Issue link with the already-scrubbed diagnostics as the prefilled body.
 * Falls back to a short "paste the copied report" body when the URL would exceed MAX_ISSUE_URL_LENGTH.
 */
export function buildProblemIssueUrl(report: string): string {
  const full = buildIssueUrl({
    template: 'problem-report',
    title: 'Problem report',
    labels: ['problem-report'],
    body: report,
  });
  if (full.length <= MAX_ISSUE_URL_LENGTH) return full;
  return buildIssueUrl({
    template: 'problem-report',
    title: 'Problem report',
    labels: ['problem-report'],
    body: REPORT_FALLBACK_BODY,
  });
}
