import { useEffect, useRef, useState } from 'react';
import { SUPPORT } from '@/config/links';
import {
  SUPPORT_PROMPT_COOLDOWN_MS,
  shouldShowSupportPrompt,
  type SupportPromptState,
} from '@/core/supportPrompt';
import { t } from '@/core/i18n';
import { Icon } from './Icon.tsx';

interface SupportPromptProps {
  supportEnabled?: boolean;
  totalClaimed: number;
  prompt: SupportPromptState;
  now?: number;
  onUpdate: (next: SupportPromptState) => void;
}

/**
 * Small dismissible support card. Never a modal, never injected into store pages.
 * Visibility rule lives in core/supportPrompt.ts so it can be tested on its own.
 */
export function SupportPrompt({
  supportEnabled = SUPPORT.enabled,
  totalClaimed,
  prompt,
  now = Date.now(),
  onUpdate,
}: SupportPromptProps) {
  const [visible, setVisible] = useState(false);
  const decided = useRef(false);

  useEffect(() => {
    if (decided.current) return;
    if (!shouldShowSupportPrompt({ supportEnabled, totalClaimed, prompt, now })) return;
    decided.current = true;
    setVisible(true);
    onUpdate({ ...prompt, lastShownAt: now });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supportEnabled, totalClaimed, prompt, now]);

  if (!visible || !supportEnabled) return null;

  const snooze = () => {
    setVisible(false);
    onUpdate({ ...prompt, lastShownAt: now, snoozedUntil: now + SUPPORT_PROMPT_COOLDOWN_MS });
  };
  const never = () => {
    setVisible(false);
    onUpdate({ ...prompt, lastShownAt: now, dismissed: true });
  };

  return (
    <aside className="support-card" aria-label="Support LootClaimer">
      <div className="support-head">
        <Icon name="heart" size={14} />
        <strong>{t('supportPromptTitle', 'LootClaimer saved you some games')}</strong>
      </div>
      <p className="support-body">{t('supportPromptBody', 'It is free and stays free. If you like it, you can buy me a coffee.')}</p>
      <div className="support-actions">
        <a
          className="btn btn-small btn-primary btn-coffee"
          href={SUPPORT.bmcUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="coffee" size={14} />
          {t('supportBuyCoffee', 'Buy me a coffee')}
        </a>
        <button type="button" className="btn btn-small" onClick={snooze}>
          {t('supportMaybeLater', 'Maybe later')}
        </button>
        <button type="button" className="btn btn-small btn-ghost" onClick={never}>
          {t('supportDontShowAgain', "Don't show again")}
        </button>
      </div>
    </aside>
  );
}
