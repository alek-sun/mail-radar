import math, json, sys
W,H=44,40
import re as _re
def pxl_grid(name):
    rows=[]
    for l in open(f'/tmp/owlpx/{name}.ascii').read().split('\n'):
        m=_re.match(r'^\s{0,3}\d+ (\S+)$', l)
        if m: rows.append(m.group(1))
    return rows
KEYCLS={'D':'owl-d','b':'owl-b','w':'owl-wing','B':'owl-wing-light','l':'owl-l','k':'owl-ld','r':'owl-r','y':'owl-y'}
def pxl_paths(name,x0,y0):
    by={}
    for j,row in enumerate(pxl_grid(name)):
        for i,c in enumerate(row):
            if c in KEYCLS: by.setdefault(c,[]).append((x0+i,y0+j))
    return ''.join(f'<path class="{KEYCLS[c]}" d="{runs(v)}"/>' for c,v in by.items())
CX=21.5
def inside_sil(x,y):
    px,py=x+.5,y+.5
    head=((px-CX)/17)**2+((py-14)/11.5)**2<=1
    body=((px-CX)/17.5)**2+((py-26)/12.5)**2<=1 and py<38
    return head or body
def tuft(x,y):
    for xx in (x, W-1-x):
        pass
    # left tuft: rows 0..7, from col 2
    def lt(c,r):
        return 0<=r<=8 and 5<=c<=5+ r*0.9 and c<=11
    return lt(x,y) or lt(W-1-x,y)
grid=[['.']*W for _ in range(H)]
sil=[[inside_sil(x,y) or tuft(x,y) for x in range(W)] for y in range(H)]
for y in range(H):
    for x in range(W):
        if sil[y][x]: grid[y][x]='b'
# outline
def S(x,y): return 0<=x<W and 0<=y<H and sil[y][x]
for y in range(H):
    for x in range(W):
        if sil[y][x] and not all(S(x+dx,y+dy) for dx,dy in((1,0),(-1,0),(0,1),(0,-1))): grid[y][x]='d'
# crown speckles
for y in range(5,10):
    for x in range(W):
        if grid[y][x]=='b' and (x*3+y*5)%7==0: grid[y][x]='w'
# wings: side bands on the body
for y in range(20,37):
    for x in range(W):
        if grid[y][x]!='b': continue
        d=min(x,W-1-x)
        edge=next(i for i in range(W) if sil[y][i])
        dd=min(x-edge, (W-1-edge)-x)
        if dd<6:
            grid[y][x]='w'
            if (y-20)%4==3 and dd>=1: grid[y][x]='d' if dd<5 else 'w'
# belly
for y in range(H):
    for x in range(W):
        if grid[y][x] in 'bw' and ((x+.5-CX)/10.5)**2+((y+.5-29)/9)**2<=1: grid[y][x]='l'
for i,ry in enumerate((23,27,31,35)):
    off=0 if i%2==0 else 3
    for cx in range(13+off,32,6):
        for dx,dy in((-1,0),(0,1),(1,0)):
            x,y=cx+dx,ry+dy
            if 0<=y<H and grid[y][x]=='l': grid[y][x]='k'
# heart-shaped face mask: two soft circles around the eyes, no dark rim
eyes=[(14,14),(29,14)]
for y in range(H):
    for x in range(W):
        if grid[y][x]=='.': continue
        if any(math.hypot(x-ex,y-ey)<=7.6 for ex,ey in eyes) and y<=23: grid[y][x]='l'
# a soft feather line along the lower edge of the mask
for y in range(H):
    for x in range(W):
        if grid[y][x]=='l' and y<=23 and any(math.hypot(x-ex,y-ey)<=7.6 for ex,ey in eyes) and min(math.hypot(x-ex,y-ey) for ex,ey in eyes)>6.8 and y>=15: grid[y][x]='k'
pupil=[]; glint=[]; lid=[]; blush=[]
for y in range(H):
    for x in range(W):
        for ex,ey in eyes:
            r=math.hypot(x-ex,y-ey)
            if r<=5.2: grid[y][x]='r'
            elif r<=6.1: grid[y][x]='d'
            if r<=6.1:
                dx=x-ex; dy=y-ey
                curve=(abs(dx)<=2 and dy==1) or (3<=abs(dx)<=4 and dy==0)
                lid.append((x,y,'d' if curve else 'l'))
            if r<=3.6: pupil.append((x,y))
for ex,ey in eyes:
    glint += [(ex-2,ey-2),(ex-1,ey-2),(ex-2,ey-1),(ex-1,ey-1),(ex+2,ey+1)]
