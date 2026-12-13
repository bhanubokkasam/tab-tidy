// Shared chrome.* helpers used by the popup and the background worker.
import { matchRule, COLORS } from './logic.js';

const UNDO_MAX = 10;

// ---- undo stack (persisted so it survives the popup closing) ----

export async function pushUndo(entry) {
  const { undo = [] } = await chrome.storage.local.get('undo');
  await chrome.storage.local.set({ undo: [entry, ...undo].slice(0, UNDO_MAX) });
}

export async function peekUndo() {
  const { undo = [] } = await chrome.storage.local.get('undo');
  return undo[0] || null;
}

export async function popUndo() {
  const { undo = [] } = await chrome.storage.local.get('undo');
  if (!undo.length) return null;
  await chrome.storage.local.set({ undo: undo.slice(1) });
  return undo[0];
}

// items: [{tabId, group, color}] where group === null means leave ungrouped
async function regroup(items) {
  const byKey = new Map();
  for (const it of items) {
    if (it.group === null || it.group === undefined) continue;
    const key = `${it.group}|${it.color}`;
    if (!byKey.has(key)) byKey.set(key, { title: it.group, color: it.color, ids: [] });
    byKey.get(key).ids.push(it.tabId);
  }
  for (const g of byKey.values()) {
    const gid = await chrome.tabs.group({ tabIds: g.ids });
    await chrome.tabGroups.update(gid, { title: g.title, color: g.color || 'grey' });
  }
}

// entry kinds:
//   reopen  {tabs:[{url,index,pinned,group,color}]}  -> recreate closed tabs and their groups
//   regroup {tabs:[{id,group,color}]}                -> put tabs back into their previous groups
export async function runUndo(entry) {
  if (entry.kind === 'reopen') {
    const sorted = [...entry.tabs].sort((a, b) => a.index - b.index);
    const made = [];
    for (const t of sorted) {
      const nt = await chrome.tabs.create({ url: t.url, index: t.index, pinned: t.pinned, active: false });
      made.push({ tabId: nt.id, group: t.group, color: t.color });
    }
    await regroup(made);
    return;
  }
  if (entry.kind === 'regroup') {
    const alive = [];
    for (const t of entry.tabs) {
      try {
        await chrome.tabs.get(t.id);
        alive.push(t);
      } catch { /* tab gone */ }
    }
    if (!alive.length) return;
    try { await chrome.tabs.ungroup(alive.map((t) => t.id)); } catch { /* already ungrouped */ }
    await regroup(alive.map((t) => ({ tabId: t.id, group: t.group, color: t.color })));
  }
}

// ---- auto-group rules ----

export async function getRules() {
  const { rules = [] } = await chrome.storage.local.get('rules');
  return rules;
}

export function pickColor(rules) {
  return COLORS[rules.length % COLORS.length];
}

// Puts one tab into the group its rule names (creating the group if needed). Returns true if grouped.
export async function applyRulesToTab(tabId, rules) {
  let tab;
  try { tab = await chrome.tabs.get(tabId); } catch { return false; }
  if (tab.pinned || tab.groupId !== -1) return false;
  const rule = matchRule(tab.url || tab.pendingUrl || '', rules);
  if (!rule) return false;
  try {
    const existing = await chrome.tabGroups.query({ windowId: tab.windowId, title: rule.group });
    if (existing.length) {
      await chrome.tabs.group({ tabIds: [tabId], groupId: existing[0].id });
    } else {
      const gid = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId: tab.windowId } });
      await chrome.tabGroups.update(gid, { title: rule.group, color: rule.color || 'grey' });
    }
    return true;
  } catch {
    return false; // e.g. "Tabs cannot be edited right now" while the user is dragging
  }
}
