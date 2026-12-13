# Data handoff: HST nebula sets

Three single-pointing sets, all HAP-SVM visit-level drizzles from MAST.
Each set comes in two crops: full (3×3 binned) and zoom (native pixels).

## Sets

| Set | Target | Program | Instrument | DATE-OBS | Filters |
|---|---|---|---|---|---|
| `quick` | M1 Crab, field 4 | 8222 | WFPC2 | 2000-12-03 | F502N F547M F631N F673N |
| `m16` | M16 Pillars of Creation | 5773 | WFPC2 | 1995-04-01 | F502N F547M F656N F673N |
| `m57` | M57 Ring Nebula | 12309 | WFC3/UVIS | 2011-09-19 | F469N F487N F502N F547M F656N F658N F673N |

`quick` is one of 8 Crab pointings, not the whole nebula.

| Set | Full size | Full scale | Zoom size | Zoom scale |
|---|---|---|---|---|
| `quick` | 1257×1462 | 0.1366″/px | 768×768 | 0.0455″/px |
| `m16` | 1205×1552 | 0.1366″/px | 768×768 | 0.0455″/px |
| `m57` | 1883×1764 | 0.1189″/px | 768×768 | 0.0396″/px |

## Filters

| Filter | Line | λ pivot (Å) |
|---|---|---|
| F469N | He II 4686 | 4688 |
| F487N | Hβ 4861 | 4871 |
| F502N | [O III] 5007 | ~5010 |
| F547M | continuum (Crab: synchrotron) | ~5450–5480 |
| F631N | [O I] 6300 | 6306 |
| F656N | Hα 6563 | ~6563 |
| F658N | [N II] 6583 | 6584 |
| F673N | [S II] 6717/6731 | ~6730–6770 |

F656N and F658N overlap partly: Hα leaks into F658N and vice versa.

## Files

### PNG (in repo): `data/<set>/` and `data/<set>-zoom/`

- One `<filter>.png` per filter, lowercase (`f656n.png`). 8-bit greyscale.
- Already stretched: asinh between each filter's 0.5 and 99.9 percentiles (soft = 0.05).
- Rows top-down. NaN became 0 (black).
- Sizes: quick 2.1 MB, m16 1.8 MB, m57 7.0 MB. Zooms are 0.5–2.2 MB.

### Float32 (not in repo): `/mirror-storage/nebulas-arent-purple/export/<set>[-zoom]/`

- Per filter: `<stem>.f32` + `<stem>.json`, plus `index.json` listing them.
- `.f32`: raw float32, little-endian, rows top-down, no header. Length = w × h × 4.
  `new Float32Array(await (await fetch(url)).arrayBuffer())`
- NaN = no data.
- `.json` holds width, height, filter, date_obs, instrument, bunit, exptime, photflam, photplam, min, max, percentiles (1, 5, 50, 95, 99, 99.5, 99.9), and WCS.
- Sizes: quick 29 MB, m16 29 MB, m57 89 MB. Zooms are 9–16 MB.
- Verified to round-trip exactly against the trimmed FITS.

### FITS: `/mirror-storage/nebulas-arent-purple/trimmed/<set>/*_{trim,zoom}.fits`

- Single HDU, float32. Kept keys: FILTER, PROPOSID, DATE-OBS, INSTRUME, TARGNAME, BINNING, plus WCS.

## Alignment

- Within a set and crop, every filter shares one pixel grid. Overlay directly.
- Across sets, nothing aligns. They are different targets.
- Zoom window: 768 native px, placed by script on the brightest line emission and kept away from the data's NaN border. It is not hand-picked.

## Gotchas

- **Units differ by instrument.** WFPC2 (`quick`, `m16`) BUNIT = `counts`. The values look like rates; this is unverified. WFC3 (`m57`) BUNIT = `ELECTRONS/S`.
- **Filters aren't flux-matched.** PHOTFLAM spans ~600× across the filters. Exposure times differ too. Normalise per channel. The PNGs already are, by percentile.
- **The PNGs are pre-stretched and 8-bit.** Further tone curves will band in the faint areas. Use the f32 data if that matters.
- **North up, east left** in all files (no rotation in the WCS).
- **The JSON WCS is for FITS order** (rows bottom-up). For top-down row y, the FITS row is `height - 1 - y`.
- **Chip seams.** WFPC2 is four chips. Expect noisy strips along the footprint edges, and seam lines inside the image. One runs through the `quick` zoom, top right.
- **Cosmic rays and hot pixels** survive in places, especially in F502N, as single-pixel specks. A 3×3 median removes most of them.
- **Saturated stars** have diffraction spikes and bleed trails (`m16` zoom, top right).
- **Small negative values** come from sky subtraction. Clip them before a log or asinh stretch.
- **WFPC2 F502N and WFC3 F502N are different bandpasses.** Same name, different instrument response.

## Regenerating

```
uv run download_data.py trim <set>           # writes _trim and _zoom FITS
uv run download_data.py export <set> [--zoom]      # PNGs into data/
uv run download_data.py export-f32 <set> [--zoom]  # f32 into /mirror-storage
```

Raw files are in `/mirror-storage/nebulas-arent-purple/raw/<set>/`. They were downloaded directly from `mast:HST/product/<filename>`.
`probe` (the MAST query that writes `manifest.csv`) has not been rerun since the M16 and M57 sets were added.
