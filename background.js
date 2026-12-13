import { getRules, applyRulesToTab } from './lib/actions.js';

// Fires when a tab navigates to a new URL (including a new tab opened to a link).
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (!changeInfo.url) return;
  const rules = await getRules();
  if (rules.length) await applyRulesToTab(tabId, rules);
});
