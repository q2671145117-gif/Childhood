"""Build the two small Latin ranges served first. Not needed by npm build.

After npm ci, use Python 3, fonttools 4.57.0 and brotli 1.1.0.
The original faces and OFL notices remain in the application.
"""
from pathlib import Path
from string import ascii_letters, digits

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
output = root / "src/fonts"
output.mkdir(parents=True, exist_ok=True)
labels = ascii_letters + digits + " .,-:;/!?(\u0027’“”\u0022)&+·–\u00a0‘—•…×#%_@=−°"
for family in ("caveat", "cormorant-garamond"):
    source = root / "node_modules/@fontsource-variable" / family / "files" / f"{family}-latin-wght-normal.woff2"
    target = output / f"{family}-labels.woff2"
    subset.main([
        str(source),
        "--output-file=" + str(target),
        "--flavor=woff2",
        "--layout-features=calt,liga,locl,kern,lnum,tnum",
        "--text=" + labels,
        "--name-IDs=*",
        "--name-languages=*",
    ])
    assert set(TTFont(target).getBestCmap()) == set(map(ord, labels))
