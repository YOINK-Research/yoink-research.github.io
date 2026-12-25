"""OUR / RULES. as a signed distance field, laid out on the 100 x 100 die."""
import json,re,numpy as np,cairocffi as cairo
from scipy.ndimage import distance_transform_edt
from PIL import Image
import os, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
TMP = tempfile.gettempdir()
T=json.load(open(ROOT+'/src/stage/type-data.json'))
S=4096; N=1024; ctx_s=cairo.ImageSurface(cairo.FORMAT_A8,S,S); c=cairo.Context(ctx_s)
def draw(word,x0,y_base,cap):
    w=T[word]
    for g in w['g']:
        for op,a in re.findall(r'([MLQCZ])([^MLQCZ]*)',g['d']):
            v=[float(q) for q in a.split()]
            P=lambda i:((x0+(v[i]-w['x0'])*cap),(y_base-v[i+1]*cap))
            if op=='M': c.move_to(*P(0)); cur=P(0)
            elif op=='L': c.line_to(*P(0)); cur=P(0)
            elif op=='Q':
                q,e=P(0),P(2); c.curve_to(cur[0]+2/3*(q[0]-cur[0]),cur[1]+2/3*(q[1]-cur[1]),e[0]+2/3*(q[0]-e[0]),e[1]+2/3*(q[1]-e[1]),*e); cur=e
            else: c.close_path()
    c.fill()
W=92.; u=S/100.
cap1=W/(T['our']['x1']-T['our']['x0']); cap2=W/(T['rules']['x1']-T['rules']['x0']); gap=1.25
tot=cap1+cap2+gap; top=(100-tot)/2
draw('our',(100-W)/2*u,(top+cap1)*u,cap1*u); draw('rules',(100-W)/2*u,(top+cap1+gap+cap2)*u,cap2*u)
ctx_s.flush(); a=np.frombuffer(ctx_s.get_data(),np.uint8).reshape(S,ctx_s.get_stride())[:,:S]>127
d=distance_transform_edt(a)-distance_transform_edt(~a)
d=d.reshape(N,S//N,N,S//N).mean((1,3))/(S/N)  # texels
o=np.clip(128+d*127/8,0,255).astype(np.uint8)
Image.fromarray(o).save(ROOT+'/public/tex/our-rules.webp',lossless=True); print(cap1,cap2,tot,os.path.getsize(ROOT+'/public/tex/our-rules.webp'))
