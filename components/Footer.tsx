import { PRODUCT_NAME } from '@/config/brand';
import { REPORT_PROBLEM_URL, REPO_URL, SUPPORT } from '@/config/links';
import { manifestVersion } from '@/core/version';
import { t } from '@/core/i18n';
import { Icon } from './Icon.tsx';

export function Footer() {
  const version = manifestVersion();
  return (
    <footer className="footer" aria-label="About and links">
      <div className="footer-links">
        {SUPPORT.enabled ? (
          <a
            className="footer-link footer-support"
            href={SUPPORT.bmcUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Support ${PRODUCT_NAME} on Buy Me a Coffee`}
          >
            <Icon name="coffee" size={14} />
            <span className="footer-text">{t('footerSupportShort', 'Buy Me a Coffee')}</span>
          </a>
        ) : null}
        <a
          className="footer-link"
          href={SUPPORT.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${PRODUCT_NAME} on GitHub`}
        >
          <Icon name="github" size={15} />
          <span className="sr-only">{t('footerGitHub', 'GitHub')}</span>
        </a>
        <a
          className="footer-link"
          href={REPORT_PROBLEM_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Report a problem with ${PRODUCT_NAME}`}
        >
          <Icon name="alert" size={15} />
          <span className="sr-only">{t('footerReportProblem', 'Report a problem')}</span>
        </a>
        <a
          className="footer-link"
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Star ${PRODUCT_NAME} on GitHub`}
        >
          <Icon name="star" size={15} />
          <span className="sr-only">{t('footerStarGitHub', 'Star on GitHub')}</span>
        </a>
      </div>
      <p className="footer-version">v{version}</p>
    </footer>
  );
}
