# Generates docs/factory/factory-diagram.html (16:9) and, with a second argument, factory-diagram-4x5.html (LinkedIn); render with Playwright at scale 2.
import sys
F = '../../outputs/mail-dashboard/fonts/'
BG, CARD, LINE, TXT, MUT = '#0d1626', '#152238', '#2a3b58', '#eef3fb', '#8b9bb6'
AMB, BLU, MNT = '#f5b642', '#8ecbff', '#7fd8be'

nodes = [
  ('01', 'PM', ['Keeps 3 ideas', 'waiting; reviews', 'the UI on request'], 'Sonnet', 'agent'),
  ('02', 'QA review', ['Sizes each idea', 'S · M · L and', 'names the risks'], 'Haiku', 'agent'),
  ('03', 'You', ['Do · Defer · Reject', 'or auto mode: one', 'idea a day by itself'], None, 'gate'),
  ('04', 'Developer', ['Writes code and', 'tests; L tasks', 'get a plan first'], 'Opus', 'agent'),
  ('05', 'Publisher', ['Takes the diff,', 'scans it, commits', 'and opens the PR'], 'no model', 'plain'),
  ('06', 'QA browser', ['Runs the UI on', 'demo mail, takes', 'screenshots'], 'Sonnet', 'agent'),
  ('07', 'You', ['Merge or rework;', 'auto mode merges', 'clean PRs itself'], None, 'gate'),
  ('08', 'Writer', ['Updates the docs', 'and screenshots', 'in master'], 'Sonnet', 'agent'),
]
W, H, GAP, X0, Y = 180, 196, 48, 72, 300
xs = [X0 + i * (W + GAP) for i in range(len(nodes))]
o = []
a = o.append
a(f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:JBM;src:url({F}jetbrains-mono-latin-400-normal.woff2)}}
@font-face{{font-family:JBM;font-weight:600;src:url({F}jetbrains-mono-latin-600-normal.woff2)}}
html,body{{margin:0;background:{BG}}}
svg{{display:block;font-family:-apple-system,"SF Pro Display","Helvetica Neue",sans-serif}}
.m{{font-family:JBM,monospace}}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
<defs>
 <radialGradient id="glow" cx="80%" cy="0%" r="70%"><stop offset="0" stop-color="#1d3358"/><stop offset="1" stop-color="{BG}"/></radialGradient>
 <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{MUT}"/></marker>
 <marker id="aa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{AMB}"/></marker>
 <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#1c2b45"/></pattern>
 <clipPath id="av"><circle cx="1774" cy="112" r="62"/></clipPath>
