# MouthLife: Microsoft Store listing

Everything the Windows app's Store listing needs, in all ten listing languages, in Partner Center's
own CSV import format. Microsoft's rules for each piece, with the limits the check enforces, are in
[`RULES.md`](RULES.md).

## What is here

| Path | What it is |
|---|---|
| `listing.csv` | The import file. It is Partner Center's own export (`scripts/ms-store/template.csv`) with every language column filled in. The header, the Field, ID and Type columns and the row order are unchanged. It is UTF-8 with a byte order mark and CRLF line endings. Built by `scripts/ms-store-listing.mjs`. Never edit it by hand. |
| `text/<language>.json` | The words, one file per language: title, short description, description, 19 features, 7 search terms, 10 screenshot captions, trailer title, copyright, "developed by", and minimum and recommended hardware. `en-us.json` is the source text. The other nine were translated by a model (Gemini through `agy`) using the game's own glossary from `src/i18n/locales/`. Japanese is standard Japanese with kanji. |
| `screenshots/<language>/01-home.png` … `10-controls.png` | 10 desktop screenshots per language, 1920 x 1080 PNG, 100 in all. They show the game's own interface in that language. |
| `logos/box-1080x1080.png`, `logos/tile-300x300.png` | The app icon, for the 1:1 box art and the 300 x 300 Store logo. |
| `logos/poster-720x1080.png` | The 2:3 poster: Starlight Sparkle with the MouthLife name. |
| `promo/super-hero-1920x1080.png` | Super hero art: the finished prize tooth in its stardust. It has no words, no interface and no flags, and nothing important sits in the bottom third. It is needed for the trailer to play at the top of the listing. |
| `promo/promo-2400x1200.png` | The 2:1 promotional image: the same scene without words. |
| `promo/optional-358x358.png`, `optional-1000x800.png`, `optional-414x180.png` | The three optional promotional sizes the export still lists. |
| `trailer/thumbnail-1920x1080.png` | The trailer's thumbnail: Starlight Sparkle landing at Station Aurora, with the MouthLife name. |
| `RULES.md` | Microsoft's listing rules as read on 5 December 2026, with sources. |

**The trailer video is not in git.** It is about 300 MB at the 50 Mbps Microsoft asks for. The script
below builds it, and `--assemble` copies it into the import folder as `trailer/mouthlife-trailer.mp4`.
It runs about 49 seconds at 1920 x 1080, 30 fps, H.264 High with AAC-LC 48 kHz stereo. It shows the
game playing in English, in this order: Home, the 2-minute brush, guided floss, a city run (scrubbing,
floss and a Fluoride Surge), the Tokyo & Chicago fireworks finale, Station Aurora and the climb, and
Starlight Sparkle with the MouthLife name. There is no voice. The music is the game's own grand-finale
song (`finale_ending.m4a`; rights in [`docs/music/README.md`](../../docs/music/README.md)). One trailer
serves every language, so every language column names the same file, thumbnail and title (the title is
translated). It has no speech, so it needs no closed captions or audio description.

## Importing

1. Assemble the import folder (it holds the CSV and only the files it names) and check it:

   ```bash
   node scripts/ms-store-listing.mjs --assemble <dir> --trailer <path to mouthlife-trailer.mp4>
   ```

   This writes `<dir>/microsoft-store/` and then runs the check on it. The check must end with
   0 problems. Partner Center needs the root folder to be named `microsoft-store`, because every path
   in the CSV starts with that name.
2. In Partner Center, open the MouthLife submission, then **Store listings** and **Import listings**.
   Choose **Import folder** and pick the `microsoft-store` folder itself.
3. If Partner Center reports errors, it saves nothing: open **View errors**, fix the cause here, rebuild
   and import again. If the only complaints are about the three `OptionalPromo` rows (Microsoft's
   current pages no longer describe those sizes), clear those three cells in `scripts/ms-store-listing.mjs`
   (`ART`), rebuild and import again.
4. Check one or two languages in the listing preview: screenshots in order with captions, trailer at the
   top with its thumbnail, and features and search terms in place.

## Rebuilding

Every picture comes from the web build the Windows app wraps, played in a hidden, muted Chromium on the
Mac (Playwright 1.65.1, installed outside the repository; see the top of `scripts/ms-store/browser.mjs`).

```bash
npm run build:test                                         # the scripts stage screens through the test build's debug hook
PLAYWRIGHT_DIR=<playwright folder> node scripts/ms-store/capture.mjs   # screenshots (all languages, or --lang / --only)
PLAYWRIGHT_DIR=<playwright folder> node scripts/ms-store/art.mjs       # logos and promotional art
PLAYWRIGHT_DIR=<playwright folder> node scripts/ms-store/trailer.mjs --out <dir>   # trailer and thumbnail
node scripts/ms-store-listing.mjs                          # listing.csv from text/*.json
node scripts/ms-store-listing.mjs --check                  # layout, every limit, every file it names
```

Look at every picture after a capture, and watch the trailer. `npx vitest run tests/msStoreListing.test.ts`
checks that `listing.csv` is current and passes the check.

How the pictures are made, so nobody is surprised:

- A synthetic save sets the scene: three cities cleaned, the fourth open, 23 stamps and 340 ions. The
  test build's debug hook only stages screens, such as starting a stage or a finale. Everything on
  screen is the published game's.
- The browser reports the Windows app's own user agent, so the game picks its Windows defaults (Xbox
  button names). The Controls screenshot shows a connected Xbox controller supplied as a fixture, not a
  real pad.
- The pictures were drawn on a Mac, so the interface text is in the Mac's system font rather than
  Segoe UI. The layout is otherwise the same.

## What stays with the owner

- **The import and the submission** in Partner Center, and any answers Partner Center asks for there.
- Fields the CSV does not carry, typed in Partner Center:
  - Support contact: `https://github.com/jbrick2070/MouthLife/issues`
  - Privacy policy: `https://jbrick2070.github.io/MouthLife/privacy.html`
  - Website (optional): `https://jbrick2070.github.io/MouthLife/`
  - Category: Health & fitness
  - Age ratings questionnaire, pricing and markets
- **A native speaker's read** of the nine translated languages, if one is available. They were checked
  for every limit, and spot-read for Japanese, German and Traditional Chinese, but no native speaker
  has reviewed them.
- **Release notes** stay blank for the first submission.
