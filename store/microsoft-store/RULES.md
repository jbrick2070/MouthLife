# Microsoft Store listing rules (as read on 5 December 2026)

Notes taken from Microsoft's own pages before building this folder. `scripts/ms-store-listing.mjs --check`
enforces every limit marked **(checked)**. Where two Microsoft pages disagree, the stricter number is used.

Sources (Microsoft Learn, MSIX app pages):

- Import and export Store listings: `learn.microsoft.com/windows/apps/publish/publish-your-app/msix/import-and-export-store-listings`
- Add and edit Store listing info: `.../msix/add-and-edit-store-listing-info`
- App screenshots, images, and trailers: `.../msix/screenshots-and-images`
- Add additional information (keywords, copyright, license terms, developed by): `.../msix/add-additional-information`

## The CSV file

- Start from Partner Center's own export (`Export listing`), UTF-8. Ours, exported from the MouthLife draft
  submission on 5 December 2026, is kept as `scripts/ms-store/template.csv`: UTF-8 with a byte order mark,
  CRLF line endings, no line break after the last row, 454 rows (the header, 429 field rows, 24 empty rows),
  14 columns: `Field,ID,Type (Type),default,zh-hans-cn,zh-hant-hk,zh-hant-tw,en-us,fr-fr,de-de,ja-jp,ko-kr,pt-br,es-es`.
  **(checked: header, row count, and every Field, ID and Type cell are byte-for-byte the export's)**
- Never change the **Field**, **ID** or **Type** columns, or the import is not processed. **(checked)**
- **default** column: shared text or assets for every language. A language cell left blank takes the
  default cell's value. We fill every language column on its own and leave **default** blank, so nothing
  is inherited by accident (the export's own `False` cells for `OverrideLogosForWin10` are kept as they are).
- Rows may be deleted to leave a field untouched, **except the trailer rows** (trailers, thumbnails,
  titles). We delete nothing: every row of the export stays, in its order.
- Blank **Text** cell: removes that text from the listing. Blank **image** cell: no effect (the old image
  stays). Blank **trailer** cell: removes that trailer from Partner Center.
- Save as UTF-8 (Excel: "CSV UTF-8 (Comma-delimited)"). Fields with commas, quotes or line breaks are
  quoted, with quotes doubled. **(checked: the file re-parses to the same cells)**
- Nothing is saved until the whole file imports without errors ("View errors" lists them).

## Asset paths

- Assets not yet in Partner Center are uploaded by **Import folder**: one folder holding the CSV (exactly
  one `.csv` file) and the assets, in the root or in subfolders.
- A cell gives the **full path including the root folder's name**: for a root folder `my_folder`, write
  `my_folder/screenshot1.png` or `my_folder/images/screenshot1.png`. Our root folder is named
  `microsoft-store`, so every path starts `microsoft-store/`. **(checked: every path starts with the
  folder's name, uses `/`, and names a file that exists with the right size and format)**
- After an import, the next export shows Partner Center URLs instead of paths; those URLs can be reused.

## Required fields

- Each listing language needs a **Description** and at least **one screenshot**. Languages without a
  package also need a **Title** naming one of the reserved names (ours: `MouthLife`). **(checked)**
- **What's new in this version** (`ReleaseNotes`): leave blank on the first submission. 1,500 characters
  otherwise. **(checked: blank)**

## Text limits

| Field (CSV) | Limit | Note |
| --- | --- | --- |
| Description | 10,000 characters, plain text | No HTML, code or URLs. **(checked, and no URLs)** |
| ReleaseNotes | 1,500 | Blank for a first submission. **(checked)** |
| Feature1-20 | 200 each, up to 20 | Shown as bullets: no bullets of our own. **(checked)** |
| ShortDescription | 1,000 (keep under 270: some views cut there) | **(checked: 270)** |
| ShortTitle | 50 | Xbox only; left blank. **(checked)** |
| SortTitle | 255 | Left blank. **(checked)** |
| VoiceTitle | 255 | Xbox voice; left blank. **(checked)** |
| DesktopScreenshotCaption* | 200 each | **(checked)** |
| SearchTerm1-7 (Keywords) | up to 7; 40 characters each (the brief's 30 used); 21 separate words in all | Not shown to customers; relevant only; no pricing words; no other products' names. **(checked: 30 and 21)** |
| CopyrightTrademarkInformation | 200 | **(checked)** |
| AdditionalLicenseTerms | 10,000, or one URL | Blank = Microsoft's Standard Application License Terms. Left blank. **(checked)** |
| DevStudio (Developed by) | 255 | **(checked)** |
| MinimumHardwareReq1-11, RecommendedHardwareReq1-11 | 200 each, up to 11 | Shown as bullets. **(checked)** |
| TrailerTitle* | 255 | **(checked)** |

## Images

| Field (CSV) | Size | Format and rules |
| --- | --- | --- |
| DesktopScreenshot1-10 | 1366 x 768 or larger (4K supported) | PNG, at most 50 MB each, up to 10 desktop screenshots (the export has 30 rows; we use at most 10). Keep key visuals in the top two-thirds; no added logos, icons or marketing text. Desktop screenshots also show on Surface Hub. **(checked: PNG, 1920 x 1080, at most 10, under 50 MB)** |
| StoreLogo720x1080 (2:3 poster) | 720 x 1080 or 1440 x 2160 | PNG, max 50 MB. Mainly for games; may carry the name (contrast 4.5:1); nothing key in the bottom third. **(checked)** |
| StoreLogo1080x1080 (1:1 box art) | 1080 x 1080 or 2160 x 2160 | PNG. Mainly for games. **(checked)** |
| StoreLogo300x300 (1:1 app tile icon) | 300 x 300 | PNG. Strongly recommended for apps; preferred over the package's icon. **(checked)** |
| StoreLogoOverride150x150, 71x71 | | Only with `OverrideLogosForWin10` True. Not used (package tiles stay). |
| PromoImage1920x1080 (16:9 super hero art) | 1920 x 1080 or 3840 x 2160 | PNG. **No title or other text**; nothing key in the bottom third; key detail in the centre; no app UI or device pictures; no flags, political or religious symbols. Needed for trailers to show at the top of the listing. **(checked: PNG and size; the art rules by eye)** |
| PromoImage2400x1200 (2:1) | 2400 x 1200 | PNG. Used only for the Holographic family; harmless otherwise. **(checked)** |
| Xbox images, Xbox/Mobile/Holographic screenshots | | Not used: MouthLife is offered on Windows desktop only. Left blank. **(checked: blank)** |
| OptionalPromo358x358, 1000x800, 414x180 | as named | Older optional promotional sizes; the current pages no longer describe them. PNG at exactly the named size. **(checked)** |

## Trailers

- Up to 15. Each needs a video file, a **thumbnail** (PNG, exactly 1920 x 1080) and a **title** (255).
  **(checked)**
- Video: MP4 or MOV, **1920 x 1080**, under 2 GB (60 s or less recommended); no age rating in the video.
  **(checked: MP4, 1920 x 1080, H.264, under 2 GB, 60 s or less)**
- MP4 details: H.264 (AVC1) High profile, progressive, 2 consecutive B-frames, closed GOP of half the
  frame rate, CABAC, 50 Mbps, 4:2:0; audio AAC-LC, stereo, 48 kHz, 384 kbps; MP4 with no edit lists and
  the moov atom first (fast start). Customers may hear no audio if the video codec is not AVC1.
  **(checked: codec, profile, pixel format, audio codec, channels and rate)**
- Key information in the centre (some layouts crop the top and bottom).
- `TrailerToPlayAtTopOfListing` names the trailer to play first; trailers show at the top only with a
  16:9 super hero art image.
- Closed captions: WebVTT (`.vtt`), under 50 MB. Audio descriptions: MP3, under 500 MB. Both optional.
  Our trailer has no speech (music only), so neither is supplied.
- One uploaded trailer can be reused in every language's listing.

## Store policy reminders that touch the text

- Keywords must be relevant, at most seven, no pricing words, no other products' names.
- Description: plain text; links belong in the support, privacy and website fields, not the text.