# blush under the outer corners of the eyes
# no blush: at this size its pink pixels read as stray dots on the wings
# beak
for y,(x0,x1) in zip(range(17,22),[(20,23),(20,23),(21,22),(21,22),(21,22)]):
    for x in range(x0,x1+1): grid[y][x]='y'
# feet
feet=[]
for fx in (11,28):
    for x in range(fx,fx+5): feet.append((x,37))
    for x in (fx,fx+2,fx+4): feet.append((x,38))
# the hand-tuned, linted base from pxl replaces the generated one
_base=pxl_grid('base')
grid=[[ (_base[y][x] if y<len(_base) and x<len(_base[y]) else '.') for x in range(W)] for y in range(H)]
grid=[[{'D':'d'}.get(c,c) for c in row] for row in grid]
# split head (rows < 22) and body
HEAD_ROW=22
def runs(cells):
    # merge horizontal runs
    cells=sorted(set(cells),key=lambda c:(c[1],c[0]))
    out=[];i=0
    while i<len(cells):
        x,y=cells[i];w=1
        while i+w<len(cells) and cells[i+w]==(x+w,y): w+=1
        out.append(f'M{x} {y}h{w}v1h-{w}z'); i+=w
    return ''.join(out)
cls={'B':'owl-wing-light','d':'owl-d','b':'owl-b','w':'owl-wing','l':'owl-l','k':'owl-ld','r':'owl-r','y':'owl-y'}
def group(rows):
    by={}
    for y in rows:
        for x in range(W):
            c=grid[y][x]
            if c!='.': by.setdefault(c,[]).append((x,y))
    return ''.join(f'<path class="{cls[c]}" d="{runs(by[c])}"/>' for c in 'dbwBlkry' if c in by)
T='transform="translate(24 2) scale(.5)"'
BODY_PLACEHOLDER=1
lidby={}
for x,y,c in lid: lidby.setdefault(c,[]).append((x,y))
lidsvg=''.join(f'<path class="{"owl-d" if c=="d" else "owl-l"}" d="{runs(v)}"/>' for c,v in sorted(lidby.items(), key=lambda kv: kv[0]!='l'))
# Two head shapes: with ear tufts (base) and round (base_round); shared pixels always, the differing ones in .form-tufts / .form-round.
_round=pxl_grid('base_round')
R=[[ (_round[y][x] if y<len(_round) and x<len(_round[y]) else '.') for x in range(W)] for y in range(H)]
R=[[{'D':'d'}.get(c,c) for c in row] for row in R]
def cells_group(cells):
    by={}
    for x,y,c in cells: by.setdefault(c,[]).append((x,y))
    return ''.join(f'<path class="{cls[c]}" d="{runs(by[c])}"/>' for c in 'dbwBlkry' if c in by)
common=[(x,y,grid[y][x]) for y in range(0,HEAD_ROW) for x in range(W) if grid[y][x]!='.' and grid[y][x]==R[y][x]]
tufts_only=[(x,y,grid[y][x]) for y in range(0,HEAD_ROW) for x in range(W) if grid[y][x]!='.' and grid[y][x]!=R[y][x]]
round_only=[(x,y,R[y][x]) for y in range(0,HEAD_ROW) for x in range(W) if R[y][x]!='.' and grid[y][x]!=R[y][x]]
base_shapes='<g class="form-base">'+cells_group(common)+'<g class="form-tufts">'+cells_group(tufts_only)+'</g><g class="form-round">'+cells_group(round_only)+'</g></g>'
# --- Species heads (test mode «Форма → По виду»): ear shape, face pattern and a few markings after the real owl.
EYES=[(14,14),(29,14)]
def eye_dist(x,y): return min(math.hypot(x-ex,y-ey) for ex,ey in EYES)
def protected(c): return c in 'Dry'
def short_tufts(G):
    G=[r[:] for r in G]
    for y in (0,1):
        G[y]=['.']*W
    return G
def face(G, fill='l', rim=None, rim_from=6.7, inner=None):
    # Repaints the facial disc around the eyes; rim — a ring at its edge, inner — a ring right around the eye rings.
    for y in range(6,HEAD_ROW):
        for x in range(W):
            c=G[y][x]
            if c=='.' or protected(c): continue
            d=eye_dist(x,y)
            if d<=7.6 and (y>=7):
                if rim and d>rim_from: G[y][x]=rim
                elif inner and d<=6.9: G[y][x]=inner
                else: G[y][x]=fill
    return G
def cells(G, pts, c):
    for x,y in pts:
        if 0<=y<len(G) and 0<=x<W and G[y][x]!='.' and not protected(G[y][x]): G[y][x]=c
    return G
