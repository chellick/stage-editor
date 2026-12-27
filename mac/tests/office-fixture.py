"""Generate an independent macro-free fixture. Requires python-pptx (tested with 1.0.2)."""
from pathlib import Path
from sys import argv
from zipfile import ZipFile

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[2] / "engine"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
INK = '162949'
BLUE = '3067CA'
TEAL = '009F90'
AMBER = 'FFB334'
RED = 'D64B52'
GRAY = '62718B'


def color(rgb):
    return RGBColor.from_string(rgb)


def run(paragraph, text, size, rgb=INK, bold=False, italic=False):
    item = paragraph.add_run()
    item.text = text
    item.font.name = 'Arial'
    item.font.size = Pt(size)
    item.font.color.rgb = color(rgb)
    item.font.bold = bold
    item.font.italic = italic
    return item


def box(page, x, y, w, h):
    return page.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))


def heading(page, text):
    item = box(page, .42, .25, 9.2, .75)
    run(item.text_frame.paragraphs[0], text, 32, INK, True)
    return item


def paragraph_style(para, tag, **attrs):
    child = OxmlElement('a:' + tag)
    child.attrib.update(attrs)
    para._p.get_or_add_pPr().append(child)


def notes(page, index):
    note = page.notes_slide.notes_text_frame
    run(note.paragraphs[0], f'Chapter {index}  ', 14, INK, True)
    run(note.paragraphs[0], 'Discuss the estimates.', 14, INK, italic=True)
    para = note.add_paragraph()
    paragraph_style(para, 'buChar', char='•')
    run(para, 'Speaker only', 14).font.underline = True
    para = note.add_paragraph()
    paragraph_style(para, 'buChar', char='•')
    run(para, 'Ответить на вопросы', 14)


def report(deck, page):
    page.shapes.title.text = 'Quarterly field report'
    body = page.placeholders[1].text_frame
    para = body.paragraphs[0]
    run(para, 'Priority ', 23, INK, True)
    run(para, 'customers', 23, BLUE, italic=True)
    para = body.add_paragraph()
    para.level = 1
    run(para, 'Local operators and distributors', 19)
    para = body.add_paragraph()
    para.level = 1
    run(para, 'Teams buying a second subscription', 19)
    para = body.add_paragraph()
    run(para, 'Deliverables', 23, INK, True)
    for i, line in enumerate(('Share the baseline', 'Agree on a delivery date')):
        para = body.add_paragraph()
        para.level = 1
        paragraph_style(para, 'buAutoNum', type='arabicPeriod')
        run(para, line, 19, TEAL)
    para = body.add_paragraph()
    para.space_before = Pt(24)
    paragraph_style(para, 'buNone')
    link = run(para, 'Get the full report', 16, BLUE)
    link.hyperlink.address = 'https://example.org/quarter'
    link.font.underline = True
    para.add_line_break()
    run(para, 'Internal distribution', 13, GRAY, italic=True)
    page.shapes.title.click_action.target_slide = deck.slides[3]


def shape(owner, kind, x, y, w, h, fill):
    item = owner.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    item.fill.solid()
    item.fill.fore_color.rgb = color(fill)
    item.line.fill.background()
    item.shadow.inherit = False
    return item


def diagrams(page):
    heading(page, 'Portfolio review')
    outer = page.shapes.add_group_shape()
    outer.name = 'Portfolio'
    inner = outer.shapes.add_group_shape()
    inner.name = 'Steps'
    for i, text in enumerate(('Design', 'Test', 'Measure')):
        item = shape(inner, MSO_SHAPE.CHEVRON, .4 + i * 2.92, 1.3, 3.2, 1, (BLUE, TEAL, INK)[i])
        item.name = text
        run(item.text_frame.paragraphs[0], text, 17, 'FFFFFF', True)
    kinds = ('STAR_5_POINT', 'DONUT', 'OCTAGON', 'PENTAGON', 'HEXAGON')
    for i, kind in enumerate(kinds):
        item = shape(outer, getattr(MSO_SHAPE, kind), .65 + i * 1.86, 2.85, 1.4, 1.4,
                     (AMBER, BLUE, RED, INK, TEAL)[i])
        item.name = kind
    arrow = shape(outer, MSO_SHAPE.RIGHT_ARROW, .7, 4.9, 3.9, 1.2, BLUE)
    arrow.adjustments[0] = .7
    arrow.adjustments[1] = .8
    arrow.rotation = 12
    star = shape(outer, MSO_SHAPE.STAR_8_POINT, 5, 4.9, 1.8, 1.2, TEAL)
    star.rotation = 8
    shape(outer, MSO_SHAPE.HEART, 7.4, 4.9, 1.8, 1.25, RED)
    # Group coordinate space differs from the outer slide.
    outer.width = Inches(8.7)
    outer.height = Inches(5.1)
    outer.left = Inches(.65)
    outer.top = Inches(1.45)
    outer.rotation = 355


