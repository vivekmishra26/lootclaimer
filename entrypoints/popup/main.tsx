import { browser } from 'wxt/browser';
import { createRoot } from 'react-dom/client';
import { getValue } from '@/core/storage';
import App from './App.tsx';
import './style.css';
import './theme.css';

// Apply the saved preference before mounting any controls or dialogs.
async function mount() {
  const language=browser.i18n.getUILanguage();
  document.documentElement.lang=language;
  document.documentElement.dir=/^ar(?:-|$)/i.test(language)?'rtl':'ltr';
  const settings = await getValue('settings').catch(() => undefined);
  if (settings?.theme === 'dark' || settings?.theme === 'light') {
    document.documentElement.dataset.theme = settings.theme;
  }
  createRoot(document.getElementById('root')!).render(<App initialSettings={settings} />);
}
void mount();
