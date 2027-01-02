import { createRoot } from 'react-dom/client';
import { Icon } from '@/components/Icon';
import { PRODUCT_NAME } from '@/config/brand';
import { PRIVACY_URL, REPO_URL, SUPPORT } from '@/config/links';
import { createDefaults } from '@/core/storage';
import { useStorageValue } from '@/hooks/useStorageValue';
import './style.css';

const defaults = createDefaults();

function Welcome() {
  const [settings] = useStorageValue('settings', defaults.settings);
  const [enabled] = useStorageValue('enabled', defaults.enabled);
  const [login] = useStorageValue('loginState', defaults.loginState);
  const stores = (Object.keys(enabled) as Array<keyof typeof enabled>).filter(id => enabled[id]);
  const signedIn = stores.filter(id => login[id] === true).length;
  return (
    <main data-theme={settings.theme}>
      <section aria-labelledby="welcome-title">
        <div className="brand"><span><Icon name="gift" size={26} /></span>{PRODUCT_NAME}</div>
        <h1 id="welcome-title">Thanks for installing <strong>{PRODUCT_NAME}!</strong></h1>
        <p role="status">{stores.length ? `${stores.length} ${stores.length === 1 ? 'store' : 'stores'} enabled · ${signedIn} signed in` : 'Start by allowing the stores you use.'}</p>
        <ol>
          <li><b>Choose your stores</b>Select Allow all nine stores or enable individual stores. Approve site access in your browser.</li>
          <li><b>Check your sign-in</b>Select Open &amp; sign in under a store. Use your existing session or sign in there. Return here to see your status.</li>
          <li><b>Find your first game</b>Open Games and select Check now. Use Claim all for eligible offers or turn on Auto-claim for scheduled checks.</li>
        </ol>
        <p className="tip">Pin {PRODUCT_NAME} to your toolbar to reopen this panel. Some offers need your confirmation on the store.</p>
      </section>
      <iframe name="lootclaimer-setup" title="LootClaimer settings and games" src="/popup.html" width="400" height="600" />
      <footer>
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy</a>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
        {SUPPORT.enabled && <a className="donate" href={SUPPORT.bmcUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="heart" size={20} /> Donate via Buy Me a Coffee
        </a>}
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Welcome />);