def chart(page, kind, title, x, y, values, names=('West', 'East')):
    data = CategoryChartData()
    data.categories = ('Q1', 'Q2', 'Q3', 'Q4')
    for name, points in zip(names, values):
        data.add_series(name, points)
    item = page.shapes.add_chart(kind, Inches(x), Inches(y), Inches(4.5), Inches(2.85), data)
    graph = item.chart
    graph.has_title = True
    run(graph.chart_title.text_frame.paragraphs[0], title, 15, INK, True)
    graph.has_legend = True
    graph.legend.position = XL_LEGEND_POSITION.BOTTOM
    graph.legend.include_in_layout = False
    graph.font.size = Pt(11)
    graph.font.name = 'Arial'
    for i, line in enumerate(graph.series):
        if kind == XL_CHART_TYPE.DOUGHNUT:
            continue
        rgb = TEAL if i == 0 else BLUE
        if kind == XL_CHART_TYPE.LINE:
            line.format.line.color.rgb = color(rgb)
        else:
            line.format.fill.solid()
            line.format.fill.fore_color.rgb = color(rgb)
    return item


def data_views(page):
    heading(page, 'Regional growth')
    chart(page, XL_CHART_TYPE.COLUMN_CLUSTERED, 'Sales', .4, 1.1, ((5, 7, 9, 11), (4, 4, 6, 8)))
    chart(page, XL_CHART_TYPE.LINE, 'Weekly change', 5.1, 1.1, ((-3, 1, -2, 5), (3, 4, 0, -4)))
    chart(page, XL_CHART_TYPE.BAR_CLUSTERED, 'Revenue', .4, 4.23, ((8, 6, 3, 2), (3, 4, 5, 2)))
    chart(page, XL_CHART_TYPE.DOUGHNUT, 'Revenue mix', 5.1, 4.23, ((15, 20, 35, 30),))


def tables(page):
    heading(page, 'Partner activity')
    frame = page.shapes.add_table(5, 4, Inches(.5), Inches(1.4), Inches(9), Inches(4.9))
    table = frame.table
    table.cell(0, 0).merge(table.cell(0, 1))
    table.cell(0, 2).merge(table.cell(0, 3))
    rows = [('Accounts', '', 'Contracts', ''), ('Country', 'Region', 'New', 'Renewed'),
            ('Japan', 'APAC', '23', '98'), ('Brazil', 'LATAM', '31', '107'),
            ('Finland', 'Nordics', '47', '114')]
    for r, values in enumerate(rows):
        for c, text in enumerate(values):
            cell = table.cell(r, c)
            if cell.is_spanned:
                continue
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            cell.fill.fore_color.rgb = color(INK if r == 0 else (TEAL if r == 1 else ('F5F6F9', 'DFE6EF')[r % 2]))
            run(cell.text_frame.paragraphs[0], text, 16, 'FFFFFF' if r < 2 else INK, bold=r < 2)


def pictures(page):
    heading(page, 'Meet the team')
    poster = ROOT / 'public/orbit-cover.jpg'
    photo = page.shapes.add_picture(str(poster), Inches(.8), Inches(1.65), Inches(4.3), Inches(4.7))
    photo.crop_left, photo.crop_right, photo.crop_top, photo.crop_bottom = .2, .3, .04, .18
    photo.rotation = 354
    movie = page.shapes.add_movie(str(ROOT / 'tests/fixtures/media/red-blue.webm'),
                                  Inches(5.42), Inches(1.8), Inches(4.14), Inches(2.33),
                                  str(poster), mime_type='video/webm')
    movie.name = 'Field interview'
    run(box(page, 5.4, 4.5, 4.2, .8).text_frame.paragraphs[0], 'Watch the interview', 17, INK, True)