def brows(G, c='l'):
    # Pale eyebrows arching over both eyes.
    pts=[]
    for ex,ey in EYES:
        for dx in range(-5,6):
            y=ey-7+(abs(dx)>=3)+(abs(dx)>=5)
            pts+= [(ex+dx,y),(ex+dx,y+1)]
    return cells(G,pts,c)
def throat(G, c='l'):
    return cells(G,[(x,y) for y in (20,21) for x in range(15,29)],c)
def bars(G, rows, c='w', step=6, length=2, offset=0, cols=None):
    pts=[]
    for i,y in enumerate(rows):
        for x in range((offset+(i%2)*3)%step+5, W-5, step):
            if cols and not (cols[0]<=x<=cols[1]): continue
            pts+= [(x+k,y) for k in range(length)]
    return cells(G,pts,c)
species_heads={
 'brown':     lambda: grid_copy(grid),
 'eagle':     lambda: face(grid_copy(grid), 'l', rim='w', rim_from=6.7),
 'shorteared':lambda: face(short_tufts(grid), 'l', inner='w'),
 'rufous':    lambda: face(short_tufts(grid), 'l', rim='w', rim_from=6.7),
 'snowy':     lambda: bars(face(grid_copy(R), 'l'), (3,5), 'w', step=7, length=2, cols=(9,34)),
 'grey':      lambda: cells(face(grid_copy(R), 'l', rim='k', rim_from=6.9, inner='k'), [(21,21),(22,21),(21,20),(22,20)], 'D'),
 'tawny':     lambda: face(grid_copy(R), 'l', rim='w', rim_from=6.7),
 'ural':      lambda: face(grid_copy(R), 'l', rim='k', rim_from=6.7),
 'barn':      lambda: heart(grid_copy(R)),
 'little':    lambda: bars(brows(face(grid_copy(R), 'b'), 'l'), (3,5), 'l', step=6, length=1, cols=(10,33)),
 'burrowing': lambda: throat(brows(face(grid_copy(R), 'b'), 'l'), 'l'),
 'spectacled':lambda: cells(throat(brows(face(grid_copy(R), 'w'), 'l'), 'l'), [(x,y) for x in (21,22) for y in range(9,16)], 'l'),
}
def grid_copy(G): return [r[:] for r in G]
def heart(G):
    # Barn owl: a pale heart-shaped disc with a thin rim and a dip in the middle of the forehead.
    G=face(G,'l',rim='b',rim_from=6.7)
    return cells(G,[(21,7),(22,7),(21,8),(22,8),(21,9),(22,9)],'b')
# Body markings: streaks on the chest of eared owls, bars on the snowy owl, pale spots on the little owl.
def body_marks(key):
    pts={'eagle':[(x,y) for x in (16,22,27) for y in range(24,30)]+[(x,y) for x in (19,25) for y in range(30,34)],
         'brown':[(x,y) for x in (16,22,27) for y in range(25,29)],
         'shorteared':[(x,y) for x in (15,21,27) for y in range(23,27)],
         'snowy':[(x+k,y) for y in (25,29,33) for x in range(12+(y%2)*3,30,7) for k in (0,1)],
         'little':[(x,y) for y in (24,28) for x in range(9,35,5)]}.get(key,[])
    c={'little':'l','snowy':'w'}.get(key,'w')
    out=[]
    for x,y in pts:
        if 0<=y<H and grid[y][x] in 'lkbBw': out.append((x,y,c))
    return out
species_svg=''
body_species=''
for key,make in species_heads.items():
    G=make()
    species_svg+=f'<g class="form-species form-species-{key}">'+cells_group([(x,y,G[y][x]) for y in range(0,HEAD_ROW) for x in range(W) if G[y][x]!='.'])+'</g>'
    marks=body_marks(key)
    if marks: body_species+=f'<g class="form-species form-species-{key}">'+cells_group(marks)+'</g>'
head_shapes=base_shapes+species_svg
body=f'<g class="owl-body"><g {T}>{group(range(HEAD_ROW,H))}{body_species}<path class="owl-f" d="{runs(feet)}"/></g></g>'
head_inner=f'<g {T}>{head_shapes}<path class="owl-p" d="{runs(pupil)}"/><path class="owl-p owl-glint" d="{runs(glint)}"/><path class="mouse-p owl-blush" d="{runs(blush)}"/><g class="owl-lid">{lidsvg}</g></g>'
# back of the head: covers the face area
back={'b':[],'w':[],'d':[]}
for y in range(4,HEAD_ROW+2):
    for x in range(W):
        if grid[y][x]!='.' and S(x,y) and all(S(x+dx,y+dy) for dx,dy in((1,0),(-1,0),(0,1),(0,-1))):
            # plain back of the head: lighter crown, darker nape
            k='B' if y<=7 else 'w' if y>=HEAD_ROW-2 else 'b'
            back.setdefault(k,[]).append((x,y))
