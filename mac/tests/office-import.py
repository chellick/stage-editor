"""Generate an independent PPTX, compare Stage with isolated LibreOffice, and test edits.

Needs Python with python-pptx, NumPy and Pillow. Use the same CLI Python for office-fixture.py.
No files or addresses supplied by the user are read. Only generated files are opened by Office.
"""
from pathlib import Path
from subprocess import run
from sys import executable
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def execute(*command):
    run(command, cwd=ROOT / 'engine', timeout=120, check=True)


def check_images(out):
    def load(name, page):
        img = Image.open(out / f'{name}-{page}.png').convert('RGB')
        assert abs(img.width - 960) < 2 and abs(img.height - 720) < 2
        # The PDF converter omits live video, so compare only the cropped photo there.
        return np.asarray(img).astype('int16')[:720, :(514 if page == 5 else 960)]

    # Bounds are intentionally loose enough to allow font and antialiasing differences.
    for number, maximum in enumerate((9, 5, 11, 6, 8, 11), 1):
        reference = load('office', number)
        actual = load('stage', number)
        error = np.abs(actual - reference)
        print(f'Slide {number}: mean absolute RGB error {error.mean():.2f}/255, '
              f'{100 * (error.max(axis=2) > 35).mean():.2f}% of pixels differ over 35')
        assert error.mean() < maximum, (number, error.mean())


