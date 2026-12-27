"""Generate local, macro-free PowerPoint, import via isolated Impress, verify timing and colors."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as XML
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def execute(*argv):
    run(argv, cwd=ROOT / 'engine', timeout=90, check=True)


def check_odp(path):
    with ZipFile(path) as data:
        slide = XML.fromstring(data.read('content.xml')).find('.//{*}page')
    sequence = slide.find('.//{*}seq')
    begin = '{urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0}begin'
    node_type = '{urn:oasis:names:tc:opendocument:xmlns:presentation:1.0}node-type'
    steps = sequence.findall('./{*}par')
    assert [step.get(begin) for step in steps] == ['0s', 'next', 'next', 'next']
    effects = [n for n in sequence.findall('.//{*}par') if n.get(node_type)]
    assert [n.get(begin) for n in effects] == ['0.14s', '0.12s', '0.18s', '1.11s', '0.21s', '0.1s']
    assert [n.get(node_type) for n in effects] == [
        'after-previous', 'on-click', 'with-previous', 'after-previous', 'on-click', 'on-click'
    ]
    assert any('Keep grouped text editable' in ''.join(n.itertext()) for n in slide.findall('.//{*}g'))


def check_paint(path):
    image = Image.open(path).convert('RGB')
    assert image.width == 800 and abs(image.height - 450) < 2
    for point, expected in {
        (65, 220): (34, 85, 255), (200, 220): (113, 212, 192), (325, 220): (242, 184, 75),
        (535, 245): (34, 85, 255), (535, 164): (216, 186, 90), (700, 220): (191, 191, 191)
    }.items():
        actual = image.getpixel(point)
        assert all(abs(a - b) <= 20 for a, b in zip(actual, expected)), (point, actual, expected)
    title = image.crop((45, 326, 390, 390))
    pixels = title.get_flattened_data() if hasattr(title, "get_flattened_data") else title.getdata()
    assert any(b - r > 100 for r, g, b in pixels), 'blue side of gradient title'
    # The title occupies only the left half of the box and never reaches the amber stop.
    assert any(g - r > 75 and g > 175 for r, g, b in pixels), 'teal side of gradient title'
    assert not any(r - b > 110 for r, g, b in pixels), 'gradient stretched over text instead of box'


def main():
    with TemporaryDirectory(prefix='office-', dir=ROOT / '.work') as tmp:
        base = Path(tmp)
        out = base / 'roundtrip'
        out.mkdir()
        execute('bun', '-e', """
            import assert from 'node:assert/strict'
            import {interoperabilitySample} from './packages/core/tests/io/formats/pptx/export/interop'
            import {renderNodesToPPTX} from './packages/core/src/io/formats/pptx/export'
            const {graph, page, slides} = interoperabilitySample()
            import {createSlide,CHART_KINDS} from '@open-pencil/scene-graph/slides'
            import {renderChart} from '@open-pencil/core/io'
            const table=createSlide(graph,slides[0].parentId)
            slides.push(table)
            graph.updateNode(table.id,{width:1600,height:900})
            for (const [i,kind] of CHART_KINDS.entries()){
              const frame=graph.createNode('FRAME',table.id,{
                x:36+525*(i%3),y:26+440*Math.floor(i/3),width:480,height:396,name:kind
              })
              renderChart(graph,frame,{kind,title:'Revenue '+kind,labels:['Spring','Summer','Autumn'],
                series:[{name:'2026',color:'#3768CC',values:[250,125,170]}]})
            }
            const data = await renderNodesToPPTX(graph,page.id,slides.map(s=>s.id),{
              onStats: stats => {console.log(stats);assert.equal(stats.fallback, 0);assert.equal(stats.editable, 21)}
            })
            assert.ok(data)
            await Bun.write(process.argv[1],data)
        """, base / 'motion.pptx')
        for source, target in [(base / 'motion.pptx', 'odp'), (base / 'motion.pptx', 'pdf'),
                               (out / 'motion.odp', 'pptx')]:
            execute('soffice', '-env:UserInstallation=' + (base / 'profile').as_uri(),
                    '--headless', '--norestore', '--nologo', '--convert-to', target,
                    '--outdir', out, source)
        check_odp(out / 'motion.odp')
        execute('pdftoppm', '-scale-to', '800', '-png', out / 'motion.pdf', out / 'motion')
        check_paint(out / 'motion-2.png')
        execute('bun', '-e', """
            import assert from 'node:assert/strict'
            import {slideRows,timedBuild} from '@open-pencil/scene-graph/slides'
            import {readPPTXDocument} from './packages/core/src/io/formats/pptx/import'
            const graph = readPPTXDocument({data: await Bun.file(process.argv[1]).bytes()})
            const slides = slideRows(graph,graph.getPages()[0].id).flat()
            import {readChart} from '@open-pencil/core/io'
            import {CHART_KINDS} from '@open-pencil/scene-graph/slides'
            assert.equal(slides.length, 3)
            const charts=graph.getChildren(slides[2].id).map(readChart).filter(Boolean)
            console.log('Reimported Impress charts',charts.map(c=>c.kind))
            assert.deepEqual(charts.map(c=>c.kind),Array.from(CHART_KINDS))
            for(const chart of charts){
               assert.deepEqual(chart.labels,['Spring','Summer','Autumn'])
               assert.deepEqual(chart.series[0].values,[250,125,170])
               assert.equal(chart.title,'Revenue '+chart.kind)
            }
            const steps = timedBuild(graph,slides[0].id)
            assert.deepEqual(steps.map(s=>s.onClick), [false,true,true,true])
            const fx=steps.flatMap(s=>s.layers)
            assert.deepEqual(fx.map(v=>Math.round(v.start*1000)),[140,120,180,1110,210,100])
            assert.deepEqual(fx.map(v=>Math.round(v.seconds*1000)),[240,810,380,500,660,500])
            assert.equal(fx[4].step.animation.phase, 'OUT')
            assert.equal(graph.getChildren(fx[5].id)[1].text, 'Keep grouped text editable')
            console.log('Reimported Impress PPTX', fx.map(v=>v.step.animation.style), 'PASS')
        """, out / 'motion.pptx')


if __name__ == '__main__':
    main()
