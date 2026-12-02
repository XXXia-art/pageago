"""Draw the four original Riverline prints and synthesize the two UI sounds.

Optional for theme authors. Editing the PNGs/WAVs directly works equally well.
Run this file with Pillow installed to redraw the assets, then run pack.py.
"""
from io import BytesIO
from math import cos, exp, pi, sin
from pathlib import Path
from random import Random
import struct
import wave

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent / "assets"
W, H, SCALE = 864, 360, 2

# Sky, horizon, sun, far hills, city, water, reflections, structure, shadow,
# carriage body, windows, stripe, headland and windows that catch the light.
PALETTES = {
    "night": ("#172844","#40516b","#f0e2ad","#364960","#293d52","#344f64","#79939a","#26384a","#142938","#b0bab2","#43566a","#c97453","#142a35","#f6ca79"),
    "dawn":  ("#e1b8a1","#f8dfad","#e8a16b","#ada5a1","#818a91","#9aafb0","#e4ccac","#756d67","#514e4e","#ddd1a8","#50636a","#ae4f3b","#394f53","#ffe0a0"),
    "day":   ("#87bbc0","#e5e4bb","#f8e2a2","#9bb4ac","#708e89","#85abaa","#dddbaf","#626c67","#384f53","#faf0cd","#314f59","#c14d39","#28494b","#e3d298"),
    "dusk":  ("#c58276","#f3c482","#e56848","#b49082","#827a79","#8d9191","#e0bd92","#6c5e5d","#493e4a","#e4c9a0","#4e555e","#b74733","#443f49","#f7cd83"),
}

def mix(a, b, ratio):
    def rgb(x): return tuple(bytes.fromhex(x.lstrip("#")))
    return tuple(round(x + (y - x) * ratio) for x, y in zip(rgb(a), rgb(b)))