for y in range(6,HEAD_ROW+1): back['d'].append((21,y)); back['d'].append((22,y)) if False else None
backsvg=f'<g class="owl-back"><g {T}><path class="owl-b" d="{runs(back["b"])}"/><path class="owl-wing" d="{runs(back["w"])}"/><path class="owl-wing-light" d="{runs(back.get("B",[]))}"/></g></g>'
# lens, 2x
lens_rim=[];lens_glass=[];handle=[];hand=[];big_r=[];big_p=[];lg=[]
LX,LY=14,11
for y in range(-2,30):
    for x in range(-4,28):
        r=math.hypot(x-LX,y-LY)
        if 7.6<r<=9.4: lens_rim.append((x,y))
        elif r<=7.6: lens_glass.append((x,y))
        er=math.hypot(x-14,y-11.5)
        if r<=7.6 and er<=7: big_r.append((x,y))
        if r<=7.6 and er<=4.8: big_p.append((x,y))
for i in range(7):
    for t in range(2): handle.append((19+(i>>1)+t,18+i))
def wing_shape(cx,cy,dx,dy,A,B,box):
    n=math.hypot(dx,dy); dx,dy=dx/n,dy/n
    cells=set()
    for y in range(box[1],box[3]):
        for x in range(box[0],box[2]):
            px,py=x+.5-cx,y+.5-cy
            u=px*dx+py*dy; v=-px*dy+py*dx
            if (u/A)**2+(v/B)**2<=1: cells.add((x,y))
    return cells
def paint_wing(cells, tip_dir):
    d=[];w=[];b=[]
    for x,y in cells:
        if not all(n in cells for n in ((x+1,y),(x-1,y),(x,y+1),(x,y-1))): d.append((x,y))
        elif tip_dir(x,y): d.append((x,y))
        else: w.append((x,y))
    return d,w
# raised left wing gripping the handle (shown while the lens is at the eye)
grip=wing_shape(5,23,-0.45,-0.9,5.5,3,(-4,12,14,32))
grip_d,grip_w=paint_wing(grip, lambda x,y: (x+y)%3==0 and y>=21)
# outstretched wing (shown while the lens is down at the letter): from the grip to the owl's side
reach=wing_shape(18,18,1,-0.28,15.5,3.4,(-2,6,40,30))
# primaries: notches along the lower edge, coverts lighter along the top
reach_d=[];reach_w=[];reach_b=[]
for x,y in reach:
    edge=not all(n in reach for n in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)))
    below=(x,y+1) not in reach or (x,y+2) not in reach
    if edge or (below and x%3==0 and x<30): reach_d.append((x,y))
    elif (x,y-1) not in reach or (x,y-2) not in reach: reach_b.append((x,y))
    else: reach_w.append((x,y))
lg=[(10,10),(11,10),(10,11),(9,6),(10,6),(8,7)]
def neg(cells):  # runs() needs non-negative? no, fine
    return runs(cells)
lens=f'<g class="owl-lens"><g {T}><path class="lens-glass" d="{runs(lens_glass)}"/><g class="lens-eye"><path class="owl-r" d="{runs(big_r)}"/><path class="owl-p" d="{runs(big_p)}"/><path class="lens-glint" d="{runs([(10,7),(11,7),(10,8),(11,8),(16,14)])}"/></g><path class="lens-glint" d="{runs([(10,6),(11,6),(9,7)])}"/><path class="lens-rim" d="{runs(lens_rim)}"/><path class="lens-handle" d="{runs(handle)}"/><g class="lens-wing">{pxl_paths("grip",3,19)}</g><g class="lens-mid">{pxl_paths("wing_mid",14,15)}</g><g class="lens-reach">{pxl_paths("reach",19,10)}</g></g></g></g>'
head=f'<g class="owl-head">{head_inner}{backsvg}</g><g class="owl-wings"><g {T}>{pxl_paths("wing_r",29,20)}<g class="owl-wing-left">{pxl_paths("wing_l",4,20)}</g></g></g>'
lensback=f'<g class="owl-lens-back"><g {T}><path class="lens-glass" d="{runs(lens_glass)}"/><path class="lens-rim" d="{runs(lens_rim)}"/><path class="lens-handle" d="{runs(handle)}"/></g></g>'
json.dump({'body':body,'head':head,'back':backsvg,'lens':lens,'lensback':lensback},open('/tmp/owlgen/parts.json','w'))
for row in grid: print(''.join(row))
