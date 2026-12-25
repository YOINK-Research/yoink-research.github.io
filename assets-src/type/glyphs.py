"""Extract overlap-free outlines for every piece of type that lives in WebGL.
Output: src/stage/type-data.json  { id: { w, h, asc, d } }  units: cap-height = 1, y up, origin = baseline-left."""
import json
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
TMP = tempfile.gettempdir()
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.boundsPen import BoundsPen
import pathops
RF=ROOT+'/node_modules/@fontsource-variable/roboto-flex/files/roboto-flex-latin-full-normal.woff2'
pin=dict(opsz=144,GRAD=0,slnt=0,XOPQ=96,YOPQ=79,XTRA=468,YTUC=712,YTLC=514,YTAS=750,YTDE=-203,YTFI=738)
cache={}
def font(w,wg=1000):
    k=(w,wg)
    if k not in cache:
        f=TTFont(RF); f=instancer.instantiateVariableFont(f,{**pin,'wdth':w,'wght':wg}); f.flavor=None; f.save(f'{TMP}/rf_{w}_{wg}.ttf'); cache[k]=TTFont(f'{TMP}/rf_{w}_{wg}.ttf')
    return cache[k]
def kern(f,a,b):
    # pair kerning from GPOS via hb if present; fall back to zero
    return 0
try:
    import uharfbuzz as hb
except Exception: hb=None
def flat(d,n=10):
    import re
    pts=[];cur=(0,0);start=(0,0);segs=[]
    for op,a in re.findall(r'([MLQCZ])([^MLQCZ]*)',d):
        v=[float(q) for q in a.split()]
        if op=='M': cur=start=(v[0],v[1])
        elif op=='L': segs.append((cur,(v[0],v[1]))); cur=(v[0],v[1])
        elif op=='Q':
            p0=cur
            for i in range(1,n+1):
                t=i/n; q=((1-t)**2*p0[0]+2*t*(1-t)*v[0]+t*t*v[2],(1-t)**2*p0[1]+2*t*(1-t)*v[1]+t*t*v[3]); segs.append((cur,q)); cur=q
        elif op=='Z':
            if cur!=start: segs.append((cur,start)); cur=start
    return segs
def profile(d,ys):
    L=[1e9]*len(ys);R=[-1e9]*len(ys)
    for (x0,y0),(x1,y1) in flat(d):
        if y0>y1: x0,y0,x1,y1=x1,y1,x0,y0
        for i,y in enumerate(ys):
            if y0<=y<=y1:
                x=x0 if y1==y0 else x0+(x1-x0)*(y-y0)/(y1-y0)
                for xx in ((x0,x1) if y1==y0 else (x,)): L[i]=min(L[i],xx); R[i]=max(R[i],xx)
    return L,R
def refit(gl,gap,cap):
    """Tight-not-touching: every pair sits exactly `gap` cap-heights apart at its closest scanline."""
    import re
    ys=[i/60-.14 for i in range(72)]
    pos=0;out=[];prev=None
    for g in gl:
        L,R=profile(g['d'],ys)
        if prev is None: dx=-g['x0']
        else:
            pL,pR,pdx,px1=prev
            ds=[L[i]-(pR[i]+pdx) for i in range(len(ys)) if L[i]<1e8 and pR[i]>-1e8]
            # neighbours a little above and below count too, so diagonals do not collide
            for k in (1,2):
                ds+=[L[i]-(pR[i+k]+pdx) for i in range(len(ys)-k) if L[i]<1e8 and pR[i+k]>-1e8]+[L[i+k]-(pR[i]+pdx) for i in range(len(ys)-k) if L[i+k]<1e8 and pR[i]>-1e8]
            dx=(gap-min(ds)) if ds else (px1+gap-g['x0'])
            if g.get('sp'): dx+=.32
        d=re.sub(r'([MLQC])([^MLQCZ]*)',lambda m:m[1]+' '.join('%g'%(round(float(v)+dx,4) if i%2==0 else float(v)) for i,v in enumerate(m[2].split())),g['d'])
        n=dict(g,d=d,x0=round(g['x0']+dx,4),x1=round(g['x1']+dx,4)); n.pop('sp',None); out.append(n); prev=(L,R,dx,n['x1'])
    b=[min(g['x0'] for g in out)*cap,min(g['y0'] for g in out)*cap,max(g['x1'] for g in out)*cap,max(g['y1'] for g in out)*cap]
    return out,b