def picture(phase):
    sky, horizon, sun, hill, city, water, glint, stone, shadow, shell, glass, red, dark, light = PALETTES[phase]
    night = phase == "night"
    image = Image.new("RGB", (W * SCALE, H * SCALE))
    d = ImageDraw.Draw(image)
    def points(v): return [(round(x * SCALE), round(y * SCALE)) for x, y in v]
    def poly(v, c): d.polygon(points(v), fill=c)
    def line(v, c, width=1): d.line(points(v), fill=c, width=max(1, round(width * SCALE)), joint="curve")
    def rect(x,y,w,h,c): poly([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],c)
    def oval(x,y,rx,ry,c): d.ellipse(points([(x-rx,y-ry),(x+rx,y+ry)]),fill=c)

    for y in range(240):
        rect(0,y,W,1,mix(sky, horizon, min(1, y/220)))
    sunx, suny = {"night":(677,42),"dawn":(178,153),"day":(263,58),"dusk":(267,148)}[phase]
    oval(sunx,suny,26 if night else 43,26 if night else 43,sun)
    rng=Random(17)
    if night:
        for _ in range(48):
            x,y=rng.randrange(W),rng.randrange(7,99)
            if (x-sunx)**2+(y-suny)**2>950: rect(x,y,1.2,.9,glint)
    else:
        for x,y,w in [(54,72,74),(579,56,101),(622,60,75),(48,77,43),(394,101,63),(417,104,81)]:
            poly([(x,y+2),(x+w*.2,y-1),(x+w*.37,y-2),(x+w*.46,y-6),
                  (x+w*.58,y-7),(x+w*.72,y-2),(x+w*.88,y),(x+w,y+2)],mix(horizon,sun,.19))

    # Distant Purple Mountain and a small, scalloped second ridge.
    poly([(-9,172),(33,167),(69,159),(102,160),(127,145),(145,149),(172,134),
          (210,126),(243,137),(263,136),(292,145),(306,144),(342,158),(386,151),
          (405,154),(454,147),(495,161),(557,154),(618,166),(684,154),(757,168),
          (833,159),(872,171),(872,224),(-9,224)],hill)
    skyline=Random(73)
    for x in range(-4,W,11):
        h=skyline.randrange(7,28); y=206-h
        rect(x,y,skyline.randrange(7,17),h,city)
        if skyline.randrange(3)==0: rect(x+3,y-2,4,2,city)
        for j in range(1,h//6):
            if skyline.randrange(4)==0: rect(x+2,y+j*5,1.5,1.3,light if night else hill)
    # One asymmetric, stepped skyscraper and its antenna establish the city.
    poly([(341,202),(341,168),(346,166),(346,136),(354,131),(354,119),(362,126),
          (365,151),(370,154),(370,201)],city)
    line([(358,126),(358,106)],city,1.3)
    line([(345,170),(345,199)],hill,1)
    for x,y in [(78,190),(99,188),(395,185),(411,181),(440,189),(734,184),(769,183)]:
        rect(x,y,14,207-y,city)
        poly([(x-3,y),(x+7,y-6),(x+17,y)],city)
    rect(0,205,W,155,water)
    rect(0,205,W,3,city)
    texture=Random(941)
    for _ in range(390):
        y=texture.uniform(208,H); x=texture.uniform(-4,W)
        w=texture.uniform(3,9)*(1+(y-205)/82)
        c=glint if texture.random()<.58 else city
        rect(x,y,w,texture.uniform(.4,1.35),mix(water,c,texture.uniform(.18,.65)))
    for i in range(48):
        y=209+i*2.65
        x=sunx+sin(i*1.85)*(7+i*.55)
        rect(x-i*.33,y,3+i*.52,.9+(i%5==0),mix(water,sun,.25+(i%3)*.12))

    # A low river ferry stays below the tracks.
    bx = {"dawn":188,"day":269,"dusk":400,"night":460}[phase]
    by = 224
    poly([(bx,by),(bx+64,by),(bx+56,by+5),(bx+11,by+5)],shadow)
    poly([(bx+11,by),(bx+15,by-7),(bx+43,by-7),(bx+52,by)],shell)
    for x in range(bx+17,bx+43,5): rect(x,by-5,3,2,light if night else glass)
    line([(bx+30,by-7),(bx+30,by-14)],stone)
    line([(bx-18,by+6),(bx+55,by+6)],glint,.9)

    def rail(x): return 193-.104*x
    def depth(x): return .48 + x*.00085
    # Plinths and angled pier faces mirrored in thin broken strips of water.
    for x in [-42,49,167,317,504,739,1035]:
        s=depth(x); y=rail(x); foot=219+s*55
        a=9*s; f=17*s
        poly([(x-a,y+4),(x+16*s,y+4),(x+15*s,y+19*s),(x+9*s,y+30*s),
              (x+f,foot),(x-f,foot),(x-7*s,y+30*s),(x-17*s,y+20*s)],stone)
        poly([(x+8*s,y+19*s),(x+16*s,y+12*s),(x+9*s,y+30*s),
              (x+f,foot),(x+5*s,foot),(x+2*s,y+34*s)],shadow)
        poly([(x-20*s,foot),(x+18*s,foot),(x+24*s,foot+5*s),(x-23*s,foot+6*s)],shadow)
        for j in range(1,9):
            rect(x-(18-j)*s+2*sin(j),foot+6*s+j*2.8, (28-j)*s, 1.4, mix(water,shadow,.67-j*.05))
    poly([(-10,rail(-10)),(W+10,rail(W+10)),(W+10,rail(W+10)+17),(-10,rail(-10)+5)],stone)
    line([(-5,rail(-5)+5),(W,rail(W)+16)],shadow,3)
    line([(-5,rail(-5)-3),(W,rail(W)-3)],shell,2)
    line([(-5,rail(-5)-1),(W,rail(W)-1)],shadow,1.3)

    # Two linked cars. Near-end cabs taper into a sloping windscreen.
    head={"dawn":292,"day":567,"dusk":720,"night":440}[phase]
    for car in range(3):
        end=head-car*107; start=end-102
        def car_points(p): return [(x,rail(x)-height*depth(x)) for x,height in p]
        def skin(p,c): poly(car_points(p),c)
        if car < 2:
            skin([(start-6,8),(start-6,26),(start+5,27),(start+5,8)],shadow)
        nose = [(end-12,34),(end-4,28),(end+1,16),(end,9)] if car == 0 else [(end-4,34),(end,30),(end,9)]
        skin([(start,6),(start+1,30),(start+6,34),*nose,(end-3,6)],shell)
        skin([(start,15),(end-1,15),(end,10),(start,10)],red)
        skin([(start+5,34),(start+11,36),(end-17,36),(end-12,34)],stone)
        for j in range(6):
            x=start+8+j*13
            skin([(x,17),(x,27),(x+10,27),(x+10,17)],light if night else glass)
            line(car_points([(x+6,17),(x+6,27)]),stone,.75)
        if car==0:
            skin([(end-12,29),(end-7,27),(end-2,18),(end-10,18)],glass)
            skin([(end-6,15),(end-1,15),(end,13),(end-5,13)],light)
        for x in [start+14,end-15]: oval(x,rail(x)-4*depth(x),4*depth(x),2.9*depth(x),shadow)
        if car == 1:
            line(car_points([(start+45,35),(start+37,41),(start+46,48),(start+54,42),(start+45,35)]),shadow,1.1)
            line(car_points([(start+40,48),(start+53,48)]),shadow,1.1)
    # Overhead catenary and railing silhouettes pass in front of car windows.
    poles=[-38,45,139,248,373,519,689,881]
    for a,b in zip(poles,poles[1:]):
        h=54*depth(a)
        y=rail(a)-h
        line([(a,rail(a)+2),(a,y)],shadow,max(1.1,2.5*depth(a)))
        line([(a,y),(a+11*depth(a),y-2*depth(a))],shadow,1.4)
        end=rail(b)-54*depth(b)
        line([(a,y),(a+(b-a)*.5,(y+end)*.5+3*depth(a)),(b,end)],shadow,.85)
        for x in range(a,b,14): line([(x,rail(x)),(x,rail(x)-4*depth(x))],shadow,.8)
    line([(-2,rail(-2)-2),(W,rail(W)-5)],shadow,.85)

    # Embankment reeds and a mooring post give the composition a near plane.
    poly([(-3,299),(26,295),(43,305),(62,303),(79,316),(104,319),(128,332),
          (151,334),(174,345),(250,359),(866,366),(-3,366)],dark)
    reeds=Random(12)
    for _ in range(100):
        x=reeds.uniform(-18,173); y=303+x*.27+reeds.uniform(-2,13)
        h=reeds.uniform(8,38); lean=reeds.uniform(-15,9)
        line([(x,y),(x+lean*.3,y-h*.5),(x+lean,y-h)],dark,reeds.uniform(1,2.6))
        if reeds.randrange(5)==0: line([(x+lean,y-h),(x+lean-2,y-h-5)],dark,2.6)
    poly([(766,335),(801,331),(819,337),(850,341),(864,344),(866,360),(704,360)],dark)
    poly([(795,335),(795,307),(801,305),(805,307),(805,334)],shadow)
    line([(780,334),(800,316),(820,336)],stone,1.4)
    if not night:
        for x,y in [(105,83),(119,77),(136,81),(520,68)]:
            line([(x-4,y),(x,y+2),(x+3,y-1)],city,1)
    return image.resize((W,H),Image.Resampling.LANCZOS).quantize(colors=200, method=Image.Quantize.MEDIANCUT)

def sound(name, tones, duration):
    rate = 22050
    stream = BytesIO()
    with wave.open(stream, "wb") as audio:
        audio.setparams((1,2,rate,0,"NONE","not compressed"))
        samples = bytearray()
        for i in range(round(rate*duration)):
            t=i/rate
            value=0.
            for delay, hz, level, decay in tones:
                x=t-delay
                if x>=0: value+=level*min(x/.0015,1)*exp(-x/decay)*sin(2*pi*hz*x)
            fade=min((duration-t)/.003,1)
            samples.extend(struct.pack("<h",round(max(-1,min(1,value*fade))*32767)))
        audio.writeframes(samples)
    (OUT/name).write_bytes(stream.getvalue())

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for phase in PALETTES: picture(phase).save(OUT/(phase+".png"), optimize=True)
    sound("switch.wav", [(0,790,.4,.011),(0,1670,.24,.006)], .058)
    sound("chime.wav", [(0,659.25,.37,.046),(.071,880,.39,.069),(.071,1760,.06,.03)], .28)
