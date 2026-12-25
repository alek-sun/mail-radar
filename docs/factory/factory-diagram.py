# Generates docs/factory/factory-diagram.html (16:9) and, with a second argument, factory-diagram-4x5.html (LinkedIn); render with Playwright at scale 2.
import sys
F = '../../outputs/mail-dashboard/fonts/'
BG, CARD, LINE, TXT, MUT = '#0d1626', '#152238', '#2a3b58', '#eef3fb', '#8b9bb6'
AMB, BLU, MNT = '#f5b642', '#8ecbff', '#7fd8be'

nodes = [
  ('01', 'PM', ['Proposes 2 ideas', 'a day, turns your', '/task into specs'], 'Sonnet', 'agent'),
  ('02', 'QA review', ['Sizes each idea', 'S · M · L and', 'names the risks'], 'Haiku', 'agent'),
  ('03', 'You', ['Do · Defer · Reject', 'one tap in', 'Telegram'], None, 'gate'),
  ('04', 'Developer', ['Writes code and', 'tests; L tasks', 'get a plan first'], 'Opus', 'agent'),
  ('05', 'Publisher', ['Takes the diff,', 'scans it, commits', 'and opens the PR'], 'no model', 'plain'),
  ('06', 'QA browser', ['Runs the UI on', 'demo mail, takes', 'screenshots'], 'Sonnet', 'agent'),
  ('07', 'You', ['Merge · Rework', 'Open on Mac;', 'conflicts → Opus'], None, 'gate'),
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
a(f'<text x="{(cx4+cx6)/2}" y="{Y-30}" text-anchor="middle" class="m" font-size="15" fill="{AMB}">rework · up to 2 rounds</text>')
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
a(f'<text x="{X0+104}" y="{BY+78}" font-size="19" fill="{MUT}">A poll every minute (cron-job.org → GitHub Actions)  ·  live progress by stage  ·  pinned status  ·  /task  /status  /list  ·  morning digest</text>')
# panels
panels = [
  ('Security', BLU, ['Agents get a read-only token', 'Network egress blocked, no sudo', 'Only a job without a model pushes', 'Diff scanned for the Claude token', 'actionlint + zizmor, Dependabot']),
  ('Resilience', AMB, ['Usage limit → pause and auto-resume', 'Unfinished work kept in a WIP branch', 'Transient errors retried once', 'Every failure explained + Retry', 'Watchdog on the Telegram poll']),
  ('Economy', MNT, ['A model per role: Opus builds,', '  Sonnet checks, Haiku sizes', 'Browser QA only if the UI changed', 'PM waits while 3 ideas are open', 'Usage per role in /usage']),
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

# Portrait 4:5 version for LinkedIn (1080x1350): the same steps as a snake, 4 per row.
if len(sys.argv) > 2:
    PWID, PHEI, M = 1080, 1350, 60
    o = []
    a = o.append
    a(f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:JBM;src:url({F}jetbrains-mono-latin-400-normal.woff2)}}
@font-face{{font-family:JBM;font-weight:600;src:url({F}jetbrains-mono-latin-600-normal.woff2)}}
html,body{{margin:0;background:{BG}}}
svg{{display:block;font-family:-apple-system,"SF Pro Display","Helvetica Neue",sans-serif}}
.m{{font-family:JBM,monospace}}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{PWID}" height="{PHEI}" viewBox="0 0 {PWID} {PHEI}">
<defs>
 <radialGradient id="glow" cx="90%" cy="0%" r="80%"><stop offset="0" stop-color="#1d3358"/><stop offset="1" stop-color="{BG}"/></radialGradient>
 <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{MUT}"/></marker>
 <marker id="aa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{AMB}"/></marker>
 <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#1c2b45"/></pattern>
 <clipPath id="av"><circle cx="958" cy="112" r="56"/></clipPath>
</defs>
<rect width="{PWID}" height="{PHEI}" fill="url(#glow)"/>
<rect width="{PWID}" height="{PHEI}" fill="url(#dots)" opacity=".7"/>
<text x="{M}" y="86" class="m" font-size="18" fill="{AMB}" letter-spacing="3">MAIL RADAR · AGENT FACTORY</text>
<text x="{M}" y="148" font-size="52" font-weight="700" fill="{TXT}">A team of Claude agents</text>
<text x="{M}" y="206" font-size="52" font-weight="700" fill="{TXT}">builds my app</text>
<text x="{M}" y="252" font-size="22" fill="{MUT}">Agents propose, build, test and document on GitHub Actions.</text>
<text x="{M}" y="282" font-size="22" fill="{MUT}">I decide with one tap in Telegram.</text>
<circle cx="958" cy="112" r="60" fill="none" stroke="{AMB}" stroke-width="2" opacity=".6"/>
<image href="bot-avatar.png" x="902" y="56" width="112" height="112" clip-path="url(#av)" style="image-rendering:pixelated"/>
''')
    CW, CH, CG, RG, Y1 = 216, 192, 32, 84, 330
    Y2 = Y1 + CH + RG
    pos = [(M + c * (CW + CG), Y1) for c in range(4)] + [(M + c * (CW + CG), Y2) for c in (3, 2, 1, 0)]
    # snake arrows
    for i in range(7):
        (x1, y1), (x2, y2) = pos[i], pos[i + 1]
        if y1 == y2 and x2 > x1:
            a(f'<line x1="{x1+CW+4}" y1="{y1+CH/2}" x2="{x2-4}" y2="{y2+CH/2}" stroke="{MUT}" stroke-width="2" marker-end="url(#ar)"/>')
        elif y1 == y2:
            a(f'<line x1="{x1-4}" y1="{y1+CH/2}" x2="{x2+CW+4}" y2="{y2+CH/2}" stroke="{MUT}" stroke-width="2" marker-end="url(#ar)"/>')
        else:
            a(f'<line x1="{x1+CW-40}" y1="{y1+CH+4}" x2="{x2+CW-40}" y2="{y2-4}" stroke="{MUT}" stroke-width="2" marker-end="url(#ar)"/>')
    # rework loop: QA browser (row 2, col 3) back to Developer (row 1, col 4)
    qx, dx = pos[5][0] + CW / 2, pos[3][0] + 50
    a(f'<path d="M{qx},{Y2-4} C{qx},{Y2-52} {dx},{Y1+CH+40} {dx},{Y1+CH+6}" fill="none" stroke="{AMB}" stroke-width="2" stroke-dasharray="7 6" marker-end="url(#aa)"/>')
    a(f'<rect x="{qx-150}" y="{Y1+CH+28}" width="200" height="26" rx="13" fill="{BG}" stroke="{AMB}" stroke-width="1.4"/>')
    a(f'<text x="{qx-50}" y="{Y1+CH+46}" text-anchor="middle" class="m" font-size="13.5" fill="{AMB}">rework · up to 2 rounds</text>')
    for (num, title, desc, model, kind), (x, y) in zip(nodes, pos):
        if kind == 'gate':
            fill, stroke, dash, tcol = '#2a2210', AMB, '', AMB
        elif kind == 'plain':
            fill, stroke, dash, tcol = '#111c2f', '#4a5b78', ' stroke-dasharray="6 5"', TXT
        else:
            fill, stroke, dash, tcol = CARD, LINE, '', TXT
        a(f'<rect x="{x}" y="{y}" width="{CW}" height="{CH}" rx="18" fill="{fill}" stroke="{stroke}" stroke-width="1.8"{dash}/>')
        a(f'<text x="{x+18}" y="{y+32}" class="m" font-size="13" fill="{MUT}">{num}</text>')
        a(f'<text x="{x+18}" y="{y+68}" font-size="25" font-weight="700" fill="{tcol}">{title}</text>')
        for k, line in enumerate(desc):
            a(f'<text x="{x+18}" y="{y+100+k*23}" font-size="17" fill="{MUT}">{line}</text>')
        if model:
            col = MUT if model == 'no model' else BLU
            pw = 14 + len(model) * 8.8
            a(f'<rect x="{x+CW-18-pw}" y="{y+14}" width="{pw}" height="25" rx="12.5" fill="none" stroke="{col}" stroke-width="1.4" opacity=".85"/>')
            a(f'<text x="{x+CW-18-pw/2}" y="{y+31}" text-anchor="middle" class="m" font-size="13" fill="{col}">{model}</text>')
    BY, BH = Y2 + CH + 44, 126
    a(f'<rect x="{M}" y="{BY}" width="{PWID-2*M}" height="{BH}" rx="22" fill="#12233b" stroke="#2c4a72" stroke-width="1.8"/>')
    cx, cy = M + 54, BY + BH / 2
    a(f'<circle cx="{cx}" cy="{cy}" r="28" fill="#2aabee"/>')
    a(f'<path d="M{cx-14},{cy+1} L{cx+14},{cy-11} L{cx+8},{cy+14} L{cx},{cy+5} L{cx-4},{cy+12} L{cx-5},{cy+3} z" fill="#fff"/>')
    a(f'<text x="{M+102}" y="{BY+42}" font-size="24" font-weight="700" fill="{TXT}">Telegram is the control room</text>')
    a(f'<text x="{M+102}" y="{BY+74}" font-size="18" fill="{MUT}">A poll every minute · live progress by stage · pinned status</text>')
    a(f'<text x="{M+102}" y="{BY+102}" font-size="18" fill="{MUT}">/task  /status  /list · morning digest · Retry on any failure</text>')
    short = [
      ('Security', BLU, ['Read-only token for agents', 'Egress blocked, no sudo', 'Only a no-model job pushes', 'Every diff scanned for tokens', 'actionlint + zizmor']),
      ('Resilience', AMB, ['Limit → pause, auto-resume', 'WIP branch keeps the work', 'Transient errors retried', 'Every failure explained', 'Watchdog on the poll']),
      ('Economy', MNT, ['Opus builds', 'Sonnet checks', 'Haiku sizes ideas', 'Browser QA only on UI', 'PM waits at 3 ideas']),
    ]
    PY, PG2 = BY + BH + 36, 24
    PW2, PH2 = (PWID - 2 * M - 2 * PG2) / 3, 262
    for k, (title, col, lines) in enumerate(short):
        x = M + k * (PW2 + PG2)
        a(f'<rect x="{x}" y="{PY}" width="{PW2}" height="{PH2}" rx="18" fill="{CARD}" stroke="{LINE}" stroke-width="1.6"/>')
        a(f'<rect x="{x}" y="{PY+22}" width="5" height="30" rx="2" fill="{col}"/>')
        a(f'<text x="{x+22}" y="{PY+46}" font-size="24" font-weight="700" fill="{TXT}">{title}</text>')
        for j, line in enumerate(lines):
            yy = PY + 88 + j * 34
            a(f'<circle cx="{x+26}" cy="{yy-5}" r="3.5" fill="{col}"/>')
            a(f'<text x="{x+40}" y="{yy}" font-size="16.5" fill="#c9d4e6">{line}</text>')
    a(f'<text x="{M}" y="{PHEI-34}" class="m" font-size="15" fill="{MUT}">github.com/alek-sun/mail-radar</text>')
    a(f'<text x="{PWID-M}" y="{PHEI-34}" text-anchor="end" class="m" font-size="15" fill="{MUT}">built with Claude Code</text>')
    a('</svg></body></html>')
    open(sys.argv[2], 'w').write('\n'.join(o))
