# DeltaZero logo: thin tall delta outline + incircle (touches all 3 sides)
import math, sys
from PIL import Image, ImageDraw, ImageFont
S=4  # supersample
def logo(path, size=1024, circle_col=(198,160,82), word=True, bg=(13,13,15), fg=(240,236,226), hratio=1.2, stroke=14):
    W=H=size*S; im=Image.new("RGB",(W,H),bg); d=ImageDraw.Draw(im)
    b=0.40*W; h=b*hratio; cx=W/2; top=0.16*H if word else (H-h)/2; base=top+h
    A=(cx,top); B=(cx-b/2,base); C=(cx+b/2,base)
    sw=stroke*S
    l=math.hypot(b/2,h); r=(b*h/2)/((b+2*l)/2)
    # draw circle first (inner edge touches line centres -> use r minus half strokes so ring sits inside lines)
    cy=base-r
    def hom(f): return [(cx+(p[0]-cx)*f, cy+(p[1]-cy)*f) for p in (A,B,C)]
    d.polygon(hom((r+sw/2)/r),fill=fg); d.polygon(hom((r-sw/2)/r),fill=bg)   # mitred outline
    ro=r-sw/2; ri=ro-sw   # ring outer edge touches the lines' inner edges
    d.ellipse((cx-ro,cy-ro,cx+ro,cy+ro),fill=circle_col); d.ellipse((cx-ri,cy-ri,cx+ri,cy+ri),fill=bg)
    # sharp apex fix: redraw as polygon outline with miter via thick lines already ok
    if word:
        f=None
        for name in ["C:/Windows/Fonts/segoeui.ttf","C:/Windows/Fonts/arial.ttf"]:
            try: f=ImageFont.truetype(name,int(0.085*W)); break
            except: pass
        t="DeltaZero"; tw=d.textlength(t,font=f)
        d.text((cx-tw/2,base+0.07*H),t,font=f,fill=fg)
    im.resize((size,size),Image.LANCZOS).save(path)
out=sys.argv[1]
logo(out+"/deltazero-a-gold.png")
logo(out+"/deltazero-b-white.png",circle_col=(240,236,226))
logo(out+"/deltazero-icon.png",word=False)
print("ok")
