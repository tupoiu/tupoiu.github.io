# Data handoff: Crab Nebula (M1), HST

## What's on disk

Root: `/mirror-storage/nebulas-arent-purple/` (not in the repo).

| Path | Contents |
|---|---|
| `trimmed/quick/*_trim.fits` | 4 filters, 1257×1462, float32. Use these. |
| `raw/quick/*_drz.fits` | Source HAP-SVM drizzles, ~230 MB each. |
| `finished/heic0515a.{tif,jpg}` | ESA/Hubble 2005 composite, for reference. |

## Source

- HST program 8222 (Hester), WFPC2, visit 04 (`CRAB-FIELD-4`). DATE-OBS 2000-12-03.
- Products: MAST HAP-SVM visit-level combined drizzles, `hst_8222_04_wfpc2_pc_<filter>_u5d104_drz.fits`.
- One pointing only. Not the whole nebula. The full mosaic has 8 visits.

| Filter | Line | 2005 release colour | EXPTIME (s) | PHOTFLAM | PHOTPLAM (Å) |
|---|---|---|---|---|---|
| F502N | [O III] 5007 | blue | 5200 | 2.944e-16 | 5013 |
| F547M | continuum (synchrotron) | cyan | 900 | 7.595e-18 | 5484 |
| F631N | [O I] 6300 | green | 3900 | 9.129e-17 | 6306 |
| F673N | [S II] 6717/6731 | red | 2600 | 6.002e-17 | 6732 |

PHOTFLAM and EXPTIME come from the raw headers. They are not copied into the trimmed files.

## Trimmed file format

- Single primary HDU. BITPIX -32, big-endian, no extensions.
- Data = raw `SCI` extension. Cropped, then 3×3 block-averaged (`BINNING = 3`).
- All 4 files share one crop box. They align pixel for pixel, with an identical WCS.
- WCS: RA---TAN/DEC--TAN, pixel scale 3.795e-5 deg (0.1366″) after binning. WCSNAME `IDC_ta81040lu-FIT_SVM_GAIAeDR3`.
- Kept keys: FILTER, PROPOSID, DATE-OBS, INSTRUME, TARGNAME, BINNING, plus the WCS.

## Browser format (`export-f32`)

`export/quick/` holds, per filter, `<stem>.f32` + `<stem>.json`, plus `index.json`.

- `.f32`: raw float32, **little-endian**, **rows top-down** (already flipped). No header. Length = width × height × 4.
  `new Float32Array(await (await fetch(url)).arrayBuffer())`
- 7.35 MB each, about 3.8 MB gzipped.
- `.json`: width, height, filter, date_obs, bunit, exptime, photflam, photplam, min/max, percentiles (1, 5, 50, 95, 99, 99.5, 99.9), and WCS.
- The WCS in the JSON is for the **original bottom-up** rows (key `wcs_fits_rows_bottom_up`). For top-down row y, the FITS pixel row is `height - 1 - y`.
- NaN is preserved. WebGL float textures need `OES_texture_float` (WebGL1) or `R32F` (WebGL2). Linear filtering of R32F needs `OES_texture_float_linear`.
- Verified to round-trip exactly against the trimmed FITS.

## Gotchas

- **NaN = no data.** About 45% of pixels are NaN, outside the WFPC2 footprint. A zero in the raw drizzle was also turned into NaN.
- **Row order.** FITS row 0 is the bottom of the image. Flip vertically for canvas. The `.f32` files are already flipped.
- **North is up, east is left.** PC1_1 < 0, and there is no rotation in the trimmed WCS.
- **Units unverified.** Raw `BUNIT = 'counts'`. Values are small (median ~0.001–0.006, 99.7th percentile 0.009–0.05). They look like rates, not totals. Check before doing photometry.
- **Filters aren't flux-matched.** Throughputs differ by ~40× in PHOTFLAM. Scale per channel, by percentiles or by PHOTFLAM, before combining.
- **Small negative values** exist from sky subtraction. Clip them before a log or asinh stretch.
- **Chip edges are noisy.** Expect bright speckle along the footprint borders and the WF/PC seams. Mask or erode them.
- **Stars and cosmic-ray residue** show as point sources in all bands. Mostly harmless.
- **No WHT/CTX.** Weight and context maps are only in the raw files.

## Getting more data

Script: `download_data.py` (typer, run with `uv run`).

```
uv run download_data.py probe              # query MAST -> manifest.csv (slow, minutes)
uv run download_data.py download wfpc2-1999  # all 8 visits, ~7.5 GB
uv run download_data.py trim wfpc2-1999
uv run download_data.py download wfc3-2024   # program 17500 sky-cell mosaics, ~4.9 GB
uv run download_data.py trim wfc3-2024
```

- `probe` has not succeeded yet. MAST rejected an earlier version of the query, and the fixed query is untested.
- The quick set was fetched directly from MAST by filename. `download quick` also needs `manifest.csv`, so it will only work after `probe` succeeds.
- `trim` gives each set its own crop box. A 1999 trim and a 2024 trim do **not** share a pixel grid. Reproject them with the WCS to compare epochs.
- The 2024 data is WFC3/UVIS with the same 4 filter names. The bandpasses are not identical to WFPC2.