</defs>
<rect width="1920" height="1080" fill="url(#glow)"/>
<rect width="1920" height="1080" fill="url(#dots)" opacity=".7"/>
<text x="72" y="92" class="m" font-size="20" fill="{AMB}" letter-spacing="3">MAIL RADAR · AGENT FACTORY</text>
<text x="72" y="152" font-size="56" font-weight="700" fill="{TXT}">A team of Claude agents builds my app</text>
<text x="72" y="194" font-size="25" fill="{MUT}">Claude Code on GitHub Actions. Agents propose, build, test and document; I decide with one tap in Telegram.</text>
<circle cx="1774" cy="112" r="66" fill="none" stroke="{AMB}" stroke-width="2" opacity=".6"/>
<image href="bot-avatar.png" x="1712" y="50" width="124" height="124" clip-path="url(#av)" style="image-rendering:pixelated"/>
''')
# stage labels
for label, i0, i1, col in [('IDEA', 0, 2, BLU), ('BUILD', 3, 5, MNT), ('SHIP', 6, 7, AMB)]:
    x1, x2 = xs[i0], xs[i1] + W
    a(f'<line x1="{x1}" y1="256" x2="{x2}" y2="256" stroke="{col}" stroke-width="2" opacity=".55"/>')
    a(f'<text x="{x1}" y="244" class="m" font-size="17" font-weight="600" fill="{col}" letter-spacing="3">{label}</text>')
# rework loop QA browser -> Developer
cx4, cx6 = xs[3] + W / 2, xs[5] + W / 2
a(f'<path d="M{cx6},{Y-4} C{cx6},{Y-46} {cx4},{Y-46} {cx4},{Y-8}" fill="none" stroke="{AMB}" stroke-width="2.2" stroke-dasharray="7 6" marker-end="url(#aa)"/>')
a(f'<rect x="{(cx4+cx6)/2-112}" y="{Y-50}" width="224" height="28" rx="14" fill="{BG}" stroke="{AMB}" stroke-width="1.5"/>')
a(f'<text x="{(cx4+cx6)/2}" y="{Y-30}" text-anchor="middle" class="m" font-size="15" fill="{AMB}">rework · as needed</text>')
# arrows
for i in range(len(nodes) - 1):
    a(f'<line x1="{xs[i]+W+6}" y1="{Y+H/2}" x2="{xs[i+1]-6}" y2="{Y+H/2}" stroke="{MUT}" stroke-width="2.2" marker-end="url(#ar)"/>')
# nodes
for (num, title, desc, model, kind), x in zip(nodes, xs):
    if kind == 'gate':
        fill, stroke, dash, tcol = '#2a2210', AMB, '', AMB
    elif kind == 'plain':
        fill, stroke, dash, tcol = '#111c2f', '#4a5b78', ' stroke-dasharray="6 5"', TXT
    else:
        fill, stroke, dash, tcol = CARD, LINE, '', TXT
    a(f'<rect x="{x}" y="{Y}" width="{W}" height="{H}" rx="18" fill="{fill}" stroke="{stroke}" stroke-width="1.8"{dash}/>')
    a(f'<text x="{x+20}" y="{Y+34}" class="m" font-size="14" fill="{MUT}">{num}</text>')
    a(f'<text x="{x+20}" y="{Y+70}" font-size="26" font-weight="700" fill="{tcol}">{title}</text>')
    for k, line in enumerate(desc):
        a(f'<text x="{x+20}" y="{Y+102+k*23}" font-size="17.5" fill="{MUT}">{line}</text>')
    if model:
        col = MUT if model == 'no model' else BLU
        pw = 14 + len(model) * 9.4
        a(f'<rect x="{x+W-20-pw}" y="{Y+16}" width="{pw}" height="26" rx="13" fill="none" stroke="{col}" stroke-width="1.4" opacity=".85"/>')
        a(f'<text x="{x+W-20-pw/2}" y="{Y+34}" text-anchor="middle" class="m" font-size="14" fill="{col}">{model}</text>')
# how each step is tuned: mint = credits, blue = safety, amber = recovery
TAGS = {0: ('tops up to 3', MNT), 1: ('cheapest model', MNT), 3: ('keeps WIP work', AMB),
        4: ('secret scan', BLU), 5: ('skips if no UI', MNT), 7: ('shots on UI only', MNT)}
for i, (text, col) in TAGS.items():
    x = xs[i]
    a(f'<line x1="{x+20}" y1="{Y+160}" x2="{x+W-20}" y2="{Y+160}" stroke="{LINE}" stroke-width="1"/>')
    a(f'<circle cx="{x+25}" cy="{Y+178}" r="4" fill="{col}"/>')
    a(f'<text x="{x+36}" y="{Y+183}" class="m" font-size="13.5" fill="{col}">{text}</text>')
# telegram band
BY, BH = 568, 104
for i, (_, _, _, _, kind) in enumerate(nodes):
    if kind == 'gate':
        cx = xs[i] + W / 2
        a(f'<line x1="{cx}" y1="{Y+H}" x2="{cx}" y2="{BY}" stroke="{AMB}" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round"/>')
        a(f'<circle cx="{cx}" cy="{BY}" r="5" fill="{AMB}"/>')
a(f'<rect x="{X0}" y="{BY}" width="{xs[-1]+W-X0}" height="{BH}" rx="22" fill="#12233b" stroke="#2c4a72" stroke-width="1.8"/>')
a(f'<circle cx="{X0+56}" cy="{BY+BH/2}" r="28" fill="#2aabee"/>')
a(f'<path d="M{X0+42},{BY+BH/2+1} L{X0+70},{BY+BH/2-11} L{X0+64},{BY+BH/2+14} L{X0+56},{BY+BH/2+5} L{X0+52},{BY+BH/2+12} L{X0+51},{BY+BH/2+3} z" fill="#fff"/>')
a(f'<text x="{X0+104}" y="{BY+44}" font-size="25" font-weight="700" fill="{TXT}">Telegram is the control room</text>')
a(f'<text x="{X0+104}" y="{BY+78}" font-size="19" fill="{MUT}">Answers in seconds (GitHub Actions, no server)  ·  live progress by stage  ·  pinned status  ·  /status  /list  /task  /ideas  /auto  ·  morning digest</text>')
# panels
panels = [
  ('Locked down', BLU, ['Read-only token, no sudo, egress blocked', 'Outside PRs: read as text, then taken in', 'Only a job without a model pushes', 'Diff scanned for the Claude token', 'actionlint + zizmor, Dependabot']),
  ('Self-healing', AMB, ['Usage limit → pause and auto-resume', 'Unfinished work kept in a WIP branch', 'Retried once; in auto mode up to 5×', 'Every failure explained + Retry', 'Watchdog on the Telegram poll']),
  ('Lean on credits', MNT, ['A model per role: Opus builds,', '  Sonnet checks, Haiku sizes', 'Browser QA only if the UI changed', 'PM only tops ideas up to 3', 'Usage per role in /usage']),
]
PY, PH, PG = 724, 268, 32
PW = (xs[-1] + W - X0 - 2 * PG) / 3
for k, (title, col, lines) in enumerate(panels):
    x = X0 + k * (PW + PG)
    a(f'<rect x="{x}" y="{PY}" width="{PW}" height="{PH}" rx="20" fill="{CARD}" stroke="{LINE}" stroke-width="1.6"/>')
    a(f'<rect x="{x}" y="{PY+26}" width="5" height="34" rx="2" fill="{col}"/>')
    a(f'<text x="{x+28}" y="{PY+54}" font-size="27" font-weight="700" fill="{TXT}">{title}</text>')
    for j, line in enumerate(lines):
        y = PY + 100 + j * 36
        if not line.startswith('  '):
            a(f'<circle cx="{x+34}" cy="{y-6}" r="4" fill="{col}"/>')
        a(f'<text x="{x+52}" y="{y}" font-size="20" fill="#c9d4e6">{line.strip()}</text>')
    if k == 2:
        pass
a(f'<text x="{X0}" y="1040" class="m" font-size="16" fill="{MUT}">github.com/alek-sun/mail-radar</text>')
a(f'<text x="{xs[-1]+W}" y="1040" text-anchor="end" class="m" font-size="16" fill="{MUT}">built with Claude Code · GitHub Actions · Telegram Bot API</text>')
a('</svg></body></html>')
open(sys.argv[1], 'w').write('\n'.join(o))

# Portrait 4:5 version for LinkedIn (1080x1350): a big hook, a vertical timeline, three tiles.
if len(sys.argv) > 2:
    PWID, PHEI, M = 1080, 1350, 64
    rows = [
      ('PM', 'Sonnet', 'Keeps 3 ideas waiting, reviews the UI on request', 'agent'),
      ('QA review', 'Haiku', 'Sizes each idea: S · M · L, with risks', 'agent'),
      ('You', None, 'Do · Defer · Reject — or auto mode, one idea a day', 'gate'),
      ('Developer', 'Opus', 'Writes the code and the tests', 'agent'),
      ('Publisher', 'no model', 'Scans the diff and opens the PR', 'plain'),
      ('QA browser', 'Sonnet', 'Clicks through the UI, sends screenshots', 'agent'),
      ('You', None, 'Merge or type what’s wrong; auto merges clean PRs', 'gate'),
      ('Writer', 'Sonnet', 'Updates the docs in master', 'agent'),
    ]
    o = []
    a = o.append
    a(f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:JBM;src:url({F}jetbrains-mono-latin-400-normal.woff2)}}
@font-face{{font-family:JBM;font-weight:600;src:url({F}jetbrains-mono-latin-600-normal.woff2)}}
html,body{{margin:0;background:{BG}}}
svg{{display:block;font-family:-apple-system,"SF Pro Display","Helvetica Neue",sans-serif}}
.m{{font-family:JBM,monospace}}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{PWID}" height="{PHEI}" viewBox="0 0 {PWID} {PHEI}">
<defs>
 <radialGradient id="glow" cx="90%" cy="0%" r="85%"><stop offset="0" stop-color="#1f385f"/><stop offset="1" stop-color="{BG}"/></radialGradient>
 <marker id="aa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{AMB}"/></marker>
 <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#1c2b45"/></pattern>
 <clipPath id="av"><circle cx="{M+30}" cy="1296" r="30"/></clipPath>
</defs>
<rect width="{PWID}" height="{PHEI}" fill="url(#glow)"/>
<rect width="{PWID}" height="{PHEI}" fill="url(#dots)" opacity=".7"/>
<text x="{M}" y="96" class="m" font-size="21" font-weight="600" fill="{AMB}" letter-spacing="3">MAIL RADAR · AGENT FACTORY</text>
<text x="{M}" y="182" font-size="68" font-weight="800" fill="{TXT}" letter-spacing="-1">Claude agents build</text>
<text x="{M}" y="260" font-size="68" font-weight="800" fill="{TXT}" letter-spacing="-1">my app. I just tap</text>
<text x="{M}" y="338" font-size="68" font-weight="800" fill="{AMB}" letter-spacing="-1">“Merge”.</text>
""")
    PTAGS = {0: ('tops ideas up to 3', MNT), 1: ('cheapest model', MNT), 3: ('saves unfinished work', AMB),
             4: ('scans for secrets', BLU), 5: ('skipped if no UI change', MNT), 7: ('reshoots on UI change only', MNT)}
    TY, RH, CX = 388, 84, M + 26
    a(f'<line x1="{CX}" y1="{TY+RH/2}" x2="{CX}" y2="{TY+RH*7.5}" stroke="{LINE}" stroke-width="3"/>')
    for i, (name, model, desc, kind) in enumerate(rows):
        y = TY + i * RH
        cy = y + RH / 2
        gate = kind == 'gate'
        if gate:
            a(f'<rect x="{M-12}" y="{y+6}" width="{PWID-2*M+24}" height="{RH-12}" rx="18" fill="#2a2210" stroke="{AMB}" stroke-width="2"/>')
        ring = AMB if gate else ('#4a5b78' if kind == 'plain' else BLU)
        a(f'<circle cx="{CX}" cy="{cy}" r="21" fill="{BG if not gate else "#2a2210"}" stroke="{ring}" stroke-width="2.5"/>')
        a(f'<text x="{CX}" y="{cy+6}" text-anchor="middle" class="m" font-size="16" font-weight="600" fill="{ring}">{i+1}</text>')
        tx = CX + 48
        a(f'<text id="n{i}" x="{tx}" y="{cy-6}" font-size="31" font-weight="700" fill="{AMB if gate else TXT}">{name}</text>')
        if model:
            col = MUT if model == 'no model' else BLU
            pw = 18 + len(model) * 10.2
            # the script below moves the pill right after the measured name
            a(f'<g class="pill" data-for="n{i}"><rect x="0" y="{cy-32}" width="{pw}" height="30" rx="15" fill="none" stroke="{col}" stroke-width="1.6"/>')
            a(f'<text x="{pw/2}" y="{cy-11}" text-anchor="middle" class="m" font-size="17" fill="{col}">{model}</text></g>')
        a(f'<text x="{tx}" y="{cy+28}" font-size="23" fill="{"#e9d3a6" if gate else MUT}">{desc}</text>')
        if i in PTAGS:
            text, col = PTAGS[i]
            rx = PWID - M - (78 if 3 <= i <= 5 else 4)
            a(f'<text x="{rx}" y="{cy-12}" text-anchor="end" class="m" font-size="17" font-weight="600" fill="{col}">{text}</text>')
            a(f'<circle cx="{rx - len(text) * 10.25 - 12}" cy="{cy-18}" r="5" fill="{col}"/>')
    # rework loop on the right: QA browser (row 6) back to Developer (row 4)
    y4, y6, RX = TY + 3 * RH + RH / 2, TY + 5 * RH + RH / 2, PWID - M
    a(f'<path d="M{RX-30},{y6} C{RX+22},{y6} {RX+22},{y4} {RX-24},{y4}" fill="none" stroke="{AMB}" stroke-width="2.4" stroke-dasharray="8 6" marker-end="url(#aa)"/>')
    a(f'<text x="{RX-14}" y="{(y4+y6)/2+30}" text-anchor="end" class="m" font-size="18" fill="{AMB}">rework</text>')
    tiles = [
      ('Lean', MNT, 'A model per role, no', 'run without a change'),
      ('Locked down', BLU, 'Read-only agents; outside', 'PRs reviewed before a run'),
      ('Self-healing', AMB, 'Pauses on limits,', 'retries and resumes'),
    ]
    TT, TH, TG = 1094, 132, 20
    TW = (PWID - 2 * M - 2 * TG) / 3
    for k, (title, col, l1, l2) in enumerate(tiles):
        x = M + k * (TW + TG)
        a(f'<rect x="{x}" y="{TT}" width="{TW}" height="{TH}" rx="18" fill="{CARD}" stroke="{LINE}" stroke-width="1.6"/>')
        a(f'<circle cx="{x+30}" cy="{TT+28}" r="7" fill="{col}"/>')
        a(f'<text x="{x+22}" y="{TT+64}" font-size="28" font-weight="700" fill="{TXT}">{title}</text>')
        a(f'<text x="{x+22}" y="{TT+94}" font-size="19" fill="{MUT}">{l1}</text>')
        a(f'<text x="{x+22}" y="{TT+118}" font-size="19" fill="{MUT}">{l2}</text>')
    a(f'<circle cx="{M+30}" cy="1296" r="32" fill="none" stroke="{AMB}" stroke-width="1.6" opacity=".6"/>')
    a(f'<image href="bot-avatar.png" x="{M}" y="1266" width="60" height="60" clip-path="url(#av)" style="image-rendering:pixelated"/>')
    a(f'<text x="{M+78}" y="1290" font-size="20" font-weight="700" fill="{TXT}">Run from Telegram on GitHub Actions</text>')
    a(f'<text x="{M+78}" y="1316" class="m" font-size="16" fill="{MUT}">github.com/alek-sun/mail-radar</text>')
    a(f'<text x="{PWID-M}" y="1316" text-anchor="end" class="m" font-size="16" fill="{MUT}">built with Claude Code</text>')
    a('</svg><script>document.fonts.ready.then(()=>{for(const g of document.querySelectorAll(".pill")){const b=document.getElementById(g.dataset.for).getBBox();g.setAttribute("transform",`translate(${b.x+b.width+16},0)`)}})</script></body></html>')
    open(sys.argv[2], 'w').write('\n'.join(o))
