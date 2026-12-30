"""Rebuild the two label fonts after npm ci. Not needed by npm build.

Uses Python 3, fonttools 4.61.1 and brotli 1.2.0 and uharfbuzz 0.57.0.
The complete Fontsource faces and OFL notices remain in the application.
"""
from io import BytesIO
from pathlib import Path
from string import ascii_lowercase, digits

import uharfbuzz as hb
from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
output = root / "src/fonts"
output.mkdir(parents=True, exist_ok=True)

# Include the English exhibition labels, month names, film and print numbers,
# and the lettering in the postmark. Keep the reference shapes for automatic
# hinting (including H, E, Z, O, U, Q and e, u, v). Removing those contours
# can shift a stroke by a pixel even when all advances still match.
ranges = {
    "caveat": ascii_lowercase + "ACDEFGHJKLMNOPQSTUZ" + digits + " ,-./·–",
    "cormorant-garamond": digits + " %+,-./:ABCLNdeghilnotuv·×–—•",
}


# Shape every handwritten phrase, including the pieces a font engine may
# see after a line break. Before introducing new Caveat captions add them
# here. Normal label codepoints and automatic hinting references stay intact.
LABELS = (
    # Marks, Header, Home, StoryAlbum, Album, HomeLinks, Diptychs, DeskObjects,
    # Gallery, LightTable, PhotoRibbon, TimeHead, Departure, Growth, Future, footer
    'Childhood in Light', 'Childhood', 'Side by side', 'Photographic diary',
    'Through my eyes', 'Through their eyes', 'Little artists', 'Growing up',
    'The Memory Line', 'Dear future', 'Dear future,', 'To the future',
    # Screening, Matinee, Prism, Compare
    'Little cinema', 'Star Cinema', 'Paper plane', 'Childhood in motion', 'Kaleidoscope',
    'Double exposure', 'Childhood by the sea',
    # Day
    'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December',
    # DryingLine, PhotoWall, GrowthReel. Dynamic fields are decimal digits and periods.
    'No. ', 'No. 01', 'No. 0123456789', '01', '0123456789', '2025.12.03',
)
WEIGHTS = (400, 420, 450, 500, 550, 600, 700)
LANGUAGES = ('en', 'zh-cn')
FEATURES = ({}, {'liga': False}, {'calt': False}, {'liga': False, 'calt': False})


def load(data):
    return TTFont(BytesIO(data), recalcTimestamp=False, recalcBBoxes=False)


def face(data):
    tt = load(data)
    tt.flavor = None
    out = BytesIO()
    tt.save(out)
    return hb.Face(out.getvalue())


def layout(source, samples):
    src = face(source)
    for weight in WEIGHTS:
        font = hb.Font(src)
        font.set_variations({'wght': weight})
        for language in LANGUAGES:
            for mode, features in enumerate(FEATURES):
                for text in samples:
                    buf = hb.Buffer()
                    buf.add_str(text)
                    buf.direction = 'ltr'
                    buf.script = 'latn'
                    buf.language = language
                    hb.shape(font, buf, features)
                    yield (weight, language, mode, text), tuple(
                        (i.codepoint, i.cluster, p.x_advance, p.y_advance, p.x_offset, p.y_offset)
                        for i, p in zip(buf.glyph_infos, buf.glyph_positions)
                    )


def trim(source, gids):
    tt = load(source)
    opts = subset.Options()
    opts.layout_closure = False
    opts.retain_gids = True
    opts.layout_features = ['calt', 'liga', 'locl', 'kern', 'lnum', 'tnum']
    opts.name_IDs = ['*']
    opts.name_languages = ['*']
    pick = subset.Subsetter(options=opts)
    pick.populate(unicodes=set(tt.getBestCmap()), gids=gids)
    pick.subset(tt)
    out = BytesIO()
    tt.save(out)
    return out.getvalue()


def outlines(tt, gids, weight):
    gs = tt.getGlyphSet(location={'wght': weight})
    order = tt.getGlyphOrder()
    for gid in sorted(gids):
        glyph = gs[order[gid]]
        pen = DecomposingRecordingPen(gs)
        glyph.draw(pen)
        yield gid, glyph.width, pen.value


def handwriting(source):
    old = load(source)
    cmap = old.getBestCmap()
    assert set(map(ord, ''.join(LABELS))) <= set(cmap)
    samples = sorted({text[a:b] for text in LABELS
                      for a in range(len(text)) for b in range(a + 1, len(text) + 1)})
    gids = {row[0] for _, value in layout(source, samples) for row in value}
    assert 0 not in gids
    nominal = {old.getGlyphID(g) for g in cmap.values()}
    candidate = trim(source, gids)
    new = load(candidate)
    assert new.getBestCmap() == cmap
    assert all(new.getGlyphID(name) == old.getGlyphID(name) for name in cmap.values())
    checks = 0
    results = zip(layout(source, samples), layout(candidate, samples), strict=True)
    for before, after in results:
        assert before == after, (before, after)
        checks += 1
    for w in WEIGHTS:
        assert list(outlines(old, nominal | gids, w)) == list(outlines(new, nominal | gids, w)), w
    print(f"Caveat  {checks} shaping tests  {len(source)} → {len(candidate)} bytes")
    return candidate


def unicode_range(text):
    runs = []
    for value in sorted(set(map(ord, text))):
        if not runs or value != runs[-1][1] + 1:
            runs.append([value, value])
        else:
            runs[-1][1] = value
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


for family, labels in ranges.items():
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
    if family == 'caveat':
        target.write_bytes(handwriting(target.read_bytes()))
    assert set(TTFont(target).getBestCmap()) == set(map(ord, labels))
    print(f"{family}   {unicode_range(labels)}")
