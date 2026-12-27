"""Build Stage's offline type library from the pinned Google Fonts repository.
The TTF files are preserved byte for byte in individually deflated blocks.
Every distributed family is accompanied by its original license and source URL.
"""
import argparse
import hashlib
import io
import json
import re
import subprocess
import struct
import zipfile
import zlib
from pathlib import Path
from collections import defaultdict

from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parents[1]
CACHE = HERE/'.work/gf'
REVISION = 'ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9'
PREFIX = f'fonts-{REVISION}/'
SOURCE = f'https://github.com/google/fonts/tree/{REVISION}/'
ALPHABET = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
LICENCES = ['OFL.txt','UFL.txt','LICENSE.txt','LICENCE.txt','COPYRIGHT.txt','NOTICE.txt','NOTICE']
CATEGORIES = {'SANS_SERIF':'sans','SERIF':'serif','HANDWRITING':'hand','DISPLAY':'display','MONOSPACE':'mono','SYMBOLS':'symbols'}


def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',',':'))+'\n')


def meta(text,key,default=''):
    match=re.search(r'^'+key+r': "([^"]+)"',text,re.M)
    return match.group(1).strip() if match else default


def raw_deflate(raw,entry,data):
    if entry.compress_type != zipfile.ZIP_DEFLATED:
        block=zlib.compressobj(5,zlib.DEFLATED,-15)
        return block.compress(data)+block.flush()
    raw.seek(entry.header_offset+26)
    name,extra=struct.unpack('<HH',raw.read(4))
    raw.seek(name+extra,1)
    block=raw.read(entry.compress_size)
    if len(block)!=entry.compress_size: raise ValueError('Bad archive')
    return block


def describe_face(zipped,raw,slug,filename,file_id):
    zipname=PREFIX+slug+'/'+filename
    info=zipped.getinfo(zipname)
    if not 0 < info.file_size < 64*1024*1024: raise ValueError('Unsupported size')
    data=zipped.read(info)
    if data[:4] not in (b'\0\1\0\0',b'true',b'OTTO'): raise ValueError('Not SFNT')
    font=TTFont(io.BytesIO(data),lazy=True)
    names=font['name']
    os2=font['OS/2']
    cyrillic=False
    if os2.usLastCharIndex>=0x44f:
        g=font.getBestCmap() or {}
        cyrillic=all(ord(c) in g for c in ALPHABET+ALPHABET.lower())
    axis=None
    if 'fvar' in font:
        axis=next(([round(a.minValue),round(a.maxValue)] for a in font['fvar'].axes if a.axisTag=='wght'),None)
    props=dict(path=f'/stage-fonts/{file_id}.ttf',style=names.getBestSubFamilyName() or 'Regular',
        postscript=names.getDebugName(6) or '',weight=os2.usWeightClass,italic=bool(os2.fsSelection&1),
        weightAxis=axis,normalWidth=os2.usWidthClass==5,size=len(data))
    font.close()
    checksum=hashlib.sha256(data).hexdigest()
    block=raw_deflate(raw,info,data)
    return props,cyrillic,checksum,block


def extra_source():
    source=HERE/'scripts/google'
    families=json.loads((source/'sources.json').read_text())
    temp=io.BytesIO()
    with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for row in families:
            for filename,entry in row['files'].items():
                url=entry['url']
                if not re.fullmatch(r'https://fonts\.gstatic\.com/s/[\w./-]+\.ttf',url): raise ValueError(url)
                if Path(filename).name!=filename: raise ValueError(filename)
                path=CACHE/filename
                if not path.is_file():
                    subprocess.run(['curl','-fsSL','--connect-timeout','20','--max-time','90','--retry','3',url,'-o',str(path)],check=True)
                data=path.read_bytes()
                if hashlib.sha256(data).hexdigest()!=entry['sha256']: raise ValueError(filename)
                z.writestr(PREFIX+'extra/'+row['slug']+'/'+filename,data)
    return families,temp


