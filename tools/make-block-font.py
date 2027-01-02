"""Draws src/renderer/src/assets/blocks.woff: the block elements of Unicode (U+2580-259F, but the
shades), which terminals are expected to draw and few fonts have in full. Claude Code draws its
mascot with them. Needs fonttools; only run again to change the drawings.

    python tools/make-block-font.py
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

# The proportions of the usual monospaced fonts (Consolas, Cascadia Mono, DejaVu Sans Mono), so
# that each block meets its neighbours.
UNITS, WIDTH, BOTTOM, TOP = 2000, 1172, -480, 1860
HEIGHT = TOP - BOTTOM


def box(x0, y0, x1, y1):
    """A rectangle, in shares of the cell from its bottom left."""
    return tuple(round(v) for v in (x0 * WIDTH, BOTTOM + y0 * HEIGHT, x1 * WIDTH, BOTTOM + y1 * HEIGHT))


UL, UR, LL, LR = box(0, 0.5, 0.5, 1), box(0.5, 0.5, 1, 1), box(0, 0, 0.5, 0.5), box(0.5, 0, 1, 0.5)
BLOCKS = {0x2580: [box(0, 0.5, 1, 1)], 0x2590: [box(0.5, 0, 1, 1)]}
BLOCKS |= {0x2580 + n: [box(0, 0, 1, n / 8)] for n in range(1, 9)}
BLOCKS |= {0x2588 + n: [box(0, 0, 1 - n / 8, 1)] for n in range(1, 8)}
BLOCKS |= {0x2594: [box(0, 7 / 8, 1, 1)], 0x2595: [box(7 / 8, 0, 1, 1)]}
BLOCKS |= {
    0x2596: [LL],
    0x2597: [LR],
    0x2598: [UL],
    0x2599: [UL, LL, LR],
    0x259A: [UL, LR],
    0x259B: [UL, UR, LL],
    0x259C: [UL, UR, LR],
    0x259D: [UR],
    0x259E: [UR, LL],
    0x259F: [UR, LL, LR],
}


def glyph(boxes):
    pen = TTGlyphPen(None)
    for x0, y0, x1, y1 in boxes:
        pen.moveTo((x0, y0))
        for point in ((x0, y1), (x1, y1), (x1, y0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


names = {code: f'uni{code:04X}' for code in sorted(BLOCKS)}
glyphs = {'.notdef': glyph([])} | {names[code]: glyph(BLOCKS[code]) for code in names}
font = FontBuilder(UNITS, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap(names)
font.setupGlyf(glyphs)
# The left margin has to match the drawing: with zero, the right halves are moved to the left.
left = {names[code]: min(x0 for x0, *_ in BLOCKS[code]) for code in names}
font.setupHorizontalMetrics({name: (WIDTH, left.get(name, 0)) for name in glyphs})
font.setupHorizontalHeader(ascent=TOP, descent=BOTTOM)
font.setupNameTable({'familyName': 'Aurelium Blocks', 'styleName': 'Regular'})
font.setupOS2(sTypoAscender=TOP, sTypoDescender=BOTTOM, usWinAscent=TOP, usWinDescent=-BOTTOM)
font.setupPost()
font.font.flavor = 'woff'
out = Path(__file__).parent.parent / 'src/renderer/src/assets/blocks.woff'
out.parent.mkdir(exist_ok=True)
font.save(out)
print(out, out.stat().st_size)
