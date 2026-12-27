"""Render locally generated QR codes, meshes and motifs with Impress and Stage."""
from json import loads
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def execute(*command):
    run(command, cwd=ROOT / 'engine', timeout=120, check=True)


def main():
    with TemporaryDirectory(prefix='office-art-', dir=ROOT / '.work') as folder:
        out = Path(folder)
        execute('bun', '-e', r"""
          import assert from 'node:assert/strict'
          import {create} from 'qrcode'
          import {generate,motifs,startMesh,startQR,startPattern} from './src/app/editor/slides/graphics/art'
          import {createDocumentGraph} from './packages/core/src/editor/document-settings'
          import {renderNodesToPPTX} from './packages/core/src/io/formats/pptx/export'
          import {readPPTXDocument} from './packages/core/src/io/formats/pptx/import'
          import {headlessRenderNodes} from './packages/core/src/io/formats/raster/headless'
          import {svgToVectorPaths,createVectorFrameChildren} from '@open-pencil/core/vector'
          import {slideRows} from '@open-pencil/scene-graph/slides'
          import {createMeshPaint,withMeshPaints,meshOfPaint} from '@open-pencil/scene-graph/mesh'
          const dir=process.argv[1]
          const graph=createDocumentGraph('slides','light')
          const page=graph.getPages()[0]
          const ids=[]
          function root(){
            const s=graph.createNode('FRAME',page.id,{width:1024,height:1024,clipsContent:true,fills:[]})
            ids.push(s.id)
            return s
          }
          const codes=[]
          for(const cfg of [
            ...[10,75,300,1024].map(n=>({...startQR(),text:'x'.repeat(n)})),
            ...motifs.map(motif=>({...startPattern(),motif}))
          ]){
            const s=root()
            const art=generate(cfg,16/9)
            assert(art)
            const width=960,height=cfg.type==='qr'?960:540
            if(cfg.type==='qr'){
              const {modules}=create(cfg.text,{errorCorrectionLevel:cfg.level})
              codes.push({n:cfg.text.length,size:modules.size,pad:cfg.pad,bits:[...modules.data]})
            }
            const frame=graph.createNode('FRAME',s.id,{x:32,y:32,width,height,clipsContent:true,fills:[]})
            const paths=svgToVectorPaths(art.svg,{width,height})
            createVectorFrameChildren(graph,frame.id,paths,{x:32,y:32,width,height,offsetX:0,offsetY:0})
          }
          await Bun.write(dir+'/codes.json',JSON.stringify(codes))
          const {paint,mesh}=createMeshPaint(startMesh('aurora'))
          graph.createNode('RECTANGLE',root().id,{x:32,y:32,width:960,height:540,fills:[paint],
            pluginData:withMeshPaints({pluginData:[]},[paint],[mesh])})
          const data=await renderNodesToPPTX(graph,page.id,ids,{onStats:stats=>assert.equal(stats.fallback,0)})
          await Bun.write(dir+'/art.pptx',data)
          const imported=readPPTXDocument({data})
          const owner=imported.getPages()[0]
          const slides=slideRows(imported,owner.id).flat()
          assert.equal(slides.length,11)
          for(const [i,s]of slides.entries()){
             const [g]=imported.getChildren(s.id)
             if(i===10)assert.deepEqual(meshOfPaint(g,g.fills[0]).mesh,mesh.mesh)
             else assert.deepEqual(imported.getChildren(g.id).map(n=>n.type),['VECTOR','VECTOR'])
             if(i<4)continue
             const img=await headlessRenderNodes(imported,owner.id,[s.id],{scale:480/s.width,format:'PNG'})
             assert(img)
             await Bun.write(dir+'/stage-'+(i+1)+'.png',img)
          }
        """, out)
        execute('soffice', '-env:UserInstallation=' + (out / 'profile').as_uri(),
                '--headless', '--norestore', '--nologo', '--convert-to', 'pdf', '--outdir', out,
                out / 'art.pptx')
        execute('pdftoppm', '-scale-to', '960', '-png', out / 'art.pdf', out / 'office')
        for index, code in enumerate(loads((out / 'codes.json').read_text()), 1):
            image = Image.open(out / f'office-{index:02}.png').convert('L')
            size, pad = code['size'], code['pad']
            pos = [int(image.width / 1024 * (32 + (i + pad + .5) * 960 / (size + pad * 2)))
                   for i in range(-pad, size + pad)]
            observed = np.asarray(image)[np.ix_(pos, pos)] < 130
            expected = np.pad(np.array(code['bits'], dtype=bool).reshape(size, size), pad)
            assert np.array_equal(observed, expected), (index, np.sum(observed != expected))
            print('QR', code['n'], 'characters,', size * size, 'modules and quiet zone verified')
        for index in range(5, 12):
            office = Image.open(out / f'office-{index:02}.png').convert('RGB').resize((480, 480))
            stage = Image.open(out / f'stage-{index}.png').convert('RGBA')
            white = Image.new('RGB', stage.size, 'white')
            white.paste(stage, mask=stage.getchannel('A'))
            error = np.abs(np.asarray(office).astype('int16') - np.asarray(white)).mean()
            print(f'Artwork {index}: mean absolute RGB error {error:.2f}/255')
            assert error < 9


if __name__ == '__main__':
    main()
