"""Build the Simplified Chinese heading font from the pinned Google Fonts TTF."""

import argparse
import hashlib
import re
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "src/app/fonts/noto-serif-sc.woff2"
SOURCE_HASH = "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9"
CJK = re.compile(r"[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]")
EXTRA = "「」『』，。！？、：；（）《》【】"


def characters():
    chars = set(EXTRA)
    for folder in ("src/app", "src/components"):
        for path in (ROOT / folder).rglob("*"):
            if path.suffix in {".ts", ".tsx"}:
                chars.update(CJK.findall(path.read_text(encoding="utf-8")))
    return {ord(c) for c in chars}


def verify(font, required):
    missing = required.difference(font.getBestCmap())
    if missing:
        raise ValueError("Missing characters: " + "".join(map(chr, sorted(missing))))


def build(source, required):
    data = source.read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE_HASH:
        raise ValueError("Use the Noto Serif SC revision in src/app/fonts/README.md")
    font = TTFont(BytesIO(data), recalcTimestamp=False)
    verify(font, required)
    options = subset.Options()
    options.hinting = False
    options.name_IDs.extend([13, 14])
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=required)
    subsetter.subset(font)
    instantiateVariableFont(font, {"wght": (500, 600)}, inplace=True)
    font.flavor = "woff2"
    output = BytesIO()
    font.save(output)
    verify(TTFont(BytesIO(output.getvalue())), required)
    DEST.write_bytes(output.getvalue())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, help="Source TTF. Omit to check coverage.")
    args = parser.parse_args()
    required = characters()
    if args.source:
        build(args.source, required)
    verify(TTFont(DEST), required)
    print(f"{len(required)} CJK characters covered, {DEST.stat().st_size} bytes")
