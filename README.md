# Mac's Yield Marker (Agronica)

Mobile web app (PWA) for estimating macadamia yield block by block, part of the **AgronicaWorld** toolbox by
Agronica Pty Ltd (Bundaberg / Alloway QLD).

**Live:** https://jonathanagronica.github.io/macs-yield-marker/

Built for **driving down the rows**: huge one-tap rating buttons with beep / vibration / colour-flash confirmation,
a GPS tree counter that prompts for a 1-5 estimate every 10 trees, and a heat map of each block. Data is exported as
KML / CSV, and uploads to AgronicaWorld for block heat mapping (queued offline, with matched/unmatched feedback).

**v4:** the Photo tab's **AI count** is live - a server-side OpenAI vision count from AgronicaWorld shown as a
second opinion beside the on-phone filters, with tap correction, cost notice and a per-phone counter. See
[AI count (v4)](#ai-count-v4).

## Features

- **Session start/stop** with GPS (`watchPosition`, track point every 2 s), block name, variety
  (A4, A16, A38, 741, 344, 246, 816, 842, 660, A203, MCT1, P, G, J, R, 47, Other), screen wake lock.
- **Primary screen = yield estimate.** Five full-width buttons: VERY HIGH / HIGH / MEDIUM / LOW / NIL (ratings 5..1),
  ~366 x 65 px each on a 390 x 844 phone. One tap saves a mark at the current GPS point with row, tree, heading.
- **Rows:** big - / + row control; *Auto row* (Menu) adds 1 when GPS sees a U-turn at the row end. Changing row resets the tree count.
- **Tree counting + 10-tree prompts:** trees = distance travelled along the row / tree spacing (default 4 m, set per
  block in Menu). Every N trees (default 10, Menu, 0 = off) the phone beeps + vibrates and shows five huge 1-5 buttons.
  One tap saves a mark with `treeFrom`, `treeTo`, `row`, `estimate`. **SKIP** (or ignore it: it closes after 25 s). GPS never stops.
  **TREE +1** is the manual override.
- **Skipped / missed segments** are saved with `interpolated: true`; their value is the inverse-distance-weighted
  average of real marks within ~80 m and is recomputed as new marks arrive, so the heat map has no gaps. Shown faded/dashed.
- **Count / bin weight** (secondary screen, built to grow): nut count or bin/bag weight in kg on a big one-hand keypad, saved at the GPS point.
- **Photo Count** (Photo tab, v3 filter bench): take/choose a photo (tagged with GPS, row, tree), shoot it live, or tap a
  thumbnail on the camera roll. Everything runs on-device in a canvas pipeline. The screen is a *filter bench*: **nine
  filter modes**, **ten live sliders**, **named presets**, and **three view tabs** (Original / Highlight / Compare with a
  swipe divider) with a live count badge on the photo.

  | Filter | How it decides a pixel is a nut |
  |---|---|
  | **Green husk** | hue window (soft-edged) x saturation x brightness x excess-green `(2g-r-b)`: yellow-green husk, not blue-green leaf |
  | **Brown** | orange-brown hue with moderate saturation, excluding near-black and blown-out highlights (mature/fallen nuts) |
  | **Shape** | brightness minus a wide local mean (top-hat): bright round blobs on a darker canopy, colour-blind |
  | **Sat + value** | requires *both* high saturation and high brightness (waxy husk) inside the husk hue window, so matte/dusty leaf and deep shade drop out |
  | **Hue band** | your own hue window from the Hue min/max sliders - the one to reach for when a block has a colour cast |
  | **LAB a/b** | CIE L\*a\*b\*: high b\* (yellow) and high L\* (light) pick the husk; a\* keeps green leaf and brown nut apart |
  | **ExG / blue** | excess-green `(2g-r-b)` and `(g-b)` ratios, so shiny leaves reflecting sky are rejected |
  | **Otsu auto** | Otsu threshold finds the nut/leaf break from this photo's own histogram; the threshold slider biases it either way |
  | **Edge / circle** | top-hat **plus a fast radial symmetry transform** (FRST votes along gradient directions per candidate radius), so a partly hidden nut that only shows an arc still scores |

  Sliders (all live): **Threshold, Hue min, Hue max, Saturation, Brightness, Min nut size, Max nut size, Roundness/fill,
  Smoothing, Only show best N**. Presets save the whole set per block/variety: four built in (**Green husk sunny**,
  **Green husk overcast**, **Brown fallen**, **Dense canopy**) plus any you save with a name (e.g. "Block 7 A16 sunny").
  Touching nuts are separated with a distance transform + non-maximum suppression; a centre-vs-ring contrast test rejects
  patches of self-similar leaf texture. Tap a circle to remove it, tap a nut to add one.

  Yield **estimate**: nuts in photo / (% of canopy in photo) = nuts per tree; x trees/ha (10 000 / (row spacing x tree
  spacing)) x nut-in-shell weight (default 7.5 g - calibrate by weighing 100 nuts from the block, or use the size
  calculator) = kg/tree, kg/ha and t/ha. Saved as a mark with `photoCount`, `estNutsPerTree`, `estKgHa`, `photoFilter`,
  `photoPreset` and a rating from t/ha (<0.5 = 1, 0.5-2 = 2, 2-3.5 = 3, 3.5-5 = 4, >=5 = 5). When the weight came from
  the size calculator the mark also keeps `nisG`, `nisDiameterMm`, the shell range, kernel weight and nuts/kg.

- **Nut size calculator (Agronica size-to-weight index).** **Size**, beside the NIS weight field, opens the calculator.
  Enter a mean nut diameter (14–32 mm), pick a WMO/AMS processor band (18–20, 20–22, 22–24, 24–26, 26+ mm), or enter a
  count or percent in each band. Weight is `weight_g = a × diameter³` at **10% moisture** (Australian payment basis),
  with the thin-to-thick shell range, nuts/kg and a kernel weight. The graph draws the 10% curve, the shell band, and
  optional 1.5% moisture and fresh curves, with a live dot on your diameter. Diameters outside 20–28 mm are marked as
  extrapolated. **Use weight** writes the grams into the NIS field and kg/tree, kg/ha and t/ha update straight away.
  Typing grams yourself still works. The index (`nut_size_weight_index.json`) ships in the app, is precached by the
  service worker, and works offline.

- **AI count (v4) - a second opinion next to the on-phone filters.** The **AI count** button sends the photo to the
  AgronicaWorld vision endpoint (`AI_COUNT_URL`, server-side OpenAI model - **no API key ever lives in this app**) and
  draws what the model found as violet circles on the same photo. See "AI count" below for the contract, cost and limits.

  **Performance:** the photo is decoded once, EXIF-corrected, and kept as a working copy of at most 1280 px on the long
  edge. While a slider moves, detection runs on a ~480 px preview copy, coalesced to **one pass per animation frame**
  with a generation counter so only the newest result is painted; ~200 ms after the last change one full-resolution pass
  replaces it. Taps are ignored while a pass is queued, so a tap can never land twice or race the detector.

  **Glitch fixes in v3** (the "a bit more glitchy" report): the camera stream is stopped on tab change, on
  `visibilitychange`, on `pagehide` and when the file picker opens (`track.stop()` + `srcObject = null`, no leaked
  tracks, auto-restart on return); permission denial and re-entry are handled with a clear message; EXIF orientation is
  applied via `createImageBitmap({imageOrientation:'from-image'})` so portrait phone photos are never sideways; the canvas
  backing store follows `devicePixelRatio`; double/rapid taps are de-duplicated by a per-point lockout and the
  one-tap-one-nut rule; stale async results are dropped by a generation counter; retakes release the previous
  `ImageBitmap`; the results panel and preset `<select>` are only rewritten when their content actually changes (no
  re-render loop, no layout shift); the photo/tabs/count block is sticky so sliders and the result are visible together.

- **Undo** last mark; **edit / delete** any mark (Summary list, or tap a dot on the map -> Edit).
- **Log t/ha:** the Mark tab opens on a slider from 0 to 10 t/ha in steps of 0.1 (it starts at 4.0). Slide it, press **LOG**, and the number on the slider is saved at the current GPS point on the block name in the Block field. The slider stays put between logs. Switch to **Rating 1-5** for the original one-tap buttons. A logged value is stored as `tHa` and is not derived from a 1-5 rating.
- **Yield map:** Esri World Imagery satellite tiles (vendored Leaflet) + dots.
  The **t/ha** view (the one the map opens on) is a heat map of logged `tHa` values and photo `estKgHa / 1000`, on a fixed scale from 0 t/ha (red) to 10 t/ha (green). 0, 0.5 and 1 are different colours. Above 10 uses the 10 colour. The legend is labelled 0-10 and lists the **average t/ha of each block** (the block name stored on the mark; a blank name is "No block"), plus all blocks together.
  A 1-5 rating, a 10-tree estimate, a bin weight and a raw nut count are left off this map. **8 m grid** swaps the heat for 8 m squares of the same marks. *Rating*, *Weight kg*, *Estimate* and *Count* stay as the other colour modes.
  Follow me, Fit, and *Save area offline*; viewed tiles are cached by the service worker.
- **Export** KML (per-placemark aabbggrr colours + full ExtendedData round-trip + GPS track) and CSV; Web Share API
  where available, otherwise a download. **Import / merge** KML or CSV from another person with de-duplication (by id,
  or same time/place/value).
- **Summary:** counts per rating, average rating, estimates (+ interpolated), counts, total and average weight, and average t/ha by block; per session or all.
- About Agronica page, **Macca the Yield Marker Helper** (offline FAQ), discreet cycling ad strip (`ads.json`, no pop-ups).
- Offline PWA: versioned cache, network-first app shell, auto-reload on update (deferred while GPS is running).

## CSV columns

`time, lat, lon, accuracy_m, block, variety, row, tree, tree_from, tree_to, rating, rating_1to5, estimate, count, weight_kg, heading, interpolated, photo_count, est_nuts_per_tree, est_kg_ha, session, id`, then the nut-size columns, then `t_ha`.

## AgronicaWorld upload payload

`upload.js` keeps a localStorage queue (survives offline/reloads), retries with exponential backoff (30 s doubling to
30 min, honouring `Retry-After`), and uses a random UUID `deviceId`. Upload is switched on by setting `INGEST_URL` and
`INGEST_KEY` in `config.js` (live: `https://170-64-148-102.sslip.io/api/yield/submit`).

`POST {INGEST_URL}` with header `X-Ingest-Key: <key>`, `Content-Type: application/json`. The body is **flat** - one
session per request, no nested `session` object:

```json
{
  "deviceId": "6f1c...-uuid", "appVersion": "v3", "sessionId": "s-lzx3k2", "submittedAt": "2026-11-04T00:30:00.000Z",
  "farm": "optional", "block": "optional", "variety": "optional", "contact": { "name": "optional", "email": "optional" },
  "marks": [
    { "id": "y...", "t": "2026-11-04T00:12:03.000Z", "lat": -24.98, "lon": 152.38, "acc": 3.2, "row": "12",
      "rating": 4, "binWeightKg": 412.5, "heading": 91,
      "treeFrom": 11, "treeTo": 20, "estimate": 4, "interpolated": true,
      "photoCount": 37, "estNutsPerTree": 370, "estKgHa": 868 }
  ],
  "track": [ { "lat": -24.98, "lon": 152.38, "t": "2026-11-04T00:12:00.000Z" } ]
}
```

- `sessionId` is sanitised to `[A-Za-z0-9._:-]`, max 64 chars (`s lzx3k2` -> `s-lzx3k2`). `appVersion` max 32.
- `t` is ISO 8601 UTC. `rating` is an integer 1-5 (1 Nil, 2 Low, 3 Medium, 4 High, 5 Very high). A 10-tree estimate is
  itself 1-5, so `rating = estimate`; interpolated values are rounded to the nearest rating and `estimate` keeps the decimal.
- Required: `id, t, lat, lon, rating`. Optional: `acc, row (string), binWeightKg, heading, treeFrom, treeTo, estimate,
  interpolated, photoCount, estNutsPerTree, estKgHa`, plus the session `track` (lat/lon/t, max 20 000 points; sent once
  per new stretch of GPS track and downsample-capped).
- The app's internal `tree` and `count` fields are **not** sent (the server does not list them); they stay on the phone
  and in the KML / CSV export.
- Marks are re-sent with the same `id` when edited or when an interpolated value is filled in, so the server **upserts
  by `id`**. A no-op resend answers `received: 0`, which counts as success.
- Marks with no rating (count/weight only, or interpolated with no neighbours yet) stay in the app and in CSV/KML but are
  not sent as rating marks; they upload separately as bin weights (`/api/yield/bins`) and are re-queued if you later give
  them a rating. If you want a rating for a count-only mark, edit it and pick one.
- Batches respect the server caps: **5000 marks and 1 MB per request** (`upload.js` splits larger queues, keeping the
  JSON body under ~950 kB). Up to 20 bins per flush (server: 300 bins/hour per device).
- Response: `{ ok, received, matched: {"<block>": count}, unmatched: k }`. The Summary tab and the Menu sheet show the
  last response: received count, matched block counts and how many marks fell outside a block (`unmatched`).
- Errors: 400 names the offending field (shown in the status line, queue kept), 401 = wrong `X-Ingest-Key`, 429 and 5xx
  back off (honouring `Retry-After`) without dropping anything. Rate limits: 120 requests / 10 min per IP, 60 submits /
  hour per device.

Bin weights go to `POST /api/yield/bins` (derived from `INGEST_URL`, or `BINS_URL`):
`{ deviceId, sessionId?, block?, binId?, weightKg, t, lat?, lon? }` (lat and lon together). The app has no bin UI yet;
the queue code is in place for when it does.

CORS on the ingest allows only `Origin: https://jonathanagronica.github.io`, so a real fetch test has to run from the
live site (`tests/e2e-live.test.js`), not localhost.

## AI count (v4)

A second opinion alongside the on-phone filters. Press **AI count** on the Photo tab; the phone shows a spinner and
"Asking AI...", uploads a downscaled copy of the photo to AgronicaWorld, then draws the model's detections as **violet
dashed circles** over the photo. The **on-phone filters never stop working**: both counts are shown side by side
(`On-phone 38` / `AI 9`) and you pick which one the mark saves. Tap a violet circle to remove it or tap a nut to add one -
the *corrected* AI count is what goes into the mark and the upload.

**Endpoint** `POST https://170-64-148-102.sslip.io/api/yield/ai-count` (set in `config.js` as `AI_COUNT_URL`; blank
disables the button and leaves the rest of the app untouched).

| | |
|---|---|
| Headers | `X-Ingest-Key: <INGEST_KEY from config.js>`, `Origin: https://jonathanagronica.github.io` |
| Body | `multipart/form-data`: `image` = JPEG/PNG/WebP, the capture downscaled on the phone to **1600 px long edge, quality 0.85** (<= 6 MB image, <= 8 MB body) |
| Optional fields | `deviceId` (UUID), `sessionId`, `block`, `variety`, `row`, `treeFrom` + `treeTo` (together, `treeTo >= treeFrom`), `coverPct` (0-100), `rowSp`, `treeSp` (0.5-50 m), `nisG` |
| Response | `{ ok, count, confidence, detections: [{x,y,r}] (0..1; r is a fraction of width, omitted above 500 nuts), nutsPerTree (null without tree numbers), kgHa (null unless coverPct + rowSp + treeSp), model, note }` |
| Errors | 400 names the bad field, 413 too big, 415 wrong content type, 429 + `Retry-After`, 502 OpenAI failure, 503 no key |
| Limits | 30 calls / device / hour, 60 / IP / hour |

**Cost:** about **3.1 US cents per photo** on the default model (~9c at around 500 detected nuts); cheaper models about
**0.3c**. It is charged to **Agronica's OpenAI account**, not to the phone. Because of that the app:

- shows a one-off plain-language line before the first call - *"About 3c per photo, charged to Agronica's OpenAI
  account"* - with **don't show again** (remembered on the phone), and asks for a second tap the first time;
- keeps a **running counter of AI counts from this phone** and the running cents, under the button and in storage
  (`myl-ai-stats-v1`), so nobody is surprised by spend.

**Behaviour, including when things go wrong:**

- **503** (no OpenAI key on the server yet, the current live state) - *"AI counting is not switched on yet - add the
  OpenAI key in AgronicaWorld"*. The on-phone count stays exactly where it was.
- **429** - *"Too many AI counts - wait N s, or carry on with the on-phone count"* (`Retry-After` when the server
  exposes it, otherwise the seconds named in the error text, otherwise 60 s).
- **413** - the photo is retried **once**, smaller (1200 px, quality 0.8).
- **502 / network / timeout** - *"...the on-phone count is still here"*; nothing is lost and the busy state clears.
- The AI result is dropped if a different photo is loaded while the model is thinking (generation counter), and a
  second tap while it is busy is ignored.

**Mark + upload:** the mark's `photoCount` is the count you selected (corrected AI count when AI is selected), and the
mark also records `photoCountSrc` (`phone` | `ai`), `aiCount` (raw model count), `aiPhotoCount` (corrected), and, when
available, `aiKgHa`, `aiNutsPerTree`, `aiConfidence`, `aiModel` and `phoneCount`. Those AI fields are optional and
additive: uploads from v3 marks are unchanged. Estimate on the card: the AI card shows the server's own
`nutsPerTree`/`kgHa`; the yield panel below recomputes from the count you selected with your block's cover %, spacings
and NIS weight, so a tap correction moves the saved kg/ha immediately.

`aicount.js` holds the downscale, the POST, the error wording, and the spend bookkeeping; `photo.js` owns the UI state
(overlay, side-by-side selector, save). Tests stub the endpoint - `tests/ai.test.js` never touches the real one.

**Live status (2026-11-05):** the endpoint answers `503 {"ok":false,"error":"AI nut counting is not configured (no
OpenAI key set)"}` until Jonathan sets the OpenAI key server-side; the app shows the "not switched on yet" message and
the Photo tab behaves exactly as in v3. A live check from the deployed site (button -> cost notice -> call -> 503
message, on-phone count of 30 kept, no page errors) is in the v4 report. The AI ingest also accepts the new optional
mark fields (`photoCountSrc`, `aiCount`, `aiPhotoCount`, `aiKgHa`, `aiNutsPerTree`, `aiConfidence`, `aiModel`):
verified with one `TEST-agent-check-yield` / `TEST` block probe, which the server stored as `unmatched` (no block named
TEST) - no real farm data was touched.

## Files

`index.html`, `style.css` (shared Agronica style) + `yield.css`, `yield.js` (ratings, colours, KML/CSV, merge, interpolation, summary),
`ymap.js` (Leaflet map, 8 m t/ha grid, IDW heat layer), `app.js` (session, GPS, rows/trees, prompts, pad, export/import), `photocount.js`
(the nine-filter detector, Otsu, FRST circle finder and yield maths - pure, no canvas, so Node tests run it directly),
`photo.js` (Photo tab: decode/EXIF, preview + full passes, mask painting, taps, presets, camera lifecycle, AI overlay),
`aicount.js` (AI count: 1600 px downscale, multipart POST, error wording, spend counter), `nutsize.js` (Agronica NIS
size-to-weight model and graph), `nut_size_weight_index.json` (official index, precached), `upload.js`,
`config.js`, `extras.js` (About, Macca, ads), `sw.js`, `manifest.json`, `ads.json`; `tests/synth.js` is the synthetic
canopy generator used by the pure-logic tests.

`tools/build-icons.py` rebuilds `icons/` from the CC0 photo (`tools/macadamia-nut-912598.jpg`) and the Agronica mark
(`tools/mark.png`), the same treatment as the mistletoe app's icon; `tools/icon-preview.png` shows the result.

## Tests

```
python3 -m http.server 8231 &
NODE_PATH=/path/to/node_modules(puppeteer-core, @xmldom/xmldom) node tests/logic.test.js
NODE_PATH=... node tests/ui.test.js [baseUrl] [screenshotDir]
NODE_PATH=... node tests/upload.test.js [baseUrl]      # stub AgronicaWorld endpoint: flat schema, 1 MB/5000 caps, 400/401/429/503, bins, matched/unmatched
NODE_PATH=... node tests/ai.test.js [baseUrl] [shotDir] # stub AI endpoint: 1600 px downscale (asserts the posted bytes),
                                                       # detections overlay, 503/429/413-retry/502/network, tap correction,
                                                       # saved mark + upload payload, both counts, cost notice + counter
NODE_PATH=... node tests/e2e-live.test.js [liveUrl] [--reuse]
                                                       # LIVE end-to-end: ONE test mark through the real queue against the real
                                                       # ingest (saved in tests/.e2e-last.json; --reuse resends it, received:0)
NODE_PATH=... node tests/shots-map.js [baseUrl] [outDir]  # map screenshots over real Esri imagery (needs internet)
NODE_PATH=... node tests/offline.test.js [baseUrl]     # service worker serves the shell with the network off
NODE_PATH=... node tests/nutsize.test.js               # size-to-weight model, bands, mix, extrapolation, graph
NODE_PATH=... node tests/nutsize-ui.test.js [baseUrl] [shotDir]
                                                       # calculator wired into the Photo yield card at 390x844
```

`tests/ui.test.js` drives a 390 x 844 headless Chrome with simulated GPS along a row: layout overlap check, ratings,
10-tree prompts (tap / skip / interpolation), Tree +1, rows, keypad, undo/edit/delete, map colours + heat layer,
KML/CSV export and re-import de-dup, upload-off status, About/Macca, ads, then the v3 photo bench on four CC photos
(`tests/photos/CREDITS.md`): all nine filters, all ten sliders dragged one by one with the count and preview checked
after each, `best N`, one-tap-one-nut and double-tap protection, taps during a queued pass being ignored, a photo
swapped mid-pass, presets (built-in + a saved one), the saved mark and its upload payload, the camera lifecycle
(start / tab-out stop / re-entry / background stop / permission denial), EXIF orientation and retake bitmap release,
plus a no-overlap / no-off-screen layout pass on the photo screen at 390 x 844 and 360 x 640.
`tests/logic.test.js` additionally runs the pure detector over a synthetic canopy suite (`tests/synth.js`): green nuts,
brown nuts, a touching cluster, half-hidden nuts and three nut-free leaf-clutter frames, asserting sane counts, no absurd
counts, slider effects, preset behaviour and a per-pass time budget.
`tests/ui.test.js`, `tests/upload.test.js` and `tests/ai.test.js` stub `config.js` so a test run never posts to the live
ingest or the live AI endpoint.
Satellite tiles are stubbed locally (`tests/tile-stub.js`).

## Photo Count accuracy (test photos, v3; the on-phone numbers below are unchanged in v4)

Four CC photos of nuts on the tree (`tests/photos/`, credits there), run through the app at its real working size
(1280 px long edge) with default slider positions. p1 is one sparse cluster, p2 hanging racemes on dark foliage, p3 a
dense canopy, p4 a close-up of one big cluster (~15-20 nuts actually visible).

| photo | Green husk | Shape | Otsu auto | Edge / circle | Dense canopy preset (best 40) | read |
|---|---|---|---|---|---|---|
| p1 sparse cluster, bright bokeh | 30 | 39 | 5 | 24 | 3 | **under**-counts with Otsu, over-counts on bokeh |
| p2 hanging racemes, dark foliage | 99 | 41 | 40 | 34 | 14 | over-counts on green husk, shape/Otsu closest |
| p3 dense canopy, nuts among bright leaves | 95 | 107 | 44 | 73 | 11 | hard scene: every filter over-counts or misses |
| p4 close-up of one cluster | 38 | 89 | 33 | 56 | 17 | **Dense canopy preset is closest** (~17 vs ~15-20) |

What the synthetic suite asserts (and the numbers above confirm):

- **Clean clusters are exact.** Green husk finds 12/12 green nuts, Brown finds 8/8 mature nuts, and a tightly touching
  cluster of 7 is split into 6-7 circles rather than merged. A half-hidden nut (arc only) is found by Shape and
  Edge/circle.
- **No filter invents a crowd.** On leaf-only frames built from overlapping leaves, veins and shiny tips (no nuts at
  all), the well-behaved filters stay in the low teens and nothing approaches one "nut" per 30x30 px. `Brown` reports
  zero false positives on green foliage, which makes it the safest filter for mature/fallen counts.
- **Honest limits.** On a busy canopy (p2/p3) the colour filters still over-count two to five times. Bokeh, sunlit leaf
  faces and overlapping husks all look like nuts to a per-pixel colour test. `Dense canopy` (Otsu + best-40) is the
  most conservative and is what we would reach for on a hard scene, at the cost of missing real nuts. Calibrate each
  block against a few counted clusters, and treat every saved kg/ha as **indicative only** - it is scaled up by the
  canopy % and the NIS weight, so a 2x count error is a 2x yield error.

**Performance (headless Chrome, 6x CPU throttle):** a 480 px preview pass takes ~150-270 ms per filter, and slider
input is coalesced to one pass per animation frame with the last result winning; a 1280 px full pass takes ~1.1-2.0 s
and runs ~200 ms after the last change, never on every input event. The photo stays interactive throughout because
detection is synchronous per frame and taps are gated while a pass is pending.

## Credits

- **App icon photo:** "Macadamia-nut-912598.jpg" (macadamia nuts on drying racks) by **Joseph Hill**, Wikimedia Commons,
  **CC0 1.0** - https://commons.wikimedia.org/wiki/File:Macadamia-nut-912598.jpg - cropped, recoloured and overlaid with the Agronica mark.
- Satellite imagery © Esri and partners. Leaflet (BSD-2). Test photos: see `tests/photos/CREDITS.md`.

© Agronica Pty Ltd · 4468 Goodwood Road, Alloway QLD 4670 · (+61) 475 570 872 · jonathan@agronicaag.com
