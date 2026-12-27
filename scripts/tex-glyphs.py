"""Small Cyrillic outline supplement for the TeX SVG font (Inter, OFL)."""
import json
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

font = TTFont('engine/packages/core/assets/InterVariable.ttf')
glyphs = font.getGlyphSet()
scale = 885 / font['head'].unitsPerEm
result = {}
for code, name in sorted(font.getBestCmap().items()):
    if not (0x400 <= code <= 0x52F or code in (0x20BD,0x2116,0x20B8,0x20B4,0xA7,0xAB,0xBB)):
        continue
    glyph = glyphs[name]
    pen = SVGPathPen(glyphs, ntos=lambda n: str(round(n)))
    glyph.draw(TransformPen(pen, (scale, 0, 0, scale, 0, 0)))
    path = pen.getCommands()
    if not path.startswith('M') or not path.endswith('Z'):
        continue
    bounds = BoundsPen(glyphs)
    glyph.draw(bounds)
    height = max(0, bounds.bounds[3])
    depth = max(0, -bounds.bounds[1])
    result[code] = [*(round(v*scale/1000, 4) for v in (height,depth,glyph.width)), {'p':path[1:-1]}]
print(json.dumps(result, separators=(',',':')))
