# Notes

How the app got to where it is, and why things are the way they are. Newest last.

## Backwards compatibility statement
*Checked on 2026-11-24 against commit 6f85a15; rechecked with the unplaced photos pool, the keep stubs, 64 pages (f24a406) and the photo's own aspect ratio (9adf490).*

**Older projects open unchanged in the current app.** Every project saved by an earlier version (f251da8, 8d5b411, cabebf8, 459557d), whether stored in the browser or saved as a `.zine` file, loads in the current app and lays out exactly as before.
- Test: each old `layout.js` was taken from git and given a sample project the way that version stored it. The sample covered a cover photo, framed and filled pictures, captions, text and blank pages, crops, the middle spread at 65:24, the wraparound cover (where that version had it), and 8 and 16 pages. Every page, the spread and wrap layouts, and the photo order matched the current `layout.js` exactly, with 0 differences.
- The IndexedDB store (`zine-maker` v1), the `.zine` format (`project.json` plus `photos/<id>`) and the project version (`v: 1`) have not changed since the first commit.
- Every preset name that was ever stored still exists. New fields (`count`, `dir`, `gap`, `fit`, `pics`, `wrapOn`, `wrapPreset`, `native`) have defaults, so old data simply doesn't have them.
- The unplaced photos pool added no stored field. On open, photos parked in `pics` beyond a page's count (possible from cabebf8 to 6f85a15) move to the pool; the pages look the same.

**Newer projects in an older copy of the app (forward compatibility): photos are safe, some settings are not.** An installed copy that hasn't updated yet, or an old checkout, may open a project made with newer features:
- It shows only the first picture on a page, and draws unknown frames such as 1:1 as portrait 4:3.
- It draws frames set to the photo's own ratio (`native`) at their chosen ratio, and keeps the field when it saves.
- It cuts a zine with more than 32 pages back to 32 when it saves. Such projects are stored at data level 3, so copies at level 2 warn first; older ones don't.
- In versions before 8d5b411, `normalizeSettings` drops `wrapOn`/`wrapPreset` when it saves.
- **No photo loss any more:** older versions delete photos they think are unused when you leave the editor. Saved data now has keep stubs that make every photo look used to all of them (see "Guard against older copies"). Tested with every old `gcPhotos` and with a7452b1 running in the browser.
- Any app from now on warns when it opens a project saved at a higher data level (`app`).
- Still bump `sw.js` `VERSION` on every release so installed copies update.

## Starting point (f251da8)
The first version was generated with Claude design. It already had the page editor, crop gestures, imposed sheets with creep, the piercing jig, the proof and sheets PDFs, `.zine` files, offline install and on-device storage.

## PDF export failing with some fonts (4816f8b)
Export crashed for Archivo 400, IBM Plex Mono and Space Grotesk. fontkit's `TTFGlyph._getCBox` read a glyph header even for empty glyphs and ran past the end of the font. We patched the vendored `fontkit.umd.min.js` to return an empty box, the way `_decode` already does. That's why fontkit must not be swapped for upstream.

## Middle spread split/join and the wraparound cover (8d5b411)
- The middle spread can be split into two pages and joined back from the page inspector. `setWide` moves the photo between the spread and the left page.
- New `wrap`: one picture across the back cover (left half) and front cover (right half), with the title on the front. `wideAt` and `layoutSpread(proj, opt, key)` handle both the spread and the wrap, in the editor, the sheet preview and both PDFs.

## Up to 3 pictures per page (cabebf8)
- Asked for: up to 3 pictures side by side or stacked on one page.
- Data: picture 1 keeps the page's own `photo`/`crop`/`preset` (so old data works), and pictures 2 and 3 live in `pics[]`. Pictures beyond `count` stay stored, so lowering and raising the count brings them back.
- Slot ids `'n:i'` let the existing photo picking, multi-photo fill, Earlier/Later and crop code work unchanged. Captions belong to the page, so they move only between first pictures.
- Iterations, all decided by the user:
  1. One frame for all pictures and a fixed gap. Changed to **a frame per picture** and **a gap slider per page** (0 to 3 cm, default 0.4).
  2. Added **Size**: "Same height/width" (`fit: 'match'`, pictures packed tightly at one height side by side or one width stacked) or "Equal space" (`fit: 'equal'`, the area inside the margins split equally).
- Layout rule when any picture fills: the page is split into equal parts. A filled picture takes its part of the trimmed page and runs into the bleed on outer edges, never across the spine. A framed picture sits in its part of the margin area, clipped so it stays out of a filled neighbour's part. The Size switch is hidden then, with a note.
- Checked: a single picture per page gives exactly the same geometry as before.