def layout(text,w,track=0.0,wg=1000,fit=None):
    f=font(w,wg); gs=f.getGlyphSet(); cm=f.getBestCmap(); upm=f['head'].unitsPerEm; cap=f['OS/2'].sCapHeight or 1456
    x=0; out=[]; b=[1e9,1e9,-1e9,-1e9]
    if hb:
        blob=hb.Blob.from_file_path(f'{TMP}/rf_{w}_{wg}.ttf'); face=hb.Face(blob); hf=hb.Font(face); buf=hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(hf,buf,{'kern':True}); adv=[p.x_advance for p in buf.glyph_positions]
    else: adv=[gs[cm[ord(c)]].width for c in text]
    glyphs=[]
    sp=False
    for c,a in zip(text,adv):
        g=cm[ord(c)]
        path=pathops.Path(); gs[g].draw(path.getPen(glyphSet=gs)); path.simplify(fix_winding=True,keep_starting_points=False)
        cmds=[]
        def P(p): return (round((p[0]+x)/cap,4),round(p[1]/cap,4))
        for op,pts in path.segments:
            if op=='moveTo': cmds.append('M%g %g'%P(pts[0]))
            elif op=='lineTo': cmds.append('L%g %g'%P(pts[0]))
            elif op=='qCurveTo':
                # expand implied on-curve points
                for i in range(len(pts)-1):
                    c0=pts[i]; e=pts[i+1] if i==len(pts)-2 else ((pts[i][0]+pts[i+1][0])/2,(pts[i][1]+pts[i+1][1])/2)
                    cmds.append('Q%g %g %g %g'%(P(c0)+P(e)))
            elif op=='curveTo': cmds.append('C%g %g %g %g %g %g'%(P(pts[0])+P(pts[1])+P(pts[2])))
            elif op in('closePath','endPath'): cmds.append('Z')
        if cmds:
            bb=path.bounds
            glyphs.append({**({'sp':1} if sp else {}),'c':c,'x0':round((bb[0]+x)/cap,4),'x1':round((bb[2]+x)/cap,4),'y0':round(bb[1]/cap,4),'y1':round(bb[3]/cap,4),'d':''.join(cmds)})
            sp=False
            b=[min(b[0],bb[0]+x),min(b[1],bb[1]),max(b[2],bb[2]+x),max(b[3],bb[3])]
        if not cmds: sp=True
        x+=a+track*cap
    if fit is not None: glyphs,b=refit(glyphs,fit,cap)
    return {'x0':round(b[0]/cap,4),'x1':round(b[2]/cap,4),'y0':round(b[1]/cap,4),'y1':round(b[3]/cap,4),'g':glyphs}
SPEC={
 'their':('THEIR',151,.036),'silicon':('SILICON.',62,.036),
 'our':('OUR',151,.036),'rules':('RULES.',47,.036),
 'yoink':('YOINK.',30,.03),'end':('END',151,.036),'start':('START',60,.036),'oflife':('OF LIFE.',100,.036),'scm1':('OUR SUPPLY',110,.034),'scm2':('CHAIN RUNS',113,.034),'scm3':('BACKWARDS.',82,.034),'lg1':('YOINK',100,.05),'lg2':('RESEARCH',100,.05),
 'y1':('Y1.',125,.05),'introducing':('INTRODUCING',85,.03),
 'n256':('256',138,.045),'n64':('64',151,.05),'n2048':('2,048',112,.04),'n1024':('1,024',112,.04),
}
FLOOR=['SILICON','FABRICATION','PACKAGING','BOARD','ASSEMBLY','ENTERPRISE','DEPLOYMENT','DEPRECIATION','DECOMMISSIONING','DISPOSAL','YOINK','HARDWARE','ANALYSIS','RUNTIME','DEVELOPMENT','KERNEL','ENGINEERING','UNINTENDED','APPLICATIONS']
if __name__=='__main__':
    out={k:layout(t,w,0,1000,g) for k,(t,w,g) in SPEC.items()}
    for t in FLOOR: out['f.'+t]=layout(t,70,0,1000,.045)
    s=json.dumps(out,separators=(',',':')); open(ROOT+'/src/stage/type-data.json','w').write(s); print(len(s))
    for k in SPEC: print(k,out[k]['x0'],out[k]['x1'],out[k]['y0'],out[k]['y1'],[ (g['c'],g['x0'],g['x1']) for g in out[k]['g']][:8])
