import { buildRules, loadSettings, resolveRedirect } from './redirects';

async function syncRules() {
  const { enabled, redirects } = await loadSettings();
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules: enabled ? buildRules(redirects) : [],
  });
  await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  await chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
}

// Serialized so overlapping storage changes cannot add rules with duplicate IDs.
let pendingSync = Promise.resolve();
function scheduleSync() {
  pendingSync = pendingSync
    .then(syncRules)
    .catch((error: unknown) => console.error('Failed to apply redirect rules:', error));
}

async function redirectTab(tabId: number, url: string) {
  const rules = await chrome.declarativeNetRequest.getDynamicRules();
  const target = resolveRedirect(rules, url);
  if (target === null) return;
  // Regex entries can redirect into each other; following such a chain from here would reload the tab endlessly.
  if (resolveRedirect(rules, target) !== null) {
    console.warn(`Not redirecting ${url}: its target ${target} would be redirected again.`);
    return;
  }
  await chrome.tabs.update(tabId, { url: target });
}

chrome.runtime.onInstalled.addListener(scheduleSync);
chrome.runtime.onStartup.addListener(scheduleSync);
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'sync') scheduleSync();
});
// Single-page apps such as YouTube change the URL without a page load, which redirect rules cannot intercept.
chrome.tabs.onUpdated.addListener((tabId, { url }) => {
  if (url === undefined) return;
  redirectTab(tabId, url).catch((error: unknown) => console.error('Failed to redirect tab:', error));
});
