"""Board artwork: R copper under mask, G silkscreen, B bare vias. Invented routing, planar mapped from above."""
import cairocffi as cairo, numpy as np, random, math, os
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
W,H=2048,768; X0,X1,Y0,Y1=-1.335,1.335,-0.5006,0.5006
r=random.Random(11)
def surf():
    s=cairo.ImageSurface(cairo.FORMAT_A8,W,H); c=cairo.Context(s); c.scale(W/(X1-X0),-H/(Y1-Y0)); c.translate(-X0,-Y1); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND); return s,c
def arr(s): s.flush(); return np.frombuffer(s.get_data(),np.uint8).reshape(H,s.get_stride())[:,:W].copy()
cu,c=surf(); sk,k=surf(); vi,v=surf()
def via(x,y,rad=.0032): v.arc(x,y,rad,0,2*math.pi); v.fill()
def bundle(x,y,dx,dy,n,pitch,pts,w=.0028):
    """n parallel traces following relative 45-degree segments"""
    nx,ny=(0,1) if dx else (1,0)
    for i in range(n):
        o=(i-(n-1)/2)*pitch; px,py=x+nx*o,y+ny*o; c.move_to(px,py)
        for (a,b,sh) in pts:
            px+=a+(sh*o if a else 0); py+=b+(sh*o if b else 0); c.line_to(px,py)
        c.set_line_width(w); c.stroke(); via(px,py)
        if i%2: via(x+nx*o,y+ny*o,.0026)
# memory/host bundles: package to edge connector and out to the left
for i in range(4):
    bundle(-0.31,.02+i*.055,-1,0,7,.0062,[(-.05-.03*i,0,0),(-.05,.05,0),(-.05,0,0)])
for i in range(8):  # differential pairs: up from the x8 edge, 45 degrees, into the package without crossing
    x=-.83+i*.060; yt=-.285+.030*(7-i)
    for q in(-.0036,.0036):
        c.set_line_width(.003); c.move_to(x+q,-.492); c.line_to(x+q,yt-.05-q*.5); c.line_to(x+.05+q*.5,yt-q); c.line_to(-.312,yt-q); c.stroke()
    for t in range(3): via(x+.013,-.465+.028*t,.0028)
for (x,y,n,pt) in ((-.62,.16,9,[(.10,0,0),(.08,-.08,0),(.12,0,0)]),(-.69,-.11,8,[(.12,0,0),(.05,.05,0),(.20,0,0)]),(-.80,.16,6,[(-.10,0,0),(-.06,.06,0),(-.12,0,0)]),(-.79,-.11,6,[(-.14,0,0),(-.04,-.04,0),(-.12,0,0)]),(.985,-.165,7,[(.06,0,0),(.05,.05,0),(.10,0,0)]),(.915,-.165,6,[(-.03,0,0),(-.0,0,0),(-.05,0,0)])):
    bundle(x,y,1,0,n,.0066,pt)
for g in range(46):
    x=r.uniform(-1.25,1.22); y=r.uniform(-.45,.45)
    if (abs(x)<.40 and abs(y)<.40) or (x<-.25 and y<-.1): continue
    d=r.choice(((1,0),(-1,0),(0,1),(0,-1))); L=r.uniform(.05,.22); j=r.uniform(.02,.06)*r.choice((-1,1)); n=r.choice((1,1,2,3,4))
    p=[(d[0]*L,d[1]*L,0),(d[0]*abs(j) if d[0] else j,d[1]*abs(j) if d[1] else j,0),(d[0]*L*.6,d[1]*L*.6,0)]
    bundle(x,y,d[0],d[1],n,.0066,p,.0026)
# power pours right of the package
c.set_source_rgba(1,1,1,.5)
for y0,y1 in((-.44,-.02),(.02,.44)):
    c.rectangle(.33,y0,.17,y1-y0); c.fill(); c.rectangle(.60,y0,.03,y1-y0); c.fill()
c.rectangle(.74,-.44,.40,.42); c.fill()
for a in range(260): via(r.uniform(.33,.49),r.uniform(-.43,.43),.0026)
for a in range(220): via(r.uniform(.75,1.12),r.uniform(-.43,-.03),.0028)
# stitching along the border
x=-1.29
while x<1.29:
    for y in(-.478,.478): via(x,y,.0034)
    x+=.022
y=-.46
while y<.47:
    via(1.278,y,.0034); via(-1.296,y,.0034); y+=.022
# silkscreen
k.select_font_face('DejaVu Sans Mono'); 
def txt(s,x,y,h=.015,a=0):
    k.save(); k.translate(x,y); k.scale(1,-1); k.rotate(a); k.set_font_size(h); k.move_to(0,0); k.show_text(s); k.restore(); k.new_path()
def rect(x0,x1,y0,y1,w=.0024): k.set_line_width(w); k.rectangle(x0,y0,x1-x0,y1-y0); k.stroke()
rect(-.312,.312,-.312,.312,.0036); k.move_to(-.33,.33); k.line_to(-.30,.33); k.line_to(-.33,.30); k.close_path(); k.fill(); txt('U1',-.31,.325,.022)
for q in range(9):
    yy=-.40+q*.10; rect(.494,.601,yy-.043,yy+.043); txt(f'L{q+1}',.604,yy+.030,.0125); txt(f'Q{q+1}',.634,yy+.032,.0115)
for q in range(11):
    if q!=5: txt(f'C{q+1}',.386,-.41+q*.082+.026,.0105)
for q in range(5): 
    k.new_path(); k.arc(.833,-.34+q*.13,.037,0,7); k.set_line_width(.0024); k.stroke(); txt(f'CB{q+1}',.872,-.34+q*.13-.02,.0125)
rect(-.82,-.60,.092,.228); txt('U7',-.82,.235,.015); rect(-.798,-.682,-.168,-.052); txt('U5',-.80,-.045,.015); rect(.907,.993,-.208,-.122); txt('U3',.91,-.115,.014); txt('J1',1.06,.19,.018); rect(1.112,1.295,.006,.194)
for i,(a,b) in enumerate(((-.52,.20),(-.52,.10),(-.52,-.20))): txt(f'Y{i+1}',a-.018,b+.02,.012)
for i in range(62):
    x=r.uniform(-1.2,1.15); y=r.uniform(-.44,.44)
    if (abs(x)<.36 and abs(y)<.36) or .36<x<.75 or (x<-.2 and y<-.38): continue
    txt(r.choice('RC')+str(r.randint(101,489)),x,y,.0095,r.choice((0,0,-math.pi/2)))
txt('EPS12V  8P',1.02,.225,.0125); txt('X8',-.86,-.462,.016); txt('TP1',-1.2,.40,.012); txt('TP2',-1.2,.37,.012)
for y in(.39,.36): via(-1.215,y+.015,.009)
a=np.stack([arr(cu),arr(sk),arr(vi)],-1)
Image.fromarray(a,'RGB').save(ROOT + '/public/tex/board.webp', quality=82, method=6)