def main():
    with TemporaryDirectory(prefix='office-generated-', dir=ROOT / '.work') as folder:
        out = Path(folder)
        original = out / 'independent.pptx'
        execute(executable, Path(__file__).with_name('office-fixture.py').resolve(), original)
        with ZipFile(original) as parts:
            assert not any('vba' in name.lower() or 'externalLinks' in name for name in parts.namelist())
            for rel in (n for n in parts.namelist() if n.endswith('.rels')):
                for link in parts.read(rel).split(b'<Relationship '):
                    if b'TargetMode="External"' in link:
                        assert b'/hyperlink"' in link and b'https://example.org/quarter' in link
        execute('soffice', '-env:UserInstallation=' + (out / 'profile').as_uri(),
                '--headless', '--norestore', '--nologo', '--convert-to', 'pdf', '--outdir', out,
                original)
        execute('pdftoppm', '-scale-to', '960', '-png', out / 'independent.pdf', out / 'office')
        execute('bun', '-e', r"""
          import assert from 'node:assert/strict'
          import {readPPTXDocument} from './packages/core/src/io/formats/pptx/import'
          import {renderNodesToPPTX} from './packages/core/src/io/formats/pptx/export'
          import {headlessRenderNodes} from './packages/core/src/io/formats/raster/headless'
          import {fontManager} from './packages/core/src/text/font/manager'
          import {readChart,readTable} from '@open-pencil/core/io'
          import {exportFigFile,parseFigFile} from '@open-pencil/core/io/formats/fig'
          import {slideRows,timedBuild,readLayerLink,readSlideMedia} from '@open-pencil/scene-graph/slides'
          import {textListItems} from '@open-pencil/scene-graph/text'
          import {videoAssetKey} from '@open-pencil/scene-graph/images'
          import {initCodec} from '@open-pencil/kiwi/fig/codec'
          const dir=process.argv[1]
          const requests=[]
          const originalFetch=globalThis.fetch
          globalThis.fetch=(url,options)=>{
            if(/^https?:/.test(String(url?.url??url))){
              requests.push('remote')
              throw new Error('Remote request not allowed')
            }
            return originalFetch(url,options)
          }
          fontManager.setOnlineFontProviders({google:false,bunny:false})
          for(const style of ['Regular','Bold','Italic','Bold Italic']){
            const filename='/System/Library/Fonts/Supplemental/Arial'+(style==='Regular'?'':' '+style)+'.ttf'
            const data=await Bun.file(filename).arrayBuffer()
            await fontManager.markLoaded('Arial',style==='Italic'?'Regular Italic':style,data)
          }
          await initCodec()
          const bytes=await Bun.file(dir+'/independent.pptx').bytes()
          const graph=readPPTXDocument({data:bytes})
          const clip=await Bun.file('tests/fixtures/media/red-blue.webm').bytes()
          function check(graph,round){
            const page=graph.getPages()[0]
            const slides=slideRows(graph,page.id).flat()
            assert.equal(slides.length,6)
            const layers=(i)=>graph.getChildren(slides[i].id)
            const text=layers(0).find(node=>node.text.startsWith('Priority'))
            const markers=textListItems(text.text,text.textParagraphs).map(i=>i.marker)
            assert.deepEqual(markers,['•','–','–','•','1.','2.'])
            assert(text.styleRuns.some(r=>r.style.hyperlink?.value==='https://example.org/quarter'))
            const linked=layers(0).find(node=>readLayerLink(node))
            assert.equal(readLayerLink(linked).value,slides[3].id)
            const portfolio=layers(1).find(n=>n.name==='Portfolio')
            const ring=graph.getChildren(portfolio.id).find(n=>n.name==='DONUT')
            assert.equal(ring.vectorNetwork.regions[0].loops.length,2)
            assert.equal(ring.vectorNetwork.vertices.length,8)
            const charts=layers(2).map(readChart).filter(Boolean)
            assert.deepEqual(charts.map(c=>c.kind),['column','line','bar','donut'])
            assert.deepEqual(charts[1].series[0].values,[-3,1,-2,5])
            assert(charts.every(c=>c.office?.legend==='b'))
            assert.equal(charts[3].office.hole,.5)
            const table=layers(3).map(readTable).find(Boolean)
            assert.equal(table.cells['0:0'].colSpan,2)
            assert.equal(table.rows[4][3],'114')
            assert.equal(table.lines,'all')
            const media=layers(4).map(readSlideMedia).find(Boolean)
            assert.equal(media.mime,'video/webm')
            assert.deepEqual(Buffer.from(graph.images.get(videoAssetKey(media.hash))), Buffer.from(clip))
            const builds=timedBuild(graph,slides[5].id)
            assert.deepEqual(builds.map(s=>s.onClick),[true,true,true])
            assert.deepEqual(builds.flatMap(s=>s.layers.map(l=>[l.start,l.seconds])),[[0,.45],[.06,.5],[.12,.55]])
            for(const [i,s]of slides.entries()){
              assert(s.slide.notes.includes('Chapter '+(i+1)))
              assert(s.slide.notes.includes('Ответить на вопросы'))
              assert.deepEqual(s.slide.notesFormat.marks.map(m=>m.format),[1,2,8])
              assert.equal(s.slide.notesFormat.lists.length,2)
            }
            console.log('Verified',round)
            return {page,slides}
          }
          const {page,slides}=check(graph,'independent')
          for(const [i,s]of slides.entries()){
             const image=await headlessRenderNodes(graph,page.id,[s.id],{scale:960/s.width,format:'PNG'})
             assert(image)
             await Bun.write(dir+'/stage-'+(i+1)+'.png',image)
          }
          const archive=await exportFigFile(graph)
          const loaded=await parseFigFile(archive.slice().buffer)
          const {page:sheet,slides:restored}=check(loaded,'deck')
          const exported=await renderNodesToPPTX(loaded,sheet.id,restored.map(n=>n.id))
          assert(exported)
          check(readPPTXDocument({data:exported}),'pptx')
          await Bun.write(dir+'/exported.pptx',exported)
          assert.deepEqual(requests,[])
        """, out)
        check_images(out)
        execute('soffice', '-env:UserInstallation=' + (out / 'profile').as_uri(),
                '--headless', '--norestore', '--nologo', '--convert-to', 'odp', '--outdir', out,
                out / 'exported.pptx')
        with ZipFile(out / 'exported.odp') as odp:
            xml = odp.read('content.xml')
            assert xml.count(b'<draw:g ') >= 2
            assert xml.count(b'<draw:path ') + xml.count(b'<draw:custom-shape ') >= 11
            assert b'Recruit the team' in xml
            assert b'Quarterly field report' in xml
            assert b'Discuss the estimates' in xml
        print('Generated Office import, .deck, PPTX and external Impress consumer PASS')


if __name__ == '__main__':
    main()
