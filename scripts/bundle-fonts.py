"""Reproduce the local Google Fonts pack. Run explicitly, not during normal builds."""
import sys
import re
import hashlib
import json
import subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from fontTools.ttLib import TTFont
REV='ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9'
BASE=f'https://raw.githubusercontent.com/google/fonts/{REV}/ofl/'
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'engine/public/type'
OUT.mkdir(exist_ok=True,parents=True)
FAMILIES = """
manrope montserrat roboto robotomono jetbrainsmono ptsans ptserif opensans
onest golostext unbounded mulish rubik comfortaa oswald literata lora playfairdisplay
cormorantgaramond merriweather sourcesans3 sourceserif4 sourcecodepro ibmplexsans
nunito nunitosans raleway jost russoone yesevaone caveat firasans dmsans spacegrotesk
worksans poppins plusjakartasans archivo bebasneue delagothicone play intertight
wixmadefordisplay notosans notoserif sofiasans urbanist bricolagegrotesque
""".split()

def read(slug,filename,target=None):
    if target and target.exists(): return target.read_bytes()
    url=BASE+slug+'/'+quote(filename)
    data=subprocess.run(['curl','-fsSL','--connect-timeout','6','--max-time','35','--retry','2','--retry-all-errors',url],
        stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
    if target:
        target.parent.mkdir(exist_ok=True,parents=True)
        target.write_bytes(data)
    return data

def fetch(slug):
    try:
        folder=OUT/slug
        src=read(slug,'METADATA.pb').decode()
        if 'license: "OFL"' not in src: raise RuntimeError('No OFL licence')
        license_text=read(slug,'OFL.txt',folder/'OFL.txt').decode()
        if 'OPEN FONT LICENSE' not in license_text.upper(): raise ValueError('Missing licence')
        files=re.findall(r'filename: "([^"/]+\.ttf)"',src)
        name=re.search(r'^name: "([^"]+)"',src).group(1)
        if not files:raise ValueError('No ttf files')
        entries=[]
        for i,filename in enumerate(files):
            filename_disk=slug+'-'+str(i)+'.ttf'
            path=folder/filename_disk
            data=read(slug,filename,path)
            assert data[:4] in (b'\0\1\0\0',b'true',b'OTTO')
            font=TTFont(path)
            names=font['name']
            g=font.getBestCmap()
            axes={ax.axisTag:[ax.minValue,ax.maxValue] for ax in font['fvar'].axes} if 'fvar' in font else {}
            entry=dict(path='/type/'+slug+'/'+filename_disk,style=names.getBestSubFamilyName() or 'Regular',postscript=names.getDebugName(6),
              weight=font['OS/2'].usWeightClass,italic=bool(font['OS/2'].fsSelection&1),weightAxis=axes.get('wght'),source=filename,
              sha256=hashlib.sha256(data).hexdigest(),size=len(data))
            entries.append(entry)
        print(name,len(files),flush=True)
        return dict(family=name,url='https://github.com/google/fonts/tree/'+REV+'/ofl/'+slug,
            license='/type/'+slug+'/OFL.txt',cyrillic=all(ord(c) in g for c in 'ШрифтЯ'),files=entries)
    except Exception as error:print(slug,'failed',str(error)[:225],file=sys.stderr,flush=True)

with ThreadPoolExecutor(max_workers=6) as pool:
    entries=sorted(filter(None,pool.map(fetch,FAMILIES)),key=lambda a:a['family'])
if len(entries)<25:raise SystemExit('Not enough fonts')
out=ROOT/'engine/src/app/editor/fonts/pack.json'
out.write_text(json.dumps(entries,indent=2,ensure_ascii=False)+'\n')
print(f"{len(entries)} families, {sum(e['cyrillic'] for e in entries)} Cyrillic, {sum(len(e['files']) for e in entries)} font files")
