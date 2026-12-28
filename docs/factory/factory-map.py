# Generates factory-map.html: the agent factory with measured results. Run in docs/factory, then shoot .page with Playwright at scale 2.
# The numbers are a snapshot of GitHub data (pull requests, issue labels, run times, "Usage" notices) for 23-28 December 2026.
import math
F = '../../outputs/mail-dashboard/fonts/'
BG, INK, MUT, LINE, BLUE, PALE = '#f4f6fa', '#172033', '#56627a', '#cfd8e8', '#2457c5', '#e8eefb'
AMB, AMBP, GRN, GRNP = '#a84f0a', '#fff0de', '#23744a', '#e6f4ea'
# Minutes from "Do" to merge, one per shipped idea.
LEAD = [33, 37, 909, 172, 115, 14, 20, 43, 114, 13, 10, 15, 60, 1475, 13, 119, 155, 47, 827, 12, 33, 76, 14, 142]
REWORKED = 8
COST = [('Developer', 33.3, 'code, plans, rework'), ('QA', 24.1, 'browser, reviews, audits'), ('PM', 9.7, 'ideas, briefs, UX walks'), ('Writer', 9.2, 'docs, screenshots')]
assert len(LEAD) == 24

W, H = 1920, 2100
o = []
def text(x, y, s, size=17, fill=INK, weight=400, anchor='start', extra=''):
    o.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}" {extra}>{s}</text>')
def rect(x, y, w, h, fill, stroke='none', sw=1.5, extra=''):
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>')
def path(d, col=INK, dash='', marker='a'):
    o.append(f'<path d="{d}" fill="none" stroke="{col}" stroke-width="2.4" stroke-dasharray="{dash}" marker-end="url(#{marker})"/>')

rect(0, 0, W, H, BG)
rect(0, 0, W, H, 'url(#dots)')

# Header
text(64, 112, 'AI agents ship a change in 45 minutes', 58, INK, 600, extra='letter-spacing="-2"')
text(64, 158, 'I make the decisions, from Telegram. The app is Mail Radar, the agents are Claude Code on GitHub Actions.', 21, MUT)
o.append(f'<image href="owl-light.png" x="1736" y="44" width="120" height="124" preserveAspectRatio="xMaxYMid" style="image-rendering:pixelated"/>')

# Headline numbers
for i, (num, l1, l2) in enumerate([('45 min', 'median from my “Do”', 'to a merged change'), ('24 of 26', 'accepted ideas', 'already shipped'),
                                   ('16 of 24', 'shipped with', 'no rework'), ('$4.80', 'per merged change,', 'at API prices')]):
    x = 64 + i * 454
    rect(x, 196, 430, 96, '#fff', LINE)
    text(x + 22, 258, num, 38, BLUE, 600, extra='letter-spacing="-1.5"')
    text(x + 214, 238, l1, 15.5, MUT)
    text(x + 214, 262, l2, 15.5, MUT)

# Lanes, drawn from y = 204 and moved down as one group
o.append('<g transform="translate(0,118)">')
L, R = 64, 1856
lanes = [(204, 246, 'Agents', ['Claude Code.', 'Can’t push: read-only', 'token, network', 'allow-list'], '#ffffff', BLUE),
         (450, 146, 'Scripts', ['No model. The only', 'ones that push'], '#eaeff7', INK),
         (596, 160, 'Me', ['Buttons in a', 'Telegram bot'], AMBP, AMB)]
for y, h, name, lines, fill, col in lanes:
    rect(L, y, R - L, h, fill, LINE)
    text(L + 22, y + 42, name, 25, col, 600)
    for i, s in enumerate(lines):
        text(L + 22, y + 72 + i * 23, s, 15.5, MUT)

# Nodes: x, lane, title, model, lines, metric
NW = 222
def agent(x, title, model, lines, metric):
    y, h = 226, 202
    rect(x, y, NW, h, '#fff', BLUE, 2)
    rect(x, y, NW, 32, BLUE)
    text(x + 14, y + 22, title, 17, '#fff', 600)
    text(x + NW - 14, y + 22, model, 15, '#dce7ff', 400, 'end')
    for i, s in enumerate(lines):
        text(x + 14, y + 61 + i * 24, s, 16)
    o.append(f'<line x1="{x+14}" x2="{x+NW-14}" y1="{y+162}" y2="{y+162}" stroke="{LINE}" stroke-width="1.5"/>')
    text(x + 14, y + 186, metric, 15.5, BLUE, 600)
