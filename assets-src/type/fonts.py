"""Subset and pin Roboto Flex / Fragment Mono for the site."""
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
TMP = tempfile.gettempdir()
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
RF=ROOT+'/node_modules/@fontsource-variable/roboto-flex/files/'
FM=ROOT+'/node_modules/@fontsource/fragment-mono/files/'
OUT=ROOT+'/public/fonts/'
os.makedirs(OUT,exist_ok=True)
def sub(font,unicodes,out,feats=('kern','liga','tnum','lnum','case','ss01'),inst=None):
    o=subset.Options(); o.flavor='woff2'; o.layout_features=list(feats); o.name_IDs=[0,1,2,3,4,5,6,13,14]; o.notdef_outline=True; o.hinting=False; o.drop_tables+=['MVAR'] if False else []
    s=subset.Subsetter(o); s.populate(unicodes=unicodes); s.subset(font)
    if inst:
        font.flavor=None; font.save(TMP+'/_s.ttf'); font=instancer.instantiateVariableFont(TTFont(TMP+'/_s.ttf'),inst)
    font.flavor='woff2'; font.save(out); print(os.path.basename(out),os.path.getsize(out))
ascii_=list(range(0x20,0x7f))+[0xA0,0xD7,0xB7,0xB0,0xA9,0x2013,0x2014,0x2018,0x2019,0x201C,0x201D,0x2026,0x2212,0x00B2]
pinD=dict(opsz=144,GRAD=0,slnt=0,XOPQ=96,YOPQ=79,XTRA=468,YTUC=712,YTLC=514,YTAS=750,YTDE=-203,YTFI=738)
pinT=dict(pinD,opsz=14)
f=TTFont(RF+'roboto-flex-latin-full-normal.woff2'); sub(f,ascii_,OUT+'display.woff2',inst={**pinD,'wght':(600,1000,1000),'wdth':(25,100,151)})
f=TTFont(RF+'roboto-flex-latin-ext-full-normal.woff2'); sub(f,[0x20A9],OUT+'display-won.woff2',inst={**pinD,'wght':(600,1000,1000),'wdth':(25,100,151)})
f=TTFont(RF+'roboto-flex-latin-full-normal.woff2'); sub(f,ascii_,OUT+'text.woff2',inst={**pinT,'wght':(400,400,700),'wdth':100})
f=TTFont(FM+'fragment-mono-latin-400-normal.woff2'); sub(f,ascii_+[0xB1,0x2190,0x2191,0x2193,0x2264,0x2265,0x2248],OUT+'mono.woff2',feats=('kern',))
f=TTFont(FM+'fragment-mono-extra-400-normal.woff2'); c=f.getBestCmap(); print('extra has', [hex(x) for x in (0x2192,0x2190,0x2197,0x2264,0x2265,0x2248,0x2500,0x25A0,0x2588,0x20A9) if x in c]); sub(f,[x for x in (0x2192,0x2190,0x2191,0x2193,0x2197,0x2264,0x2265,0x2248,0x2500) if x in c],OUT+'mono-sym.woff2',feats=())