def build(archive,out):
    base=json.loads((HERE/'engine/src/app/editor/fonts/pack.json').read_text())
    existing={row['url'].rsplit('/',1)[1] for row in base}
    existing.add('inter')
    more,temp=extra_source()
    existing.update(item['slug'] for item in more)
    out.mkdir(exist_ok=True,parents=True)
    names=defaultdict(set)
    licenses=[]
    index=[]
    catalog=[]
    bad=[]
    with zipfile.ZipFile(archive) as zipped,archive.open('rb') as raw,(out/'type.bin').open('wb') as bundle:
        for path in zipped.namelist():
            if not path.startswith(PREFIX):raise ValueError('Expected the pinned Google Fonts snapshot')
            parts=path[len(PREFIX):].split('/')
            if len(parts)==3 and parts[0] in ('ofl','apache','ufl'):
                names['/'.join(parts[:2])].add(parts[-1])
        for slug,entries in sorted(names.items()):
            folder=slug.split('/')[1]
            if folder in existing or folder.endswith('test') or 'METADATA.pb' not in entries: continue
            def load(path): return zipped.read(PREFIX+slug+'/'+path).decode('utf-8-sig')
            text=load('METADATA.pb')
            family=meta(text,'name')
            if not family or family.startswith('.'):continue
            category=CATEGORIES.get(meta(text,'category'),'other')
            license_keys=[k for k in LICENCES if k in entries]
            if not any(k in license_keys for k in LICENCES[:4]):
                bad.append((slug,'missing family license'))
                continue
            source_files=list(dict.fromkeys(re.findall(r'filename: "([^"/]+\.ttf)"',text)))
            files=[]
            cyrillic=False
            for filename in source_files:
                if filename not in entries:continue
                try:
                    face,supported,digest,block=describe_face(zipped,raw,slug,filename,len(index))
                except Exception as error:
                    bad.append((slug+'/'+filename,str(error)[:150]))
                    continue
                index.append([bundle.tell(),len(block),face['size'],digest])
                bundle.write(block)
                cyrillic=cyrillic or supported
                files.append(face)
            if not files:continue
            licenses.append('\n\n'+'='*64+'\n'+family+'\n'+SOURCE+slug+'\n\n')
            for license_name in license_keys:
                licenses.append(license_name+'\n\n'+load(license_name)+'\n')
            catalog.append(dict(family=family,category=category,cyrillic=cyrillic,files=files))
            if len(catalog)%250==0:print(len(catalog),'families',len(index),'files',round(bundle.tell()/2**20),'MiB',flush=True)
        with zipfile.ZipFile(temp) as additional,io.BytesIO(temp.getvalue()) as source:
            for row in more:
                files=[]
                cyrillic=False
                for filename in row['files']:
                    face,supported,digest,block=describe_face(additional,source,'extra/'+row['slug'],filename,len(index))
                    index.append([bundle.tell(),len(block),face['size'],digest])
                    bundle.write(block)
                    cyrillic=cyrillic or supported
                    files.append(face)
                license_text=(HERE/'scripts/google'/(row['slug']+'.OFL.txt')).read_text()
                licenses.append('\n\n'+'='*64+'\n'+row['family']+'\n'+row['url']+'\n\n'+license_text)
                catalog.append(dict(family=row['family'],category=CATEGORIES.get(row['category'],'other'),cyrillic=cyrillic,files=files))
    catalog.sort(key=lambda row:row['family'].casefold())
    if len(catalog)<1800:raise ValueError('Incomplete library')
    save_json(out/'index.json',index)
    save_json(out/'catalog.json',catalog)
    (out/'Font licenses.txt').write_text('Stage · Google Fonts\nOriginal unmodified font files from '+SOURCE+'\n'+''.join(licenses))
    save_json(CACHE/'skipped.json',bad)
    rows=base+catalog
    print(len(rows),'families',sum(f['cyrillic'] for f in rows),'Cyrillic',sum(len(f['files']) for f in rows),'faces')
    print(len(bad),'skipped entries',bad[:8])
    print('Packed size',round((out/'type.bin').stat().st_size/2**20),'MiB')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--archive',type=Path,default=CACHE/'google-fonts.zip')
    parser.add_argument('--output',type=Path,default=CACHE/'packed')
    opts=parser.parse_args()
    build(opts.archive,opts.output)