def box(x, y, w, h, title, lines, col):
    rect(x, y, w, h, '#fff', col, 2)
    text(x + 14, y + 29, title, 18, col, 600)
    for i, s in enumerate(lines):
        text(x + 14, y + 54 + i * 22, s, 15.5)

PM, QR, DEV, QB, WR = 300, 558, 848, 1238, 1612
agent(PM, 'PM', 'Sonnet', ['Reads the code and', 'walks the UI. Keeps', 'three ideas waiting,', 'or refines my own'], '2 min · $0.40')
agent(QR, 'QA review', 'Haiku', ['Is it feasible?', 'Sizes it S, M or L', 'and names the risks'], '$0.01 a batch')
agent(DEV, 'Developer', 'Opus', ['Writes code, tests', 'and translations.', 'Large tasks get', 'a plan first'], '5 min · $1.17')
agent(QB, 'QA browser', 'Sonnet', ['After the tests,', 'clicks through it on', 'demo mail. Skipped', 'if no UI change'], '6 min · $0.73')
agent(WR, 'Writer', 'Sonnet', ['Updates the docs,', 'reshoots screenshots', 'only where the look', 'changed'], '2 min · $0.44')
SY, MY = 474, 622
box(1010, SY, 250, 98, 'Publish', ['Scans for secrets,', 'opens the pull request'], INK)
box(1496, SY, 250, 98, 'Merge', ['Updates with master,', 'tests again, one commit'], INK)
box(600, MY, 270, 112, 'Do, later or reject?', ['33 ideas: 26 accepted,', '6 rejected, 1 waiting.', 'Large: I approve a plan'], AMB)
box(300, MY, 262, 112, 'I have an idea', ['11 of the 33 ideas. The', 'PM asks me questions', 'and writes it up'], AMB)
box(720, SY, 272, 98, 'Task queue', ['One at a time, each from', 'a fresh master'], INK)
box(1330, MY, 290, 112, 'Merge, rework or reject?', ['24 shipped, 2 in progress.', 'I can try it on my Mac', 'or say what is wrong'], AMB)

# Flow
path(f'M{PM+NW},327 H{QR-5}')
path(f'M411,{MY} V{428+5}')
path(f'M{QR+130},428 V{MY-5}')
path(f'M800,{MY} V{SY+98+5}')
path(f'M920,{SY} V{428+5}')
path(f'M1036,428 V{SY-5}')
path(f'M1260,512 H1304 V{428+5}')
path(f'M1420,428 V{MY-5}')
path(f'M1558,{MY} V{SY+98+5}')
path(f'M1690,{SY} V{428+5}')
path(f'M{QB},290 H{DEV+NW+5}', MUT, '8 6', 'b')
text((QB + DEV + NW) / 2, 254, 'QA found a', 15, MUT, 600, 'middle')
text((QB + DEV + NW) / 2, 274, 'problem: rework', 15, MUT, 600, 'middle')

# Another person's pull request: a slim side path
OY = 756
rect(L, OY, R - L, 84, '#fafbfd', LINE)
text(L + 22, OY + 48, 'Others’ PRs', 17, MUT, 600)
steps = [(300, 'I press Review', 'or skip it'), (556, 'QA reads it as text', 'tests run without secrets'),
         (872, 'I press Take', 'or reject it'), (1112, 'Copied onto master', 'the author is kept'),
         (1396, 'Developer finishes it', 'then browser QA and my merge, as above')]
for i, (x, title, line) in enumerate(steps):
    text(x, OY + 36, title, 15.5, INK, 600)
    text(x, OY + 59, line, 14.5, MUT)
    if i:
        text(x - 32, OY + 48, '→', 18, MUT, 400, 'middle')

o.append('</g>')

