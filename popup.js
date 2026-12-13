import {
  planGroups, findDuplicates, filterTabs, buildSession, sessionGroups,
  findStale, snapshotTabs, normalizeDomain,
} from './lib/logic.js';
import { pushUndo, peekUndo, popUndo, runUndo, getRules, pickColor, applyRulesToTab } from './lib/actions.js';

const COFFEE_URL = 'https://ko-fi.com/bhanubokkasam';

const $ = (id) => document.getElementById(id);
const COLOR_HEX = {
  grey: '#9aa0a6', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038',
  pink: '#d01884', purple: '#9334e6', cyan: '#12b5cb', orange: '#fa7b17',
};

let tabs = [];
let groups = {};

function say(msg) { $('status').textContent = msg; }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function load() {
  tabs = await chrome.tabs.query({ currentWindow: true });
  const gs = await chrome.tabGroups.query({ windowId: chrome.windows.WINDOW_ID_CURRENT });
  groups = Object.fromEntries(gs.map((g) => [g.id, g]));
  $('count').textContent = plural(tabs.length, 'tab');
  renderTabs();
  renderStaleInfo();
  await Promise.all([renderSessions(), renderRules(), renderUndo()]);
}

async function renderUndo() {
  const top = await peekUndo();
  $('undo').hidden = !top;
  if (top) $('undo').title = `Undo: ${top.label}`;
}

function favicon(t) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', t.url || '');
  u.searchParams.set('size', '16');
  return u.toString();
}

function renderTabs() {
  const list = $('tabs');
  list.replaceChildren();
  const shown = filterTabs(tabs, $('search').value);
  if (!shown.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No matching tabs.';
    list.append(li);
    return;
  }
  for (const t of shown) {
    const li = document.createElement('li');
    li.tabIndex = 0;
    const g = groups[t.groupId];
    if (g) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = COLOR_HEX[g.color] || COLOR_HEX.grey;
      dot.title = g.title || 'group';
      li.append(dot);
    }
    const img = document.createElement('img');
    if (t.url) img.src = favicon(t);
    img.alt = '';
    const title = document.createElement('span');
    title.className = 't';
    title.textContent = t.title || t.url;
    title.title = t.url || '';
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Close tab');
    x.addEventListener('click', async (e) => {
      e.stopPropagation();
      const snap = snapshotTabs([t], groups);
      if (snap.length) await pushUndo({ label: `closed "${(t.title || t.url).slice(0, 30)}"`, kind: 'reopen', tabs: snap });
      await chrome.tabs.remove(t.id);
      say('Closed tab.');
      await load();
    });
    li.append(img, title, x);
    const go = async () => {
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
      window.close();
    };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    list.append(li);
  }
}

function staleTabs() { return findStale(tabs, Number($('stale-days').value)); }

function renderStaleInfo() {
  const n = staleTabs().length;
  $('stale-info').textContent = n
    ? `${plural(n, 'tab')} not viewed in ${$('stale-days').value}+ days. Saved as a session, then closed.`
    : 'No stale tabs. Pinned, active and audio tabs are never touched.';
  $('stale-go').disabled = !n;
}

async function renderSessions() {
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  const list = $('sessions');
  list.replaceChildren();
  if (!sessions.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No saved sessions yet.';
    list.append(li);
    return;
  }
  for (const s of sessions) {
    const li = document.createElement('li');
    li.tabIndex = 0;
    const title = document.createElement('span');
    title.className = 't';
    title.textContent = `${s.name} (${s.tabs.length})`;
    title.title = 'Click to restore in a new window';
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.setAttribute('aria-label', 'Delete session');
    x.addEventListener('click', async (e) => {
      e.stopPropagation();
      await chrome.storage.local.set({ sessions: sessions.filter((o) => o.id !== s.id) });
      await renderSessions();
    });
    li.append(title, x);
    const restore = () => restoreSession(s);
    li.addEventListener('click', restore);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') restore(); });
    list.append(li);
  }
}

async function restoreSession(s) {
  const urls = s.tabs.map((t) => t.url);
  const win = await chrome.windows.create({ url: urls });
  const ids = win.tabs.map((t) => t.id);
  for (const g of sessionGroups(s)) {
    const tabIds = g.indexes.map((i) => ids[i]).filter((id) => id !== undefined);
    if (!tabIds.length) continue;
    const gid = await chrome.tabs.group({ tabIds, createProperties: { windowId: win.id } });
    await chrome.tabGroups.update(gid, { title: g.title, color: g.color || 'grey' });
  }
}

