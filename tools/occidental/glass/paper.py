"""Draw original shop stationery and cork directly from primitives."""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def font_path(bold, italic):
    faces = ("georgiaz", "timesbi", "LiberationSerif-BoldItalic", "DejaVuSerif-BoldItalic") if italic else (
        ("georgiab", "timesbd", "LiberationSerif-Bold", "DejaVuSerif-Bold") if bold else
        ("georgia", "times", "LiberationSerif-Regular", "DejaVuSerif"))
    for folder in [Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/liberation2"),
                   Path("/usr/share/fonts/truetype/dejavu")]:
        for face in faces:
            path = folder / (face+".ttf")
            if path.exists():
                return str(path)
    raise RuntimeError("Install a supported local serif font to typeset the label")


def make(folder):
    rng = np.random.default_rng(1882)
    pen = random.Random(1882)
    h, w = 1200, 1024
    y, x = np.mgrid[:h, :w].astype(np.float32)
    edge = np.minimum.reduce((x, w-x, y, h-y))
    grain = rng.normal(0, 5, (h,w)) - 44*np.exp(-edge/28)
    for _ in range(36):
        u,v = pen.randrange(w),pen.randrange(h)
        radius = pen.uniform(16,160)
        grain -= pen.uniform(2,21)*np.exp(-((x-u)**2+(y-v)**2)/(radius**2))
    label = Image.fromarray(np.clip(grain[:,:,None]+[236,213,165], 0,255).astype('uint8'))
    draw = ImageDraw.Draw(label)
    wine, black, ochre = (118,32,20), (51,32,22), (160,98,46)

    def text(s, y, size, width, color=black, italic=False, bold=True):
        font = ImageFont.truetype(font_path(bold, italic),size)
        if draw.textlength(s,font) > width:
            font = ImageFont.truetype(font_path(bold, italic), int(size*width/draw.textlength(s,font)))
        draw.text((w/2, y),s,color,font=font,anchor="mm")

    for inset,thick,col in [(23,8,wine),(39,2,black),(48,3,ochre),(65,5,wine),(76,2,wine)]:
        draw.rounded_rectangle((inset,inset,w-inset,h-inset),radius=36,outline=col,width=thick)
    for i in range(80,948,12):
        for j in (56,h-56):
            draw.polygon([(i,j-4),(i+5,j),(i,j+4),(i-5,j)],fill=wine)
    for s in (-1,1):
        for t in (-1,1):
            cx,cy=512+s*414,600+t*493
            for i in range(12):
                a=i*math.pi/6
                draw.line((cx,cy,cx+21*math.cos(a),cy+21*math.sin(a)),wine,4)
    text("•   DISTILLERS   &   MERCHANTS   •",119,32,726)
    text("SALT CREEK",225,125,835,wine)
    for y0 in (306,318,928,939):
        draw.line((123,y0,901,y0),wine,4 if y0 in (306,939) else 2)
    # A small engraved valley vignette, with a meandering unprinted stream.
    def river(v):
        return 507 + 94*math.sin((v-463)/37)*((v-463)/150)
    for i in range(81):
        a=i*math.pi/80
        draw.line((510+41*math.cos(a),478-41*math.sin(a),
                   510+138*math.cos(a),478-124*math.sin(a)),ochre,2)
    draw.ellipse((474,442,546,514),outline=wine,width=4)
    for i in range(238,787,3):
        peak=458-44*math.sin(i*.021)-21*math.sin(i*.053)+pen.randrange(9)
        draw.line((i,peak,i-20,492),black,2)
    for v in range(487,609,4):
        f=(v-487)/122
        for i in range(202+int(55*f),821-int(55*f),18):
            if abs(i-river(v))>9+38*f:
                draw.line((i,v,i+pen.randint(6,16),v-pen.randint(0,3)),black,2)
    for cx in (200,243,286,711,757,809):
        hh=pen.randrange(85,173)
        for k in range(0,hh,3):
            dx=int(.26*k*pen.uniform(.64,1.))
            draw.line((cx-dx,536-hh+k,cx,529-hh+k,cx+dx,535-hh+k),black,3)
    text("OLD RYE",728,184,836,black)
    text("W H I S K E Y",860,101,735,wine)
    text("W. A. Hart & Co.",1015,81,724,black,italic=True)
    text("K E N T U C K Y",1091,33,558,wine)
    for _ in range(4600):
        draw.point((pen.randrange(w),pen.randrange(h)),pen.choice([(163,132,80),(211,182,126)]))
    label.save(folder/"Hart.png")
    cork = Image.fromarray(np.clip(rng.normal(0,12,(256,512,1))+[161,105,60],0,255).astype('uint8'))
    d=ImageDraw.Draw(cork)
    for _ in range(1600):
        u,v=pen.randrange(512),pen.randrange(256)
        d.ellipse((u,v,u+pen.randrange(1,15),v+pen.randrange(1,5)),
                  fill=pen.choice([(87,48,20),(112,74,38),(190,140,93)]))
    cork.save(folder/"Cork.png")
