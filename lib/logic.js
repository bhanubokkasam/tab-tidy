// Pure functions: no chrome.* calls, so they can be unit tested in node.

export const COLORS = ['blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange', 'grey'];

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);

export function domainOf(url) {
  let host;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    host = u.hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host || /^[\d.]+$/.test(host) || host.includes(':')) return host || null; // IPs as-is
  const labels = host.replace(/^www\./, '').split('.');
  if (labels.length <= 2) return labels.join('.');
  const tld = labels[labels.length - 1];
  const sld = labels[labels.length - 2];
  const keep = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

// Returns [{domain, color, tabIds}] for domains with >= minSize ungrouped, unpinned tabs.
export function planGroups(tabs, minSize = 2) {
  const byDomain = new Map();
  for (const t of tabs) {
    if (t.pinned || (t.groupId !== undefined && t.groupId !== -1)) continue;
    const d = domainOf(t.url || t.pendingUrl || '');
    if (!d) continue;
    if (!byDomain.has(d)) byDomain.set(d, []);
    byDomain.get(d).push(t.id);
  }
  const plans = [];
  for (const [domain, tabIds] of byDomain) {
    if (tabIds.length >= minSize) plans.push({ domain, tabIds });
  }
  plans.sort((a, b) => b.tabIds.length - a.tabIds.length || a.domain.localeCompare(b.domain));
  return plans.map((p, i) => ({ ...p, color: COLORS[i % COLORS.length] }));
}

function dupKey(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.href;
  } catch {
    return url;
  }
}

// Returns ids of tabs to close. Keeps pinned, then active, then the first seen.
export function findDuplicates(tabs) {
  const ranked = [...tabs].sort(
    (a, b) => (b.pinned ? 2 : 0) + (b.active ? 1 : 0) - ((a.pinned ? 2 : 0) + (a.active ? 1 : 0))
  );
  const seen = new Set();
  const close = [];
  for (const t of ranked) {
    const url = t.url || t.pendingUrl;
    if (!url || !domainOf(url)) continue; // never touch chrome:// etc.
    const k = dupKey(url);
    if (seen.has(k)) close.push(t.id);
    else seen.add(k);
  }
  return close;
}

export function filterTabs(tabs, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return tabs;
  return tabs.filter((t) => {
    const hay = `${t.title || ''} ${t.url || ''}`.toLowerCase();
    return terms.every((w) => hay.includes(w));
  });
}

// Session helpers. groups: {groupId: {title, color}}
export function buildSession(name, tabs, groups, now = Date.now()) {
  return {
    id: String(now),
    name: name || new Date(now).toLocaleString(),
    savedAt: now,
    tabs: tabs
      .filter((t) => domainOf(t.url || ''))
      .map((t) => {
        const g = t.groupId !== -1 && groups[t.groupId];
        return { url: t.url, title: t.title || t.url, group: g ? g.title || '' : null, color: g ? g.color : null };
      }),
  };
}

// Returns [{title, color, indexes}] describing groups to rebuild after opening session.tabs in order.
export function sessionGroups(session) {
  const map = new Map();
  session.tabs.forEach((t, i) => {
    if (t.group === null) return;
    const key = `${t.group}|${t.color}`;
    if (!map.has(key)) map.set(key, { title: t.group, color: t.color, indexes: [] });
    map.get(key).indexes.push(i);
  });
  return [...map.values()];
}

// ---- rules, stale tabs, snapshots (for undo) ----

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function normalizeDomain(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#:]/)[0];
}

// A rule {domain, group, color} matches host === domain or any subdomain of it. Longest domain wins.
export function matchRule(url, rules) {
  const host = hostOf(url);
  if (!host) return null;
  let best = null;
  for (const r of rules || []) {
    const d = r.domain;
    if (!d) continue;
    if (host === d || host.endsWith('.' + d)) {
      if (!best || d.length > best.domain.length) best = r;
    }
  }
  return best;
}

// Tabs not viewed for `days`. Skips pinned, active, audible, non-web tabs and tabs with no lastAccessed.
export function findStale(tabs, days, now = Date.now()) {
  const cutoff = now - days * 86400000;
  return tabs.filter(
    (t) =>
      !t.pinned &&
      !t.active &&
      !t.audible &&
      typeof t.lastAccessed === 'number' &&
      t.lastAccessed < cutoff &&
      domainOf(t.url || '')
  );
}

// Enough info to reopen tabs and rebuild their groups. groups: {groupId: {title, color}}
export function snapshotTabs(tabs, groups) {
  return tabs
    .filter((t) => domainOf(t.url || ''))
    .map((t) => {
      const g = t.groupId !== -1 && groups[t.groupId];
      return {
        url: t.url,
        title: t.title || t.url,
        index: t.index,
        pinned: !!t.pinned,
        group: g ? g.title || '' : null,
        color: g ? g.color : null,
      };
    });
}
