import { defineConfig } from 'wxt';
import { CORE_HOST_PERMISSIONS } from './core/accessGroups.ts';
import { withOptionalHostAccess } from './core/manifest.ts';
import { REPO_URL } from './config/links.ts';

const GECKO_SETTINGS = {
  id: '{7c8a6e21-3d1f-4b60-9b2e-5f0d4c8a1e77}',
  strict_min_version: '140.0',
  data_collection_permissions: { required: ['none'] as Array<'none'> },
};

export default defineConfig({
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  alias: {
    '@': '.',
  },
  vite: () => ({
    plugins: [
      {
        name: 'lootclaimer-no-raw-html',
        enforce: 'pre',
        apply: 'build',
        transform(source, id) {
          if (!id.replaceAll('\\', '/').endsWith('/react-dom/cjs/react-dom-client.production.js')) return;
          // The popup only renders text and elements. Disable React's raw markup
          // escape hatch for both native and custom elements in shipped builds.
          const sink = '(domElement.innerHTML = key)';
          if (source.split(sink).length !== 3)
            this.error('Review React DOM raw HTML handling before building.');
          return source.replaceAll(sink, '(() => { throw Error("Raw HTML is disabled in LootClaimer") })()');
        },
      },
    ],
    build: { rolldownOptions: { output: { comments: { legal: true } } } },
  }),
  manifest: {
    default_locale: 'en',
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    homepage_url: REPO_URL,
    permissions: ['storage', 'tabs', 'scripting', 'alarms', 'declarativeNetRequestWithHostAccess'],
    optional_permissions: ['notifications'],
    host_permissions: [...CORE_HOST_PERMISSIONS],
    browser_specific_settings: {
      gecko: GECKO_SETTINGS,
      gecko_android: { strict_min_version: '142.0' },
    },
  },
  hooks: {
    'build:manifestGenerated': (_wxt, manifest) => {
      if (_wxt.config.browser !== 'firefox') {
        delete (manifest as Record<string, unknown>).browser_specific_settings;
      }
      const patched = withOptionalHostAccess(manifest as unknown as Record<string, unknown>);
      if ((manifest as { manifest_version?: number }).manifest_version === 2) {
        delete (manifest as Record<string, unknown>).host_permissions;
        delete (manifest as Record<string, unknown>).optional_host_permissions;
      }
      Object.assign(manifest, patched);
    },
  },
});