# Telegram: the bot's own messages, translated from Russian
TY = 1014
text(64, TY, 'How I run it from Telegram', 27, INK, 600)
text(R, TY, 'Example: one real change, in the bot’s own format, translated from Russian', 16, MUT, 400, 'end')
CW, BUB, BUBH = 400, '#fff', 240
rect(64, TY + 28, 1296, 370, '#dbe6f5', LINE)
def chat(x, head, title, sub, lines, rows):
    text(x, TY + 64, head, 17, INK, 600)
    y = TY + 82
    rect(x, y, CW, BUBH - 48 * (len(rows) - 1), BUB, LINE)
    for i, t in enumerate(title):
        text(x + 16, y + 30 + i * 22, t, 16.5, INK, 600)
    y2 = y + 30 + len(title) * 22
    text(x + 16, y2, sub, 14.5, MUT, extra='font-style="italic"')
    for i, t in enumerate(lines):
        text(x + 16, y2 + 32 + i * 24, t, 15.5)
    by = y + BUBH - 48 * (len(rows) - 1) + 6
    for row in rows:
        bw = (CW - 6 * (len(row) - 1)) / len(row)
        for i, b in enumerate(row):
            main = b in ('Do', 'Merge')
            rect(x + i * (bw + 6), by, bw, 42, BLUE if main else '#f7faff', BLUE)
            text(x + i * (bw + 6) + bw / 2, by + 27, b, 15.5, '#fff' if main else BLUE, 600, 'middle')
        by += 48
chat(88, '1. An idea arrives', ['Mark letters that have', 'attachments with a paperclip'], '#60 · S',
     ['A paperclip on the card shows', 'which letters carry files, right', 'in the list.'], [['Do', 'Later', 'Reject']])
chat(512, '2. I watch it live, or stop it', ['⏳ Building: Mark letters that', 'have attachments…'], '#60',
     ['✅ Developer writes and checks', '✅ Pull request', '⏳ QA in the browser, 3 min', '○  Result'], [['⏹ Stop']])
chat(936, '3. I decide, with screenshots', ['✅ Checks passed: Mark letters', 'that have attachments…'], 'proposal #60 · PR #63',
     ['A summary of the change, then', '• Tests ✅ · browser ✅'], [['Merge', 'Reject'], ['✍️ What’s wrong', '🖥 Open on my Mac']])
CX = 1384
rect(CX, TY + 28, R - CX, 370, '#fff', LINE)
text(CX + 24, TY + 64, 'What I can send', 17, INK, 600)
for i, (cmd, what) in enumerate([('any text', 'a task for the PM, if I confirm'), ('a reply', 'refines an idea, or says'), ('', 'what to fix in a change'),
        ('/status', 'what runs, what waits'), ('/list', 'every open decision'), ('/pm', 'three new ideas'), ('/pmux', 'ideas from a UI walk'),
        ('/pr', 'pull requests from others'), ('/usage', 'spending per agent')]):
    y = TY + 98 + i * 27
    text(CX + 24, y, cmd, 16, BLUE, 600)
    text(CX + 130, y, what, 15.5)
o.append(f'<line x1="{CX+24}" x2="{R-24}" y1="{TY+338}" y2="{TY+338}" stroke="{LINE}" stroke-width="1.5"/>')
text(CX + 24, TY + 362, 'Answers in seconds, with no server.', 15.5, INK, 600)
text(CX + 24, TY + 384, 'Silent unless it needs me.', 15.5, INK, 600)

# Evidence
EY = 1478
text(64, EY, 'What it delivered, 23–28 December 2026', 27, INK, 600)
for i, (what, pr) in enumerate([('Copy a sign-in code in one press', 62), ('Hide an event from the calendar', 29),
                              ('Filter for unsent replies', 49), ('Warning when events overlap', 12)]):
    x = 64 + i * 454
    rect(x, EY + 28, 430, 64, '#fff', LINE)
    text(x + 20, EY + 66, what, 16.5, INK, 600)
    text(x + 410, EY + 66, f'#{pr}', 15, MUT, 400, 'end')
PY, PH = EY + 120, 410
P = [(64, 736), (824, 440), (1288, 568)]
for x, w in P:
    rect(x, PY, w, PH, '#fff', LINE)

