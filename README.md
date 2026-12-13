# Tab Tidy

Free, privacy-friendly Chrome extension to group tabs by site, auto-group with rules, close duplicates, clean up stale tabs, save sessions, and undo anything.

## Features

- **Group by site:** one click sorts open tabs into named, color-coded tab groups.
- **Auto-group rules:** `github.com` → "Code", and new tabs on that site (and its subdomains) join the group automatically.
- **Close duplicates:** keeps the tab you are using; pinned tabs are always kept.
- **Stale tab cleanup:** tabs not viewed in 3, 7, 14, or 30 days are saved as a session, then closed. Pinned, active, and audio tabs are never touched.
- **Search:** filter open tabs by title or address and jump to one.
- **Sessions:** save all tabs with their groups and restore them in a new window.
- **Undo:** every action can be undone (last 10 are remembered).

## Privacy

Everything runs on your device. No account, no ads, no analytics, no network requests. See [PRIVACY.md](PRIVACY.md).

Permissions: `tabs`, `tabGroups`, `storage`, `favicon`. The extension does not read page content.

## Install (from source)

1. Clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repo folder.

## Develop

```bash
npm test
```

Unit tests cover the pure logic in `lib/logic.js` (grouping, duplicates, rules, stale tabs, snapshots). Chrome-specific code lives in `lib/actions.js`, `background.js`, and `popup.js`.

## Known limits

- Undo reopens a closed tab as a fresh page, so back/forward history and scroll position are not restored.
- Auto-group rules fire when a tab navigates to a new URL, not continuously.
- Stale detection needs Chrome 121 or newer.

## Support

If Tab Tidy saves you time, you can [buy me a coffee](https://ko-fi.com/bhanubokkasam).

## License

[MIT](LICENSE)