## Aspect ratios (459557d, 6f85a15)
- Landscape 65:24 was first only for spreads, and was made available on every picture. A portrait version was added first by mistake; the user meant landscape.
- Then 1:1 was added, and the frame choice was split into two menus: **Frame** (fill page / portrait / landscape) and **Aspect ratio**, hidden for fill page. Presets are now generated from `ORIENTS × RATIOS`, so a new ratio is one entry. Stored strings stayed the same, including the legacy `'1:2'`.
- Spread and wrap frames stay landscape-only (a portrait frame across the fold makes no sense).
- First browser-pane test: caught the inspector pushing an array into `replaceChildren` (rendered as text). Fixed with `kids.push.apply`.

## Unplaced photos pool
- Asked for: loading more photos than there are open frames, and keeping photos when a page's picture count is lowered. Planned in plan mode; decisions by the user:
  - Lowering the count moves the pictures that no longer fit into the pool. Raising it again gives empty frames.
  - Remove and Replace send the old photo to the pool. Photos leave only through an explicit Delete.
  - UI: tap-to-place thumbnails in the inspector, plus a Photos tab (overview, Add photos, Delete unplaced, tap a placed photo to jump to it).
- Design: the pool is implicit (photos nothing references), so the format didn't change and `.zine` files carry the pool for free. `gcPhotos` was removed. Photos on hidden pages stay referenced and show as "hidden" in the Photos tab.
- On desktop, pool thumbnails can be dragged onto a frame (`text/x-zine-photo`).
- Checked in Node (helpers, layout compatibility, PDFs skip unplaced photos) and in the browser pane: overflow on load, lowering and raising the count, Remove, Replace, tap and drag placement, reopening, `.zine` round trip, migration of parked pictures, Delete unplaced.

