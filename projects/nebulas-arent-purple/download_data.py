# /// script
# requires-python = ">=3.11"
# dependencies = ["astroquery", "astropy", "numpy", "pillow", "typer"]
# ///
"""Download Hubble Crab Nebula (M1) data and trim it for the browser.

Run one part at a time:
  uv run download_data.py probe            # only to refresh manifest.csv
  uv run download_data.py download quick
  uv run download_data.py trim quick
  uv run download_data.py export-f32 quick
  uv run download_data.py finished
  uv run download_data.py export quick     # PNGs for the web page

Sets (download and trim):
  m16         M16 Pillars of Creation, WFPC2 1995 (program 5773). 4 filters, ~1 GB.
  m57         M57 Ring Nebula, WFC3 (program 12309). 7 filters, ~2.8 GB.
  quick       One WFPC2 pointing (1999-2000), 4 filters. About 1 GB raw.
  wfpc2-1999  All 8 WFPC2 pointings, 4 filters. About 7.5 GB raw.
  wfc3-2024   WFC3 sky-cell mosaics of the whole nebula, 4 filters. About 4.9 GB raw.
Finished image (finished):
              The 2005 NASA/ESA colour composite (heic0515a). About 37 MB.

Filters and the colours of the 2005 release (heic0515):
  F502N [O III] red, F631N [O I] blue, F673N [S II] green.
  F547M is continuum (synchrotron glow and stars); the release gives it no colour.

Raw files go to OUT/raw/<set>/. Trimmed files go to OUT/trimmed/<set>/.
A trimmed file is the SCI array, cropped to its data and block-averaged
so that the long side is at most --max-side pixels.
All files in a set share one crop box, so filters align pixel for pixel. It is float32 FITS
and keeps a WCS.
"""

import csv
import json
import urllib.request
import warnings
from enum import Enum
from pathlib import Path

import numpy as np
import typer
from astropy.io import fits
from astropy.table import unique
from astropy.wcs import WCS
from astroquery.mast import Observations

FILTERS = ["F502N", "F547M", "F631N", "F673N"]
QUICK_VISIT = "04"
FINISHED_URLS = [
    "https://esahubble.org/media/archives/images/original/heic0515a.tif",
    "https://esahubble.org/media/archives/images/large/heic0515a.jpg",
]


def query(proposal, provenance, target="M1", filters=FILTERS, radius="0.1 deg"):
    # MAST rejected the narrower query with provenance_name. This shape works.
    print(f"querying MAST: target={target} proposal={proposal} provenance={provenance}")
    obs = Observations.query_criteria(object_name=target, radius=radius, filters=filters)
    keep = obs["provenance_name"].astype(str) == provenance
    if proposal:
        keep &= obs["proposal_id"].astype(str) == proposal
    obs = obs[keep]
    print(f"  {len(obs)} observations; fetching file lists")
    products = Observations.get_product_list(obs)
    return unique(products, keys="productFilename")


def wfpc2_rows():
    # Visit-level combined drizzles look like hst_8222_04_wfpc2_pc_f502n_u5d104_drz.fits.
    for row in query("8222", "HAP-SVM"):
        parts = row["productFilename"].split("_")
        if len(parts) == 8 and parts[7] == "drz.fits" and len(parts[6]) == 6:
            yield "wfpc2-1999", parts[2], row


def wfc3_rows():
    for row in query(None, "HAP-MVM"):
        name = row["productFilename"]
        if name.startswith("hst_skycell") and name.endswith("_drc.fits"):
            yield "wfc3-2024", "", row


def visit_rows(set_name, target, proposal, filters, instrument):
    # Visit-level combined products look like hst_<prop>_<visit>_<inst>_<det>_<filter>_<ipppss>_drz.fits.
    for row in query(proposal, "HAP-SVM", target, filters, "0.05 deg"):
        name = row["productFilename"]
        parts = name.split("_")
        if len(parts) == 8 and parts[3] == instrument and parts[7] in ("drz.fits", "drc.fits") and len(parts[6]) == 6:
            yield set_name, parts[2], row


