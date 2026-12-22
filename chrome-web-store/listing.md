# Chrome Web Store listing

Paste these into the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), tab by tab. Steps: [docs/PUBLISHING.md](../docs/PUBLISHING.md#chrome-web-store). Name, short name, summary and version come from the package (`manifest/base.json`, `package.json`). Firefox's listing is [amo/listing.md](../amo/listing.md): when a feature changes, update both.

## Store listing

**Description**

```text
Transcopy copies the transcript YouTube shows for a video to your clipboard, so you can paste it into a document, a notes app, or an AI assistant.

HOW TO USE IT
1. Open a video on youtube.com.
2. Click the Transcopy button in the toolbar (or press Alt+Shift+T).
3. Paste.

If YouTube's transcript panel is closed, the extension opens it with YouTube's own "Show transcript" button and waits until the full transcript has loaded. By default the transcript comes under the video's title, URL, channel and publication date; untick "Include title, URL, channel and date" to copy the transcript alone. Tick "Include timestamps" to add [MM:SS] ([HH:MM:SS] for videos over an hour) before every line. Both choices are remembered.

WHAT IT COPIES
• The text YouTube displays in its transcript panel, in the language shown there. Nothing is translated, summarized or rewritten.
• One line per transcript segment, in the original order, including repeated lines. Chapter titles and screen-reader timestamp labels are left out.
• Nothing at all if the transcript is missing or does not finish loading: you get a clear message instead of a partial copy.

LIMITATIONS
• Works on youtube.com/watch video pages in Chrome for desktop. Not on Shorts, embedded players, or YouTube Music.
• Videos without captions have no transcript to copy.
• YouTube's current transcript panel has no language selector, so the copy is in the language YouTube shows in that panel.
• YouTube sometimes fails to load a transcript (for example while an ad is playing). Reloading the page usually helps.
• YouTube changes its pages from time to time. If copying stops working, please report it on GitHub.

PRIVACY
No data collection, no analytics, no accounts, and no remote code. The extension sends nothing anywhere and contacts no other service. It only reads the YouTube tab when you click its button, and the transcript goes straight to your clipboard. If the transcript panel is closed, it presses YouTube's own "Show transcript" button, and YouTube loads the transcript just as it would for you.

Free and open source under the MIT license: https://github.com/colluvio/transcopy

An independent Colluvio.org project. Not affiliated with, endorsed by, or sponsored by YouTube or Google.
```

| Field | Value |
|---|---|
| Category | Tools |
| Language | English |
| Store icon | `chrome-web-store/store-icon-128.png` (128×128 with 16 px transparent margin around 96×96 artwork) |
| Screenshots | `store/screenshots/screenshot-1.png`, `-2.png`, `-3.png` |
| Small promo tile | `chrome-web-store/promo-tile-440x280.png` |
| Marquee promo tile | none (optional) |
| Homepage URL | `https://github.com/colluvio/transcopy` |
| Support URL | `https://github.com/colluvio/transcopy/issues` |
| Mature content | No |

## Privacy

**Single purpose**

```text
Copy the transcript shown on the YouTube video page the user is viewing to their clipboard, as plain text or with timestamps.
```

**Permission justifications**

| Permission | Justification |
|---|---|
| `activeTab` | Inspect the current YouTube video tab only after the user clicks the toolbar button or presses the keyboard shortcut. |
| `scripting` | Inject the extension's local transcript-reading scripts into the active youtube.com/watch tab on click. Only files bundled inside the package are injected. |
| `clipboardWrite` | Copy the formatted transcript straight to the user's clipboard when the popup opens. |
| `storage` | Remember the user's two checkbox preferences ("Include timestamps" and "Include title, URL, channel and date") in local browser storage. |

**Remote code:** No, I am not using remote code.

**Data usage:** Leave all data-collection checkboxes unticked (the extension transmits nothing off the user's device and collects no user data), and tick the three certifications below them.

**Privacy policy URL:** `https://github.com/colluvio/transcopy/blob/main/PRIVACY.md`

## Distribution

Free, public, all regions.

## Test instructions

```text
No account is needed.
1. Open https://www.youtube.com/watch?v=0UPvLfZ6X3Q (or any public YouTube video with captions).
2. Click the Transcopy toolbar button (or press Alt+Shift+T). The popup opens YouTube's transcript panel if closed, reads the transcript, and copies it to the clipboard.
3. Paste into any text field to verify the video details header and transcript lines.
4. Tick "Include timestamps" to re-copy with [MM:SS] prefixes, or untick "Include title, URL, channel and date" to copy the transcript alone.
On non-video pages (such as youtube.com home) the popup tells the user to open a YouTube video page.
```
