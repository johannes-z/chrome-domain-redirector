import { buildRules, loadSettings } from './redirects';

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

chrome.runtime.onInstalled.addListener(scheduleSync);
chrome.runtime.onStartup.addListener(scheduleSync);
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'sync') scheduleSync();
});