def other_rows():
    # M16 Pillars of Creation, 1995 WFPC2 (Hester).
    yield from visit_rows("m16", "M16", "5773", ["F502N", "F547M", "F656N", "F673N"], "wfpc2")
    # M57 Ring Nebula, WFC3, 7 filters.
    yield from visit_rows("m57", "M57", "12309", ["F469N", "F487N", "F502N", "F547M", "F656N", "F658N", "F673N"], "wfc3")


def download(rows, dest):
    dest.mkdir(parents=True, exist_ok=True)
    total = sum(int(r["size"]) for r in rows) / 1e9
    print(f"{len(rows)} files, {total:.1f} GB -> {dest}")
    for row in rows:
        path = dest / row["filename"]
        if not path.exists():
            Observations.download_file(row["uri"], local_path=str(path))


def data_box(src):
    data = fits.getdata(src, "SCI")
    good = np.isfinite(data) & (data != 0)
    rows = np.flatnonzero(good.any(axis=1))
    cols = np.flatnonzero(good.any(axis=0))
    return data.shape, (rows[0], rows[-1] + 1, cols[0], cols[-1] + 1)


def trim(src, dest, box, max_side):
    with fits.open(src, memmap=True) as hdul:
        hdu = hdul["SCI"]
        data = np.asarray(hdu.data, dtype=np.float32)
        wcs = WCS(hdu.header)
        header = hdul[0].header
    good = np.isfinite(data) & (data != 0)
    y0, y1, x0, x1 = box
    data = np.where(good, data, np.nan)[y0:y1, x0:x1]
    wcs = wcs.slice((slice(y0, y1), slice(x0, x1)))

    k = max(1, -(-max(data.shape) // max_side))
    if k > 1:
        h, w = data.shape[0] // k * k, data.shape[1] // k * k
        blocks = data[:h, :w].reshape(h // k, k, w // k, k)
        with np.errstate(invalid="ignore"), warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)  # all-NaN blocks off the chips
            data = np.nanmean(blocks, axis=(1, 3)).astype(np.float32)
        wcs = wcs.slice((slice(None, None, k), slice(None, None, k)))

    out = fits.Header()
    for key in ("FILTER", "PROPOSID", "DATE-OBS", "INSTRUME", "TARGNAME"):
        if key in header:
            out[key] = header[key]
    out["BINNING"] = (k, "block-average factor")
    out.update(wcs.to_header())
    dest.parent.mkdir(parents=True, exist_ok=True)
    fits.PrimaryHDU(data, out).writeto(dest, overwrite=True)
    print(f"  {dest.name}: {data.shape[1]}x{data.shape[0]}, bin {k}")


def zoom_box(paths, box, side, step=8):
    """Pick the side x side window inside box with the most line emission.

    Each filter is scaled between its median and 99.9th percentile, squared, and summed.
    Windows that touch missing pixels, or come within ~50 px of them, are skipped.
    Native pixels are kept, so the zoom is never upsampled.
    """
    y0, y1, x0, x1 = box
    total = None
    for path in paths:
        data = fits.getdata(path, "SCI")[y0:y1, x0:x1].astype(np.float32)
        good = np.isfinite(data) & (data != 0)
        lo, hi = np.percentile(data[good], [50, 99.9])
        # Squared so bright filaments beat wide diffuse glow and noise.
        scaled = np.clip((np.where(good, data, lo) - lo) / (hi - lo), 0, 1) ** 2
        total = scaled if total is None else total + scaled
        valid = good if path == paths[0] else valid & good
    # Coarse grid for speed.
    h, w = total.shape[0] // step, total.shape[1] // step
    coarse = total[: h * step, : w * step].reshape(h, step, w, step).mean(axis=(1, 3))
    cvalid = valid[: h * step, : w * step].reshape(h, step, w, step).mean(axis=(1, 3))
    # Shrink the valid area by `margin` coarse cells. Chip borders are noisy.
    margin = 6
    full = cvalid > 0.99
    eroded = full.copy()
    for dy in range(-margin, margin + 1):
        for dx in range(-margin, margin + 1):
            eroded &= np.roll(full, (dy, dx), axis=(0, 1))
    cvalid = eroded.astype(np.float32)
    n = side // step
    if n > min(h, w):
        return None

    def window_sums(a):
        c = np.pad(a.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]

    signal = window_sums(coarse)
    signal[window_sums(cvalid) < n * n] = -np.inf
    if not np.isfinite(signal.max()):
        return None
    cy, cx = np.unravel_index(np.argmax(signal), signal.shape)
    zy, zx = y0 + cy * step, x0 + cx * step
    return zy, zy + side, zx, zx + side


OUT = Path("/mirror-storage/nebulas-arent-purple")
MANIFEST = Path(__file__).with_name("manifest.csv")
app = typer.Typer(help=__doc__, no_args_is_help=True)


class DataSet(str, Enum):
    quick = "quick"
    wfpc2_1999 = "wfpc2-1999"
    wfc3_2024 = "wfc3-2024"
    m16 = "m16"
    m57 = "m57"


@app.command("probe")
def probe_cmd():
    """Query MAST and write manifest.csv. Slow: several minutes."""
    rows = [*wfpc2_rows(), *wfc3_rows(), *other_rows()]
    with MANIFEST.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["set", "visit", "filename", "uri", "size"])
        for name, visit, r in sorted(rows, key=lambda x: (x[0], x[2]["productFilename"])):
            w.writerow([name, visit, r["productFilename"], r["dataURI"], int(r["size"])])
    print(f"{len(rows)} files -> {MANIFEST}")


@app.command("download")
def download_cmd(dataset: DataSet, out: Path = OUT):
    """Download the files listed in manifest.csv into OUT/raw/<set>/."""
    with MANIFEST.open() as f:
        rows = list(csv.DictReader(f))
    if dataset is DataSet.quick:
        rows = [r for r in rows if r["set"] == "wfpc2-1999" and r["visit"] == QUICK_VISIT]
    else:
        rows = [r for r in rows if r["set"] == dataset.value]
    download(rows, out / "raw" / dataset.value)


@app.command("trim")
def trim_cmd(dataset: DataSet, out: Path = OUT, max_side: int = 2048, zoom_side: int = 768):
    """Crop and bin OUT/raw/<set>/*.fits into OUT/trimmed/<set>/.

    Also writes *_zoom.fits: a zoom_side x zoom_side window at native
    resolution on the brightest structure. All filters share the window.
    """
    paths = sorted((out / "raw" / dataset.value).glob("*.fits"))
    if not paths:
        print(f"no raw files for {dataset.value}; run download first")
        raise typer.Exit(1)
    # One crop box for all files keeps the filters on the same pixel grid.
    shapes, boxes = zip(*(data_box(p) for p in paths))
    if len(set(shapes)) > 1:
        print(f"raw files have different grids: {set(shapes)}")
        raise typer.Exit(1)
    b = np.array(boxes)
    box = (b[:, 0].min(), b[:, 1].max(), b[:, 2].min(), b[:, 3].max())
    for path in paths:
        trim(path, out / "trimmed" / dataset.value / path.name.replace(".fits", "_trim.fits"), box, max_side)
    zbox = zoom_box(paths, box, zoom_side)
    if zbox is None:
        print(f"no {zoom_side}px window fits inside the data; skipping zoom")
        return
    print(f"zoom window rows {zbox[0]}:{zbox[1]}, cols {zbox[2]}:{zbox[3]}")
    for path in paths:
        trim(path, out / "trimmed" / dataset.value / path.name.replace(".fits", "_zoom.fits"), zbox, zoom_side)


@app.command("export-f32")
def export_f32_cmd(dataset: DataSet, out: Path = OUT, zoom: bool = False):
    """Write OUT/trimmed/<set>/*.fits as float32 .f32 + .json into OUT/export/<set>[-zoom]/."""
    suffix = "_zoom.fits" if zoom else "_trim.fits"
    paths = sorted((out / "trimmed" / dataset.value).glob(f"*{suffix}"))
    if not paths:
        print(f"no trimmed files for {dataset.value}; run trim first")
        raise typer.Exit(1)
    dest = out / "export" / (dataset.value + ("-zoom" if zoom else ""))
    dest.mkdir(parents=True, exist_ok=True)
    index = []
    for path in paths:
        header = fits.getheader(path)
        # Rows flipped so row 0 is the top of the image, as canvas expects.
        data = fits.getdata(path).astype("<f4")[::-1]
        raw_path = out / "raw" / dataset.value / path.name.replace(suffix, ".fits")
        raw0, raw_sci = fits.getheader(raw_path, 0), fits.getheader(raw_path, "SCI")
        raw = lambda key: raw_sci.get(key, raw0.get(key))
        finite = data[np.isfinite(data)]
        stem = path.name.removesuffix(suffix)
        meta = {
            "file": f"{stem}.f32",
            "dtype": "float32-le",
            "width": data.shape[1],
            "height": data.shape[0],
            "row_order": "top-down",
            "nan": "no data",
            "filter": header.get("FILTER"),
            "date_obs": header.get("DATE-OBS"),
            "instrument": header.get("INSTRUME"),
            "proposal": header.get("PROPOSID"),
            "target": header.get("TARGNAME"),
            "binning": header.get("BINNING"),
            "bunit": raw("BUNIT"),
            "exptime": raw("EXPTIME"),
            "photflam": raw("PHOTFLAM"),
            "photplam": raw("PHOTPLAM"),
            "min": float(finite.min()),
            "max": float(finite.max()),
            "percentiles": {str(q): float(v) for q, v in zip([1, 5, 50, 95, 99, 99.5, 99.9], np.percentile(finite, [1, 5, 50, 95, 99, 99.5, 99.9]))},
            "wcs_fits_rows_bottom_up": dict(WCS(header).to_header()),
        }
        (dest / f"{stem}.f32").write_bytes(data.tobytes())
        (dest / f"{stem}.json").write_text(json.dumps(meta, indent=2, default=str))
        index.append({"filter": meta["filter"], "json": f"{stem}.json", "f32": meta["file"]})
        print(f"  {stem}: {meta['width']}x{meta['height']}")
    (dest / "index.json").write_text(json.dumps(index, indent=2))


@app.command("finished")
def finished_cmd(out: Path = OUT):
    """Download the 2005 colour composite into OUT/finished/."""
    dest = out / "finished"
    dest.mkdir(parents=True, exist_ok=True)
    for url in FINISHED_URLS:
        path = dest / url.rsplit("/", 1)[1]
        if not path.exists():
            print(f"{url} -> {path}")
            req = urllib.request.Request(url, headers={"User-Agent": "nebula-data-download/0.1"})
            with urllib.request.urlopen(req) as r:
                path.write_bytes(r.read())


@app.command("export")
def export_cmd(dataset: DataSet, out: Path = OUT, soft: float = 0.05, zoom: bool = False):
    """Write OUT/trimmed/<set>/*.fits as 8-bit PNGs into data/<set>/ for the page.

    Each filter gets its own asinh stretch between its 0.5 and 99.9 percentiles.
    The page does the rest of the tone work.
    """
    from PIL import Image

    dest = Path(__file__).with_name("data") / (dataset.value + ("-zoom" if zoom else ""))
    dest.mkdir(parents=True, exist_ok=True)
    suffix = "_zoom.fits" if zoom else "_trim.fits"
    for path in sorted((out / "trimmed" / dataset.value).glob(f"*{suffix}")):
        data = fits.getdata(path)
        filt = next(f for f in FILTERS if f.lower() in path.name)
        lo, hi = np.nanpercentile(data, [0.5, 99.9])
        x = np.clip((np.nan_to_num(data, nan=lo) - lo) / (hi - lo), 0, 1)
        x = np.arcsinh(x / soft) / np.arcsinh(1 / soft)
        # FITS rows run bottom-up; PNG rows run top-down.
        img = Image.fromarray((x[::-1] * 255).round().astype(np.uint8), "L")
        img.save(dest / f"{filt.lower()}.png", optimize=True)
        print(f"  {filt}: {img.width}x{img.height} -> {dest / f'{filt.lower()}.png'}")


if __name__ == "__main__":
    app()