## Guard against older copies
- Problem: every version before the pool had `gcPhotos`, which deletes photos no slot references when you leave the editor. Since the pool, that is every unplaced photo. Older copies can't be changed, so the fix is in the data.
- All old `gcPhotos` count `pages[k].photo` for **any** key `k`, while everything else in old code reads pages by number. So saved data gets a stub page `'keep:<id>': {photo}` for each photo the oldest version (f251da8: only `pages[k].photo` and `spread.photo`) can't see: unplaced photos, pictures 2 and 3, and the wraparound picture.
- Stubs live only in stored data. `withKeep` adds them on save, `.zine` export and import; `stripKeep` removes them on open. `photoRefs` skips them too. On startup, `addKeep` adds stubs to projects stored before this change, without changing their date.
- Older copies keep the stubs when they save (they store the whole project), so the protection survives round trips.
- New field `app` (data level, 2) for the future: opening a project with a higher level shows "saved by a newer version" (it can't help copies older than this one).
- Checked: Node runs every old `gcPhotos` against saved data (without stubs they delete up to 6 of 11 test photos, with stubs none), old `layout.js` versions lay out the same with stubs, and the compatibility run still shows 0 differences. In the browser pane: startup adds stubs, the Photos tab ignores them, a7452b1 served from the same origin opened the zine and kept all photos (without stubs it deleted both unplaced ones), and the newer-version warning shows.

## Crop mark check
- All marks on every sheet, front and back, were checked in Node against the sheet geometry: corner marks on the trim lines, starting bleed + 0.1 cm (at least 0.3 cm) outside the trim, 0.8 cm long; fold marks at the spine; back marks an exact mirror of the front, so they line up after the short-edge flip; piercing jig marks on its own trim box. Tried with 4 to 64 pages, bleed 0 to 0.5 cm, creep, A2 to A4, filled spread and wraparound cover. All aligned, nothing changed.
- Extra horizontal marks next to the fold mark were considered and dropped: on the trim line they would sit on the bleed.

## Up to 64 pages (f24a406)
- Only `normalizeSettings` and the Pages slider capped it at 32. Imposition, creep, jig and paper choice already work for any multiple of 4.
- A level 2 copy would save a bigger zine as 32 pages, so `stored()` writes data level 3 only for projects with more than 32 pages; smaller ones stay at 2 and don't trigger the warning in older copies.
- Checked in Node: 48 and 64 pages build in both PDF modes, crop mark check passes, 4 to 32 pages lay out as before.

## Photo's own aspect ratio (9adf490)
- New field `native` on each framed picture (`pages[n]`, `pics[i]`, `spread`, `wrap`). When it's on and the frame has a photo, `frameRatio` uses the photo's `w / h` instead of the preset's ratio. The preset stays stored, so the inspector's "Use: Chosen ratio / Photo's ratio" switch flips between the two. Picking a ratio from the frame menus switches it off.
- `putPhoto` sets it when a photo goes into an empty frame (pick, drop, pool tap, filling the following empty frames, split/join). A two-page frame gets it only for a landscape photo, since a portrait one would be a narrow strip across the fold. Replacing a photo keeps the frame's setting. Earlier/Later moves `native` with the photo.
- No data level raise: older copies ignore the field and show the chosen ratio, and they keep it when they save.
- Checked in Node: old `layout.js` against the new one on 248 page and spread layouts (0 differences), native ratios in single, side by side, stacked, equal-space and fill-neighbour pages and on the spread, both PDF modes with native frames, crop mark check. The UI was not checked in the browser pane (not available in that session).

## Two-line layouts and 4 pictures
- Asked for: more ways to put several pictures on a page (one on top and two below, four in two rows), with the simplest possible interface.
- UI: the Pictures (1/2/3) and Arrange rows became one grid of 10 layout icons (`LAYOUTS` in `app.js`): one; two and three side by side or stacked; one on top/two below, two on top/one below, one left/two right, two left/one right; four in two rows. Size and Gap stay. Size reads "Fit together" for two-line layouts.
- Data: new page field `lines` (e.g. `[1, 2]`), only stored for two-line layouts. Each line runs along `dir`, the lines sit across it, pictures in reading order. `count` goes up to 4, `pics` holds pictures 2 to 4. `getPage` turns missing or inconsistent `lines` into `[count]`.
- Layout: "Equal space" (and any filled picture) splits each line into equal parts, the same rule as before applied per line. "Fit together" makes both lines the same length, with the pictures of one line sharing their size across it. Single lines still use the old code path.
- Compatibility: older copies ignore `lines` and show a 3-picture two-line page as one line; nothing is lost and they keep the field. Level 3 copies would move a 4th picture to the unplaced photos, so a project with a 4-picture page is stored at data level 4 (`DATA` is now 4) and they warn first.
- Checked in Node: old `layout.js` against the new one on 6536 random pages with 1 to 3 pictures (0 differences), the new layouts with framed, filled and mixed pictures, both PDF modes. In headless Chrome: the layout grid, switching layouts, selecting picture 4, data level 4 saved.

## Moving pages
- Asked for: moving whole pages to another position, with every spread staying the same. Decided by the user: the middle spread and the wraparound cover stay where they are and the other pages shift around them; both Earlier/Later buttons and a menu to pick the page number.
- `movablePages` (every page but the cover and the halves of two-page pictures) and `movePage(proj, a, b)` in `layout.js`: the pages between shift by one. The page's `kind` is written explicitly, since its default depends on the page number (text on 2, N-1 and N). Hidden pages beyond the page count and stored data on spread/wrap pages stay put.
- Inspector: a "Move page" row (◀, page menu, ▶) under Photo/Text/Blank. The selection follows the page and scrolls into view. The photo's Earlier/Later buttons were renamed "Photo earlier"/"Photo later" so the two don't get mixed up.
- No new stored field, no data level change.
- Checked in Node (spread and wrap pages stay, moving back restores the data) and in headless Chrome (menu, ◀, scroll, saved data).

## Fewer pictures keeps the photos (bug fix)
- Bug: going to a layout with fewer pictures dropped the last pictures even when an earlier frame was empty, so a photo went to the unplaced photos while an empty frame stayed.
- Fix: `packPics` in `layout.js`, called by `setCount` before the count drops, takes out only as many empty frames as the new count needs (last ones first) and closes up the rest in order, so `_ _ c` to 2 gives `_ c`. A picture moves whole: photo, crop, frame and `native`. Photos only go to the unplaced photos when there are more of them than the new count.
- Checked in Node: 4 to 3, 3 to 2 and 2 to 1 with gaps in every position, and nothing moves when there's no gap.

## Undo
- Asked for: undo. Undo ↶ and redo ↷ buttons in the editor header, plus Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y. Text fields keep their own undo for typing.
- `save()` calls `record()`: a step is a JSON snapshot of the project without `photos`, `updated` and `app`. Changes in one burst (700 ms: a crop drag, a slider, typing) are one step. Up to 100 steps per open zine, kept in memory only, cleared when another zine opens.
- Photos are left out of the snapshots, so undo never deletes or brings back a photo: a photo it takes out of a frame goes to the unplaced photos (e.g. undoing Choose photos). Deleting unplaced photos clears the history, since older steps may still point at them.
- Each step remembers the selection before and after, so undo and redo select the page that changed and scroll it into view. `fixSel` (taken out of `setS`) keeps the selection valid.
- Checked in headless Chrome: layout change, page move, caption, keyboard shortcuts, redo, a new change clearing redo, placing two photos and undoing it (they go to unplaced photos and stay stored), selection after undo and redo.

## Overview of all pages
- Asked for: a zoomed-out overview of all pages. A Large / Overview switch sits at the top of the Pages tab and stays there while scrolling.
- `drawPages` with `S.overview`: spreads in a wrapping grid, about 240px each (2 across on a phone), no crop gestures or placeholders. Tapping a page selects it, so the inspector (layouts, Move page, photos) works in the overview too. Switching views scrolls to the selected page.
- The choice lasts while the app is open; nothing is stored.
- Checked in headless Chrome at desktop and phone width: grid, selecting a page, back to Large at the selected page.

## Drag to reorder in the overview
- Asked for: dragging pages to reorder them in the overview. Pointer events, so it works with touch on the iPad (HTML drag and drop doesn't).
- A mouse drags once it moves 8px; a finger has to hold still for 350 ms first, so a swipe still scrolls. During a finger drag a non-passive `touchmove` handler stops the page from scrolling. Near the top or bottom edge the overview scrolls along.
- A copy of the page follows the pointer, the page under it is outlined, and dropping calls `movePage`, so the rules (cover and two-page pictures stay put), the selection, undo and the toast are the same as the Move page row. The click after a drop is ignored.
- A hint next to the switch: "Hold and drag a page to move it."
- Checked in headless Chrome with real mouse and touch input: mouse drag, hold-and-drag with touch, a quick swipe doesn't move, dropping on the spread or dragging the cover does nothing, undo. Not tried on a real iPad.

## Zine-wide gap
- Asked for: one gap setting for the whole zine, with each page able to set its own.
- New setting `s.gap` (0 to 3 cm, default 0.4): Picture gap under Page size in Settings. A page's `gap` is now an override: `pageDefaults` has `gap: null`, and `getPage` uses the page's own value if it has one (`ownGap`), else `s.gap`.
- Inspector: the Gap slider shows the page's current gap. Moving it gives the page its own gap; then a "Use the zine's gap" button deletes the override. Without one, a note says it follows Settings.
- Compatibility: old pages without `gap` used 0.4, the default `s.gap`, so they lay out as before; pages whose slider was moved keep their value as an override. Older copies drop `s.gap` when they save (`normalizeSettings`), so a zine with a gap other than 0.4 is stored at data level 5 (`DATA` is now 5) and level 4 copies warn first.
- Checked in Node: old `layout.js` against the new one on about 8800 random pages with 1 to 4 pictures and stored gaps (0 differences), global and page gaps, `normalizeSettings` clamping, both PDF modes.

## Font preview
- Asked for: a font preview next to the font selection. Body font and Title font in Settings each show "Aa Gg 123" in the chosen font to the right of the menu; the title sample follows Bold title. On phones only "Aa" shows, so the font name in the menu stays readable.
- `fontRow` wraps `selectRow`; `updateSamples` runs from `setS` and `drawSettings` (so undo too). It uses the same `zf-` web fonts as the pages. Nothing new is stored.
- Checked in headless Chrome: all 10 fonts in both rows, Bold title, undo, desktop and phone widths.

## Proportions preview
- Asked for: a small preview next to the general settings. Page size in Settings shows two facing sample pages beside the sliders (above them on phones): four pictures on the left, one on the right, a dashed line for the margin and a red edge for the bleed.
- `updateMini` builds a throwaway project from the current settings and draws it with `layoutPage` and `pageEl`, so it follows the real layout. It is scaled to fit a fixed box: it shows proportions, not absolute size, and the sliders don't jump. Runs from `setS` and `drawSettings`. Nothing new is stored.
- Checked in headless Chrome: extreme sizes, margins, gaps and bleed stay inside the box, undo, desktop and phone widths.

## How we work
- Each feature: change `layout.js` first and check the numbers in Node, then the UI in `app.js`, then make sure both PDF modes still build in Node. Since 6f85a15 the UI is also checked in the browser pane.
- Bump `sw.js` `VERSION` in every release commit (currently `zine-v20`).
- The user reviews, then asks to commit and push to `master`.