def animated_list(page):
    page.shapes.title.text = 'Implementation plan'
    item = page.placeholders[1]
    item.name = 'Milestones'
    body = item.text_frame
    for i, line in enumerate(('Recruit the team', 'Design a pilot', 'Set a launch date')):
        para = body.add_paragraph() if i else body.paragraphs[0]
        paragraph_style(para, 'buAutoNum', type='arabicPeriod')
        run(para, line, 22, (INK, TEAL, BLUE)[i], bold=i == 0)
    # Native paragraph builds. There is deliberately no Stage metadata in this deck.
    def part(parent, tag, **attrs):
        return etree.SubElement(parent, P + tag, {k: str(v) for k, v in attrs.items()})

    transition = part(page._element, 'transition', spd='med')
    part(transition, 'fade')
    timing = part(page._element, 'timing')
    tree = part(part(timing, 'tnLst'), 'par')
    root = part(tree, 'cTn', id=1, dur='indefinite', restart='never', nodeType='tmRoot')
    sequence = part(part(root, 'childTnLst'), 'seq', concurrent=1, nextAc='seek')
    main = part(sequence, 'cTn', id=2, dur='indefinite', nodeType='mainSeq')
    steps = part(main, 'childTnLst')
    for i in range(3):
        base = 3 + i * 5
        group = part(part(steps, 'par'), 'cTn', id=base, fill='hold')
        part(part(group, 'stCondLst'), 'cond', delay='indefinite')
        wrapper = part(part(part(group, 'childTnLst'), 'par'), 'cTn', id=base+1, fill='hold')
        part(part(wrapper, 'stCondLst'), 'cond', delay=0)
        effect = part(part(part(wrapper, 'childTnLst'), 'par'), 'cTn', id=base+2, nodeType='clickEffect',
                      presetID=10, presetClass='entr', presetSubtype=0, fill='hold', grpId=0)
        part(part(effect, 'stCondLst'), 'cond', delay=i*60)
        fade = part(part(effect, 'childTnLst'), 'animEffect', transition='in', filter='fade')
        behavior = part(fade, 'cBhvr')
        part(behavior, 'cTn', id=base+3, dur=450+i*50)
        target = part(part(behavior, 'tgtEl'), 'spTgt', spid=item.shape_id)
        part(part(target, 'txEl'), 'pRg', st=i, end=i)
    for event, action in [('prevCondLst', 'onPrev'), ('nextCondLst', 'onNext')]:
        cond = part(part(sequence, event), 'cond', evt=action, delay=0)
        part(part(cond, 'tgtEl'), 'sldTgt')
    part(part(timing, 'bldLst'), 'bldP', spid=item.shape_id, grpId=0, build='p', bldLvl=1)


def main(dest):
    deck = Presentation()
    pages = [deck.slides.add_slide(deck.slide_layouts[index]) for index in (1, 6, 6, 6, 6, 1)]
    report(deck, pages[0])
    diagrams(pages[1])
    data_views(pages[2])
    tables(pages[3])
    pictures(pages[4])
    animated_list(pages[5])
    for i, page in enumerate(pages):
        notes(page, i + 1)
    deck.save(dest)
    # Use one installed typeface across both renderers, including the inherited master styles.
    with ZipFile(dest) as zip_in:
        entries = [(key, zip_in.read(key)) for key in zip_in.infolist()]
    with ZipFile(dest, 'w') as zip_out:
        for key, data in entries:
            if key.filename == 'ppt/theme/theme1.xml':
                theme = etree.fromstring(data)
                for latin in theme.findall('.//' + A + 'latin'):
                    latin.set('typeface', 'Arial')
                data = etree.tostring(theme, xml_declaration=True, encoding='UTF-8', standalone=True)
            zip_out.writestr(key, data)


if __name__ == '__main__':
    main(Path(argv[1]))
