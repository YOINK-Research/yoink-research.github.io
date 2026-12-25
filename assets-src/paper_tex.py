"""Folded sheet: RG slope, B occlusion and dirt. Tiled by nothing, used once."""
import numpy as np, os
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
W,H=1024,1448; r=np.random.default_rng(500000)
y,x=np.mgrid[0:H,0:W].astype(np.float32); X=x/W; Y=y/H*(H/W)
h=np.zeros((H,W),np.float32); dirt=np.zeros((H,W),np.float32)
# fibre
f=gaussian_filter(r.standard_normal((H,W)),1.0); f/=f.std(); f2=gaussian_filter(r.standard_normal((H,W)),(2.2,5.5)); f2/=f2.std(); h+=f*.00005+f2*.00009
# slow cockle from humidity
c=zoom(r.standard_normal((7,5)),(H/7,W/5),order=3)[:H,:W]; h+=gaussian_filter(c,40)*.012
# crumple: ridges between random facets
pts=r.uniform(0,1,(46,2))*[1.1,1.55]-[.05,.05]; d=np.full((2,H,W),9.,np.float32)
for px,py in pts:
    q=np.hypot(X-px,Y-py); m=q<d[0]; d[1]=np.where(m,d[0],np.minimum(d[1],q)); d[0]=np.where(m,q,d[0])
ridge=np.exp(-((d[1]-d[0])/.010)**2); mask=np.clip(gaussian_filter(r.standard_normal((H,W)),90)*160+.15,0,1); h+=gaussian_filter(ridge*mask,1.2)*.0021
# letter folds, one of them reopened badly
def fold(pos,axis,amp,wid,sgn,wob):
    global h,dirt
    t=(X if axis=='v' else Y); s=(Y if axis=='v' else X); n=np.interp(s,np.linspace(0,1.45,40),np.cumsum(r.standard_normal(40))*wob); q=t-pos-n
    h+=sgn*amp*np.exp(-np.abs(q)/wid); h+=np.where(q>0,1,-1)*0; dirt+=np.exp(-(q/.0016)**2)*(.35+.65*np.clip(np.interp(s*30%1.45,np.linspace(0,1.45,200),r.uniform(-.3,1.2,200)),0,1))
fold(.4715,'h',.0125,.05,1,.0005); fold(.9430,'h',.0115,.05,-1,.0005); fold(.5,'v',.0085,.04,1,.0004)
gx=np.gradient(h,1/W,axis=1); gy=np.gradient(h,1/W,axis=0)
ao=gaussian_filter(h,14)-h; ao=np.clip(ao/.006,0,1)
b=np.clip(1-.35*ao-.5*np.clip(dirt,0,1),0,1); sp=(r.random((H,W))>.99985).astype(np.float32); sp=gaussian_filter(sp,1.1)*6; b-=np.clip(sp,0,.5)
e=np.minimum(np.minimum(X,1-X),np.minimum(Y,H/W-Y)); b-=.10*np.exp(-e/.012)
o=np.stack([np.clip(128+gx*300,0,255),np.clip(128+gy*300,0,255),np.clip(b*255,0,255)],-1).astype(np.uint8)
Image.fromarray(o).save(ROOT + '/public/tex/paper.webp', quality=80, method=6)