async function renderRules() {
  const rules = await getRules();
  const list = $('rules');
  list.replaceChildren();
  for (const r of rules) {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = COLOR_HEX[r.color] || COLOR_HEX.grey;
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = `${r.domain} → ${r.group}`;
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.setAttribute('aria-label', `Delete rule for ${r.domain}`);
    x.addEventListener('click', async () => {
      await chrome.storage.local.set({ rules: rules.filter((o) => o.id !== r.id) });
      await renderRules();
    });
    li.append(dot, t, x);
    list.append(li);
  }
}

$('search').addEventListener('input', renderTabs);
$('stale-days').addEventListener('change', renderStaleInfo);

$('group').addEventListener('click', async () => {
  const plans = planGroups(tabs);
  if (!plans.length) return say('Nothing to group: no site has 2+ ungrouped tabs.');
  const affected = plans.flatMap((p) => p.tabIds).map((id) => ({ id, group: null, color: null }));
  for (const p of plans) {
    const gid = await chrome.tabs.group({ tabIds: p.tabIds });
    await chrome.tabGroups.update(gid, { title: p.domain, color: p.color });
  }
  await pushUndo({ label: 'grouped by site', kind: 'regroup', tabs: affected });
  say(`Made ${plural(plans.length, 'group')}.`);
  await load();
});

$('ungroup').addEventListener('click', async () => {
  const grouped = tabs.filter((t) => t.groupId !== -1);
  if (!grouped.length) return say('No groups to remove.');
  const before = grouped.map((t) => ({ id: t.id, group: groups[t.groupId]?.title || '', color: groups[t.groupId]?.color || 'grey' }));
  await chrome.tabs.ungroup(grouped.map((t) => t.id));
  await pushUndo({ label: 'ungrouped all', kind: 'regroup', tabs: before });
  say(`Ungrouped ${plural(grouped.length, 'tab')}.`);
  await load();
});

$('dedupe').addEventListener('click', async () => {
  const ids = findDuplicates(tabs);
  if (!ids.length) return say('No duplicate tabs.');
  const closing = tabs.filter((t) => ids.includes(t.id));
  await pushUndo({ label: `closed ${plural(ids.length, 'duplicate')}`, kind: 'reopen', tabs: snapshotTabs(closing, groups) });
  await chrome.tabs.remove(ids);
  say(`Closed ${plural(ids.length, 'duplicate')}.`);
  await load();
});

$('stale-go').addEventListener('click', async () => {
  const stale = staleTabs();
  if (!stale.length) return;
  const days = $('stale-days').value;
  const date = new Date().toISOString().slice(0, 10);
  const session = buildSession(`Stale tabs ${date} (${days}+ days)`, stale, groups);
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  await chrome.storage.local.set({ sessions: [session, ...sessions] });
  await pushUndo({ label: `closed ${plural(stale.length, 'stale tab')}`, kind: 'reopen', tabs: snapshotTabs(stale, groups) });
  await chrome.tabs.remove(stale.map((t) => t.id));
  say(`Saved and closed ${plural(stale.length, 'stale tab')}.`);
  await load();
});

$('rule-add').addEventListener('click', async () => {
  const domain = normalizeDomain($('rule-domain').value);
  const group = $('rule-group').value.trim();
  if (!domain || !domain.includes('.') && domain !== 'localhost') return say('Enter a site like github.com.');
  if (!group) return say('Enter a group name.');
  const rules = await getRules();
  const rest = rules.filter((r) => r.domain !== domain);
  const existing = rules.find((r) => r.group === group);
  const color = existing ? existing.color : pickColor(rest);
  await chrome.storage.local.set({ rules: [...rest, { id: String(Date.now()), domain, group, color }] });
  $('rule-domain').value = '';
  $('rule-group').value = '';
  say(`Rule added: ${domain} → ${group}.`);
  await renderRules();
});

$('rules-apply').addEventListener('click', async () => {
  const rules = await getRules();
  if (!rules.length) return say('Add a rule first.');
  const affected = [];
  for (const t of tabs) {
    if (await applyRulesToTab(t.id, rules)) affected.push({ id: t.id, group: null, color: null });
  }
  if (!affected.length) return say('No ungrouped tabs match your rules.');
  await pushUndo({ label: 'applied rules', kind: 'regroup', tabs: affected });
  say(`Grouped ${plural(affected.length, 'tab')}.`);
  await load();
});

$('undo').addEventListener('click', async () => {
  const entry = await popUndo();
  if (!entry) return;
  await runUndo(entry);
  say(`Undid: ${entry.label}.`);
  await load();
});

$('save').addEventListener('click', async () => {
  const session = buildSession($('session-name').value.trim(), tabs, groups);
  if (!session.tabs.length) return say('No web tabs to save.');
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  await chrome.storage.local.set({ sessions: [session, ...sessions] });
  $('session-name').value = '';
  say(`Saved ${plural(session.tabs.length, 'tab')}.`);
  await renderSessions();
});

$('coffee').href = COFFEE_URL;
load();
