from PIL import Image, ImageDraw
import math, sys
S=2048; bg=(31,81,48)
im=Image.new('RGB',(S,S),bg); d=ImageDraw.Draw(im)
def bez(p0,p1,p2,n=120):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0],(1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(n+1)]]
def larg_(t,larg): return larg*(math.sin(math.pi*min(1,t*1.1)))**0.6
def fronde(base,ctrl,tip,larg,cor):
    c=bez(base,ctrl,tip); L=[];R=[]
    for i,(x,y) in enumerate(c):
        j=min(i+1,len(c)-1); k=max(i-1,0); dx=c[j][0]-c[k][0]; dy=c[j][1]-c[k][1]; n=math.hypot(dx,dy) or 1
        w=larg_(i/(len(c)-1),larg); L.append((x-dy/n*w,y+dx/n*w)); R.append((x+dy/n*w,y-dx/n*w))
    d.polygon(L+R[::-1],fill=cor)
    for i in range(12,len(c)-10,9):
        x,y=c[i]; j=i+1; dx=c[j][0]-x; dy=c[j][1]-y; n=math.hypot(dx,dy) or 1; w=larg_(i/(len(c)-1),larg)
        for s in (1,-1):
            ex,ey=x-s*dy/n*w*1.05,y+s*dx/n*w*1.05
            d.polygon([(ex,ey),(x-s*dy/n*w*0.35+dx/n*28,y+s*dx/n*w*0.35+dy/n*28),(ex+dx/n*70,ey+dy/n*70)],fill=bg)
    for x,y in c[3:-28]: d.ellipse([x-7,y-7,x+7,y+7],fill=(24,66,38))
tronco=(150,104,62); trd=(118,80,46); coco=(122,78,40); cocoL=(150,100,56); solo=(196,160,110)
cx=S/2
d.ellipse([cx-600,1560,cx+600,1840],fill=solo); d.rectangle([0,1700,S,S],fill=bg)
pts=bez((cx-60,1640),(cx+40,1150),(cx-30,760),200)
for i,(x,y) in enumerate(pts):
    r=70-28*i/len(pts); d.ellipse([x-r,y-r,x+r,y+r],fill=tronco)
for i in range(10,len(pts)-10,16):
    x,y=pts[i]; r=70-28*i/len(pts); d.line([(x-r+6,y),(x+r-6,y+12)],fill=trd,width=14)
T=(cx-30,740); claro=(134,207,120); escuro=(98,178,88)
for ctrl,tip,cor in [((cx-420,520),(cx-720,820),escuro),((cx+380,500),(cx+700,840),escuro),
                     ((cx-300,360),(cx-560,470),claro),((cx+260,340),(cx+560,450),claro),((cx-40,300),(cx+120,250),claro)]:
    fronde(T,ctrl,tip,105,cor)
for ox,oy in [(-70,830),(40,850),(-15,900)]:
    d.ellipse([cx+ox-68,oy-62,cx+ox+68,oy+62],fill=coco); d.ellipse([cx+ox-40,oy-42,cx+ox+5,oy-12],fill=cocoL)
for n in (512,192): im.resize((n,n),Image.LANCZOS).save(f'icon-{n}.png')
