import json, math, re
exec(open('/tmp/owlgen/gen.py').read().split('def runs(cells):')[0].split('grid=')[0]) if False else None
def runs(cells):
    cells=sorted(set(cells),key=lambda c:(c[1],c[0])); out=[];i=0
    while i<len(cells):
        x,y=cells[i];w=1
        while i+w<len(cells) and cells[i+w]==(x+w,y): w+=1
        out.append(f'M{x} {y}h{w}v1h-{w}z'); i+=w
    return ''.join(out)
def P(cls,cells): return f'<path class="{cls}" d="{runs(cells)}"/>' if cells else ''
S='transform="scale(.5)"'
def envelope(x0,y0,w,h,stamp=True):
    line=[];fill=[];st=[]
    my=y0+int(h*0.55)
    for y in range(y0,y0+h):
        for x in range(x0,x0+w):
            if x in (x0,x0+w-1) or y in (y0,y0+h-1): line.append((x,y))
            else: fill.append((x,y))
    # flap: a V from the top corners to the middle
    half=(w-2)/2
    for i in range(1,w-1):
        t=min(i-1, w-2-i)  # distance from the side
        y=y0+1+round(t*(my-y0-1)/max(1,half-1))
        if y<y0+h-1: line.append((x0+i,y))
    fill=[c for c in fill if c not in set(line)]
    if stamp:
        st=[(x0+w-4,y0+2),(x0+w-3,y0+2),(x0+w-4,y0+3),(x0+w-3,y0+3)]
        line=[c for c in line if c not in st]
        fill=[c for c in fill if c not in st]
    return fill,line,st
def env_svg(*boxes):
    F=[];L=[];T=[]
    for b in boxes:
        f,l,t=envelope(*b); F+=f;L+=l;T+=t
    return P('px-env',F)+P('px-env-line',L)+P('px-stamp',T)
pile=f'<g class="px-pile2"><g {S}>'+''.join(f'<g class="px-pile-env" style="--i: {i}">{env_svg(box)}</g>' for i,box in enumerate([(2,34,15,10),(6,26,15,10),(4,18,15,10)]))+'</g></g>'
def spark(x,y):
    return [(x,y-1),(x-1,y),(x,y),(x+1,y),(x,y+1)]
def sparks(cls,points):
    return f'<g class="{cls}"><g {S}>'+''.join(f'<path class="spark" style="--i: {i}" d="{runs(spark(x,y))}"/>' for i,(x,y) in enumerate(points))+'</g></g>'
spark_pile=sparks('spark-pile',[(4,14),(12,11),(19,16),(8,8)])
spark_shelf=sparks('spark-shelf',[(106,15),(116,11),(126,14),(135,10),(121,7)])
flyer=f'<g class="px-flyer"><g {S}>{env_svg((0,0,14,10))}</g></g>'
sorted_=f'<g class="px-sorted"><g {S}>{env_svg((118,25,12,7,False))}</g></g>'
# bookshelf, two shelves high (the space above it is for the owl's speech bubble): frame, boards, books with spine bands
wood=[];wood_d=[];books={'book-a':[],'book-b':[],'book-c':[],'book-d':[]};band=[]
X0,X1,Y0,Y1=104,137,18,45
for y in range(Y0,Y1+1):
    for x in range(X0,X1+1):
        if x in (X0,X0+1,X1-1,X1) or y in (Y0,Y0+1,32,33,Y1-1,Y1): wood.append((x,y))
for y in (20,34): 
    for x in range(X0+2,X1-1): wood_d.append((x,y))  # shadow under each board
def book(x,w,top,bottom,cls,bands=(2,)):
    for y in range(top,bottom+1):
        for xx in range(x,x+w): books[cls].append((xx,y))
    for b in bands:
        for xx in range(x,x+w): band.append((xx,top+b))
        for xx in range(x,x+w): band.append((xx,bottom-b))
