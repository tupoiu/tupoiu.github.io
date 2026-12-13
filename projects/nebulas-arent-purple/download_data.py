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


def query(proposal, provenance):
    # MAST rejected the narrower query with provenance_name. This shape works.
    print(f"querying MAST: proposal={proposal} provenance={provenance}")
    obs = Observations.query_criteria(object_name="M1", radius="0.1 deg", filters=FILTERS)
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


OUT = Path("/mirror-storage/nebulas-arent-purple")
MANIFEST = Path(__file__).with_name("manifest.csv")
app = typer.Typer(help=__doc__, no_args_is_help=True)


class DataSet(str, Enum):
    quick = "quick"
    wfpc2_1999 = "wfpc2-1999"
    wfc3_2024 = "wfc3-2024"


@app.command("probe")
def probe_cmd():
    """Query MAST and write manifest.csv. Slow: several minutes."""
    rows = [*wfpc2_rows(), *wfc3_rows()]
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
def trim_cmd(dataset: DataSet, out: Path = OUT, max_side: int = 2048):
    """Crop and bin OUT/raw/<set>/*.fits into OUT/trimmed/<set>/."""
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


@app.command("export-f32")
def export_f32_cmd(dataset: DataSet, out: Path = OUT):
    """Write OUT/trimmed/<set>/*.fits as float32 .f32 + .json into OUT/export/<set>/."""
    paths = sorted((out / "trimmed" / dataset.value).glob("*_trim.fits"))
    if not paths:
        print(f"no trimmed files for {dataset.value}; run trim first")
        raise typer.Exit(1)
    dest = out / "export" / dataset.value
    dest.mkdir(parents=True, exist_ok=True)
    index = []
    for path in paths:
        header = fits.getheader(path)
        # Rows flipped so row 0 is the top of the image, as canvas expects.
        data = fits.getdata(path).astype("<f4")[::-1]
        raw_path = out / "raw" / dataset.value / path.name.replace("_trim.fits", ".fits")
        raw0, raw_sci = fits.getheader(raw_path, 0), fits.getheader(raw_path, "SCI")
        raw = lambda key: raw_sci.get(key, raw0.get(key))
        finite = data[np.isfinite(data)]
        stem = path.name.removesuffix("_trim.fits")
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
def export_cmd(dataset: DataSet, out: Path = OUT, soft: float = 0.05):
    """Write OUT/trimmed/<set>/*.fits as 8-bit PNGs into data/<set>/ for the page.

    Each filter gets its own asinh stretch between its 0.5 and 99.9 percentiles.
    The page does the rest of the tone work.
    """
    from PIL import Image

    dest = Path(__file__).with_name("data") / dataset.value
    dest.mkdir(parents=True, exist_ok=True)
    for path in sorted((out / "trimmed" / dataset.value).glob("*_trim.fits")):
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
