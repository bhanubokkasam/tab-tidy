import test from 'node:test';
import assert from 'node:assert/strict';
import { domainOf, planGroups, findDuplicates, filterTabs, buildSession, sessionGroups } from '../lib/logic.js';

test('domainOf', () => {
  assert.equal(domainOf('https://www.github.com/a/b'), 'github.com');
  assert.equal(domainOf('https://docs.google.com/x'), 'google.com');
  assert.equal(domainOf('https://news.bbc.co.uk/x'), 'bbc.co.uk');
  assert.equal(domainOf('http://localhost:3000/'), 'localhost');
  assert.equal(domainOf('http://127.0.0.1:8080/'), '127.0.0.1');
  assert.equal(domainOf('chrome://extensions'), null);
  assert.equal(domainOf('garbage'), null);
});

test('planGroups groups 2+ ungrouped unpinned tabs, skips others', () => {
  const tabs = [
    { id: 1, url: 'https://github.com/a', groupId: -1 },
    { id: 2, url: 'https://gist.github.com/b', groupId: -1 },
    { id: 3, url: 'https://github.com/c', groupId: 5 },
    { id: 4, url: 'https://github.com/d', groupId: -1, pinned: true },
    { id: 5, url: 'https://example.com', groupId: -1 },
    { id: 6, url: 'chrome://settings', groupId: -1 },
    { id: 7, url: 'chrome://flags', groupId: -1 },
    { id: 8, url: 'https://a.com', groupId: -1 },
    { id: 9, url: 'https://a.com/x', groupId: -1 },
    { id: 10, url: 'https://a.com/y', groupId: -1 },
  ];
  const plans = planGroups(tabs);
  assert.deepEqual(plans.map((p) => [p.domain, p.tabIds]), [['a.com', [8, 9, 10]], ['github.com', [1, 2]]]);
  assert.notEqual(plans[0].color, plans[1].color);
});

test('findDuplicates ignores hash, keeps pinned > active > first, spares chrome://', () => {
  const tabs = [
    { id: 1, url: 'https://x.com/a#top' },
    { id: 2, url: 'https://x.com/a', active: true },
    { id: 3, url: 'https://x.com/a', pinned: true },
    { id: 4, url: 'https://x.com/b' },
    { id: 5, url: 'chrome://newtab' },
    { id: 6, url: 'chrome://newtab' },
  ];
  assert.deepEqual(findDuplicates(tabs).sort(), [1, 2]);
});

test('filterTabs matches all terms in title or url', () => {
  const tabs = [{ id: 1, title: 'Cats', url: 'https://a.com/x' }, { id: 2, title: 'Dogs', url: 'https://b.com/cats' }];
  assert.equal(filterTabs(tabs, 'cats').length, 2);
  assert.equal(filterTabs(tabs, 'cats b.com').length, 1);
  assert.equal(filterTabs(tabs, '  ').length, 2);
  assert.equal(filterTabs(tabs, 'zzz').length, 0);
});

test('session round trip keeps groups', () => {
  const tabs = [
    { url: 'https://a.com', title: 'A', groupId: 7 },
    { url: 'https://b.com', title: 'B', groupId: -1 },
    { url: 'https://c.com', title: 'C', groupId: 7 },
    { url: 'chrome://x', title: 'X', groupId: -1 },
  ];
  const s = buildSession('mine', tabs, { 7: { title: 'work', color: 'red' } }, 1000);
  assert.equal(s.tabs.length, 3);
  assert.deepEqual(sessionGroups(s), [{ title: 'work', color: 'red', indexes: [0, 2] }]);
});

import { hostOf, normalizeDomain, matchRule, findStale, snapshotTabs } from '../lib/logic.js';

test('normalizeDomain', () => {
  assert.equal(normalizeDomain(' https://www.GitHub.com/x?y '), 'github.com');
  assert.equal(normalizeDomain('docs.google.com:443'), 'docs.google.com');
  assert.equal(normalizeDomain(''), '');
});

test('matchRule: exact, subdomain, longest wins, no partial-name match', () => {
  const rules = [
    { domain: 'google.com', group: 'G' },
    { domain: 'docs.google.com', group: 'Docs' },
  ];
  assert.equal(matchRule('https://docs.google.com/d', rules).group, 'Docs');
  assert.equal(matchRule('https://mail.google.com', rules).group, 'G');
  assert.equal(matchRule('https://notgoogle.com', rules), null);
  assert.equal(matchRule('chrome://x', rules), null);
  assert.equal(hostOf('https://www.a.com/'), 'a.com');
});

test('findStale', () => {
  const now = 100 * 86400000;
  const old = now - 10 * 86400000;
  const tabs = [
    { id: 1, url: 'https://a.com', lastAccessed: old },
    { id: 2, url: 'https://b.com', lastAccessed: now - 86400000 },
    { id: 3, url: 'https://c.com', lastAccessed: old, pinned: true },
    { id: 4, url: 'https://d.com', lastAccessed: old, active: true },
    { id: 5, url: 'https://e.com', lastAccessed: old, audible: true },
    { id: 6, url: 'chrome://x', lastAccessed: old },
    { id: 7, url: 'https://f.com' },
  ];
  assert.deepEqual(findStale(tabs, 7, now).map((t) => t.id), [1]);
});

test('snapshotTabs keeps index, pinned, group', () => {
  const s = snapshotTabs(
    [{ url: 'https://a.com', title: 'A', index: 3, pinned: true, groupId: 2 }, { url: 'chrome://x', groupId: -1 }],
    { 2: { title: 'g', color: 'red' } }
  );
  assert.deepEqual(s, [{ url: 'https://a.com', title: 'A', index: 3, pinned: true, group: 'g', color: 'red' }]);
});