# top row: books on the left, the rest is for sorted letters
for x,w,h,c in [(106,3,10,'book-c'),(109,4,9,'book-d'),(113,3,11,'book-a')]:
    book(x,w,32-h,31,c)
# leaning book
for i in range(8):
    for t in range(3): books['book-b'].append((131+t+i//3,31-i))
# bottom row: interior y 35..43
for x,w,h,c in [(106,4,8,'book-d'),(110,3,9,'book-a'),(113,2,7,'book-b'),(115,4,9,'book-c'),(122,3,6,'book-a'),(125,5,4,'book-d'),(125,5,4,'book-d'),(131,4,8,'book-b')]:
    book(x,w,44-h,43,c,bands=(1,))
# lying books stack
for x in range(122,131): books['book-c'].append((x,40)); books['book-c'].append((x,41))
band=[c for c in band if any(c in v for v in books.values())]
shelf=f'<g class="owl-shelf"><g {S}>'+P('shelf-wood',wood)+P('shelf-shade',wood_d)+''.join(P(k,v) for k,v in books.items())+P('book-band',band)+'</g></g>'
# The trick: three feathers fly off the owl and sway down, away from her speech bubble (it is to the right, above the shelf).
def feather(x0,y0):
    m=['...ll','..lll','.llld','llld.','lld..','d....']
    light=[(x0+i,y0+j) for j,row in enumerate(m) for i,c in enumerate(row) if c=='l']
    dark=[(x0+i,y0+j) for j,row in enumerate(m) for i,c in enumerate(row) if c=='d']
    return P('owl-feather-light',light)+P('owl-feather-dark',dark)
feathers='<g class="owl-feathers">'+''.join(f'<g class="owl-feather feather-{n}"><g {S}>{feather(x,y)}</g></g>' for n,(x,y) in enumerate([(42,15),(61,-3),(86,21)]))+'</g>'
check=[]
for i in range(3):
    for t in range(2): check.append((97+i,5+i+t))
for i in range(6):
    for t in range(2): check.append((100+i,7-i+t))
zs=[]
def z(x0,y0,n):
    for i in range(n): zs.append((x0+i,y0)); zs.append((x0+i,y0+n-1))
    for i in range(1,n-1): zs.append((x0+n-1-i,y0+i))
z(96,2,6); z(104,-5,4)
tail=f'<g {S}>'+P('owl-check',check)+'</g><g '+S+'>'+P('owl-z',zs)+'</g>'

# The ground: a wooden floor under everything, a stack of two lying books under the owl and one under the letters,
# so nothing hangs in the air. Own classes, so the shelf's poke animations do not move them.
floor=[(x,46) for x in range(0,142)]
floor_shade=[(x,47) for x in range(0,142)]+[(x,46) for x in range(11,142,24)]
floor=[c for c in floor if c not in set(floor_shade)]
book_low=[(x,y) for y in (44,45) for x in range(54,87)]
book_top=[(x,43) for x in range(57,84)]
pile_book=[(x,y) for y in (44,45) for x in range(1,19)]
band=[(x,44) for x in range(54,87) if x%9==0]+[(x,y) for y in (44,45) for x in (1,18)]
ground=f'<g class="px-ground"><g {S}>'+P('ground-floor',floor)+P('ground-shade',floor_shade)+P('ground-b',book_low)+P('ground-a',book_top)+P('ground-c',pile_book)+P('ground-band',band)+'</g></g>'
parts=json.load(open('/tmp/owlgen/parts.json'))
svg=f'<svg viewBox="0 -3 71 27" shape-rendering="crispEdges">{ground}{pile}{shelf}{sorted_}<g class="owl-size">{parts["lensback"]}</g><g class="owl-size"><g class="owl">{parts["body"]}{parts["head"]}</g></g>{flyer}<g class="owl-size">{parts["lens"]}</g>{feathers}{tail}{spark_pile}{spark_shelf}</svg>'
open('/tmp/owlgen/scene_svg.txt','w').write(svg)
print(len(svg))