# 1. Lead time on a log scale
x, w = P[0]
text(x + 26, PY + 44, 'Time from “Do” to merge', 20, INK, 600)
text(x + 26, PY + 72, 'Each square is one of 24 shipped ideas, my own delays included', 15.5, MUT)
x0, x1, base = x + 44, x + w - 44, PY + 320
pos = lambda m: x0 + (math.log(m) - math.log(8)) / (math.log(1800) - math.log(8)) * (x1 - x0)
for m, lab in [(10, '10 min'), (30, '30 min'), (60, '1 h'), (180, '3 h'), (720, '12 h'), (1440, '24 h')]:
    o.append(f'<line x1="{pos(m)}" x2="{pos(m)}" y1="{PY+128}" y2="{base+8}" stroke="{LINE}" stroke-width="1.5"/>')
    text(pos(m), base + 32, lab, 15, MUT, 400, 'middle')
o.append(f'<line x1="{x0-16}" x2="{x1+16}" y1="{base+8}" y2="{base+8}" stroke="{INK}" stroke-width="1.5"/>')
med = pos(45)
o.append(f'<line x1="{med}" x2="{med}" y1="{PY+118}" y2="{base+8}" stroke="{INK}" stroke-width="2.5" stroke-dasharray="6 5"/>')
placed = []
for m in sorted(LEAD):
    px, lvl = pos(m), 0
    while any(abs(px - q) < 23 and lvl == l for q, l in placed):
        lvl += 1
    placed.append((px, lvl))
    rect(px - 10, base - 18 - lvl * 24, 20, 20, BLUE)
text(med + 12, PY + 132, 'median 45 min', 16.5, INK, 600)
text(x + 26, PY + 386, f'{sum(m <= 60 for m in LEAD)} of 24 were merged within an hour', 17, INK, 600)

# 2. Rework
x, w = P[1]
text(x + 26, PY + 44, 'Two of three needed no rework', 20, INK, 600)
text(x + 26, PY + 72, 'Shipped ideas by rework', 15.5, MUT)
for i in range(24):
    cx, cy = x + 26 + (i % 8) * 49, PY + 104 + (i // 8) * 49
    clean = i < 24 - REWORKED
    rect(cx, cy, 41, 41, GRN if clean else GRNP, GRN, 2)
rect(x + 26, PY + 272, 16, 16, GRN)
text(x + 52, PY + 286, '16 merged with no rework', 16.5)
rect(x + 27, PY + 303, 14, 14, GRNP, GRN, 2)
text(x + 52, PY + 316, '8 reworked before merge', 16.5)
text(x + 26, PY + 360, 'Browser QA found problems', 17, INK, 600)
text(x + 26, PY + 386, 'in 6 of them before I merged', 17, INK, 600)

# 3. Cost
x, w = P[2]
text(x + 26, PY + 44, 'Model budget since 25 December', 20, INK, 600)
text(x + 26, PY + 72, '$76 at API prices, by role', 15.5, MUT)
for i, (n, c, what) in enumerate(COST):
    y = PY + 104 + i * 60
    text(x + 26, y + 18, n, 17, INK, 600)
    text(x + 26, y + 39, what, 14, MUT)
    bw = c / 33.3 * 210
    rect(x + 262, y + 4, bw, 30, BLUE)
    text(x + 262 + bw + 10, y + 25, f'${c:.0f}', 17, INK, 600)
text(x + 26, PY + 360, 'About $4.80 per merged change, all roles', 17, INK, 600)
text(x + 26, PY + 386, '92% of input tokens came from the cache', 17, INK, 600)

text(64, 2060, 'github.com/alek-sun/mail-radar', 16, MUT)
text(R, 2060, 'Times and costs on the agents are medians per run. It runs on a Claude subscription; prices are API equivalents.', 16, MUT, 400, 'end')

faces = ''.join(f'@font-face{{font-family:JBM;font-weight:{w};src:url({F}jetbrains-mono-latin-{w}-normal.woff2)}}' for w in (400, 600))
open('factory-map.html', 'w').write(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Mail Radar agent factory</title><style>{faces}
html,body{{margin:0;background:{BG}}}svg{{display:block;font-family:JBM,monospace}}</style></head><body>
<svg class="page" xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><defs>
<pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#dde4ef"/></pattern>
<marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{INK}"/></marker>
<marker id="b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{MUT}"/></marker>
</defs>
{chr(10).join(o)}
</svg></body></html>''')
