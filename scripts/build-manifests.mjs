import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));

/**
 * Generates a browser-specific Manifest V3 object for Firefox, Chrome, or Edge.
 * Applies strict least-privilege permissions and browser-specific sidebar/background conventions.
 */
export function createManifest(target) {
  const icons = {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  };

  const base = {
    manifest_version: 3,
    name: 'WordLens',
    version: pkg.version,
    description:
      'Lightweight English dictionary extension with online and offline WordNet definitions, configurable activation, and privacy-first design.',
    icons,
    action: {
      default_title: 'WordLens Dictionary',
      default_popup: 'popup.html',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
      },
    },
    options_ui: {
      page: 'options.html',
      open_in_tab: true,
    },
    permissions: ['activeTab', 'contextMenus', 'scripting', 'storage'],
    host_permissions: ['https://api.dictionaryapi.dev/*', 'https://freedictionaryapi.com/*'],
    content_scripts: [
      {
        matches: ['http://*/*', 'https://*/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    commands: {
      'define-selection': {
        suggested_key: {
          default: 'Alt+Shift+D',
          mac: 'Alt+Shift+D',
        },
        description: 'Define selected English word or phrase with WordLens',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self';",
    },
  };

  if (target === 'firefox') {
    return {
      ...base,
      background: {
        scripts: ['background.js'],
      },
      sidebar_action: {
        default_title: 'WordLens',
        default_panel: 'sidebar.html',
        default_icon: {
          16: 'icons/icon-16.png',
          32: 'icons/icon-32.png',
        },
      },
      browser_specific_settings: {
        gecko: {
          id: 'wordlens@wordlens.dev',
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
      },
    };
  }

  if (target === 'chrome' || target === 'edge') {
    return {
      ...base,
      permissions: [...base.permissions, 'sidePanel'],
      background: {
        service_worker: 'background.js',
      },
      side_panel: {
        default_path: 'sidebar.html',
      },
      minimum_chrome_version: '116',
    };
  }

  throw new Error(`Unsupported browser target: ${target}`);
}
