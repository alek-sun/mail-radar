# Rim lighting instead of a diagonal split: lit crescent along the upper left edges, shadow crescent along the lower right.
import re
src=open('owl_fluffy_backup.px.js').read()
old=open('owl_before_fluff.px.js').read()
def grab(text,name):
    a=text.index(f'sprite("{name}", `')+len(f'sprite("{name}", `')+1; b=text.index('`)',a)
    rows=[r.strip() for r in text[a:b].split('\n')]
    W=max(map(len,rows)); return [list(r.ljust(W,'.')) for r in rows]
def put(text,name,G):
    a=text.index(f'sprite("{name}"'); b=text.index('`)',a)+2
    return text[:a]+f'sprite("{name}", `\n'+'\n'.join('  '+''.join(r) for r in G)+'`)'+text[b:]
def shade(G, body='bBw', lit='B', mid='b', dark='w', belly='lk'):
    H=len(G); W=len(G[0])
    get=lambda x,y: G[y][x] if 0<=y<H and 0<=x<W else '.'
    out=[r[:] for r in G]
    for y in range(H):
        for x in range(W):
            c=G[y][x]
            if c in body:
                inside=lambda xx,yy: get(xx,yy) not in '.'
                if not inside(x-1,y-2) or not inside(x-2,y-1): out[y][x]=lit
                elif not inside(x+2,y+1) or not inside(x+1,y+2) or not inside(x+2,y+2) or not inside(x+3,y): out[y][x]=dark
                else: out[y][x]=mid
            elif c in belly and y>=21:
                inb=lambda xx,yy: get(xx,yy) in belly
                out[y][x]='k' if (not inb(x+2,y+1) or not inb(x+1,y+2) or not inb(x+2,y)) and x>=17 else 'l'
    return out

def clean_beak(G):
    # Plain face around the beak, no dark strokes beside it; the beak itself is a small hook apart from the eye rings.
    for y in range(15,22):
        for x in range(18,26):
            if G[y][x] not in 'Dr': G[y][x]='l'
    # The dotted line along the lower edge of the face disc reads as a broken stroke: the face simply runs into the chest.
    for y in range(14,22):
        for x in range(len(G[y])):
            if G[y][x]=='k': G[y][x]='l'
    for y,xs in ((17,(21,22)),(18,(20,21,22,23)),(19,(20,21,22,23)),(20,(21,22))):
        for x in xs: G[y][x]='y'
    return G
base=grab(old,'base')
for y in range(len(base)):
    for x in range(len(base[0])):
        if y<=9 and base[y][x]=='w': base[y][x]='b'
base=shade(base)
# three soft chevrons on the chest
for cx,ry in ((16,25),(22,25),(19,29)):
    for dx,dy in ((-1,0),(0,1),(1,0)):
        if base[ry+dy][cx+dx]=='l': base[ry+dy][cx+dx]='k'
base[4][7]='B'; base[34][10]='b'; clean_beak(base)
src=put(src,'base',base)
rnd=grab(src,'base_round')
newr=[r[:] for r in grab(old,'base')]
for y in range(len(newr)):
    for x in range(len(newr[0])):
        if y<=9 and newr[y][x]=='w': newr[y][x]='b'
for y in range(0,7): newr[y]=[{'B':'b','w':'b'}.get(c,c) for c in rnd[y]]
newr=shade(newr)
for cx,ry in ((16,25),(22,25),(19,29)):
    for dx,dy in ((-1,0),(0,1),(1,0)):
        if newr[ry+dy][cx+dx]=='l': newr[ry+dy][cx+dx]='k'
newr[34][10]='b'; clean_beak(newr)
src=put(src,'base_round',newr)
# wings: plain fill, a lit rim along the top and the side facing the light, no scattered dots
def wing(G, lit_left=True):
    H=len(G); W=len(G[0])
    get=lambda x,y: G[y][x] if 0<=y<H and 0<=x<W else '.'
    interior=lambda x,y: all(get(x+dx,y+dy)!='.' for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)))
    out=[[('w' if c in 'DwB' and interior(x,y) else c) for x,c in enumerate(r)] for y,r in enumerate(G)]
    g2=lambda x,y: out[y][x] if 0<=y<H and 0<=x<W else '.'
    side=-1 if lit_left else 1
    for y in range(H):
        for x in range(W):
            if out[y][x]=='w' and y<H*0.6 and g2(x+side,y) in 'D.': out[y][x]='B'
    return out
wl=wing(grab(src,'wing_l'),True)
wr=[r[::-1] for r in grab(src,'wing_l')]
wr=wing(wr,True)
src=put(src,'wing_l',wl)
a=src.index('sprite("wing_r"'); b=src.index('\n',a)
src=src[:a]+'sprite("wing_r", `\n'+'\n'.join('  '+''.join(r) for r in wr)+'`)'+src[b:]
for name in ('grip','reach','wing_mid'):
    src=put(src,name,wing(grab(src,name),True))
open('owl.px.js','w').write(src)
for name in ('base','wing_l','wing_r','grip'):
    print(name); print('\n'.join(''.join(r) for r in grab(src,name)))
