# Lettere accentate per i font scritti a mano che non le hanno: costruite con i tratti dello stesso font
import sys, math, copy
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent, GlyphCoordinates
from fontTools import subset
src, out, fam = sys.argv[1], sys.argv[2], sys.argv[3]
f = TTFont(src); cm = dict(f.getBestCmap()); glyf = f['glyf']; hmtx = f['hmtx']
G = lambda ch: cm[ord(ch)]
def pts(gn):
    g = glyf[gn]; c, _, _ = g.getCoordinates(glyf); return [(x, y) for x, y in c]
def bbox(p): xs=[a for a,_ in p]; ys=[b for _,b in p]; return min(xs),min(ys),max(xs),max(ys)
def tr(p, m): return [(m[0][0]*x+m[1][0]*y, m[0][1]*x+m[1][1]*y) for x,y in p]
new = {}
def comp(name, base, parts, adv=None):
    g = Glyph(); g.numberOfContours = -1; g.components = []
    for gn, m, dx, dy in [(base, ((1,0),(0,1)), 0, 0)] + parts if base else parts:
        c = GlyphComponent(); c.glyphName = gn; c.x, c.y = int(round(dx)), int(round(dy)); c.flags = 0x4
        if m != ((1,0),(0,1)): c.transform = [list(m[0]), list(m[1])]
        g.components.append(c)
    glyf[name] = g; hmtx[name] = (adv if adv is not None else hmtx[base][0], 0); new[name] = 1
    return name
def place(base, mark, m, above=True, gap=40, dxf=0):
    bp = bbox(pts(base)); mp = bbox(tr(pts(mark), m))
    cx = (bp[0]+bp[2])/2 + dxf*(bp[2]-bp[0]); mx = (mp[0]+mp[2])/2
    dy = (bp[3] + gap - mp[1]) if above else (bp[1] - gap - mp[3])
    return (mark, m, cx - mx, dy)
def rot(deg, s=1, sx=None):
    a = math.radians(deg); sx = sx or s
    return ((round(math.cos(a)*sx,4), round(math.sin(a)*sx,4)), (round(-math.sin(a)*s,4), round(math.cos(a)*s,4)))
# i senza puntino: tolgo il contorno più alto di "i"
def dotless(ch):
    g = copy.deepcopy(glyf[G(ch)]); g.expand(glyf)
    if g.numberOfContours < 2: return G(ch)
    ends = g.endPtsOfContours; start = 0; cont = []
    for e in ends: cont.append((start, e)); start = e+1
    ymin = [min(g.coordinates[i][1] for i in range(a, b+1)) for a, b in cont]
    keep = [k for k in range(len(cont)) if ymin[k] != max(ymin)]
    coords, flags, ends2 = [], [], []
    for k in keep:
        a, b = cont[k]; coords += [g.coordinates[i] for i in range(a, b+1)]; flags += [g.flags[i] for i in range(a, b+1)]; ends2.append(len(coords)-1)
    g.coordinates = GlyphCoordinates(coords); g.flags = bytearray(flags); g.endPtsOfContours = ends2; g.numberOfContours = len(ends2); g.program = copy.deepcopy(g.program) if hasattr(g,'program') else None
    if g.program is None: del g.program
    g.recalcBounds(glyf); n = 'dotlessi.alt'; glyf[n] = g; hmtx[n] = hmtx[G(ch)]; return n
Q = G("'"); D = G('.')
grave, acute = rot(38, .62), rot(-38, .62)
if ord('`') in cm:   # il font ha già l'accento grave: uso quello (specchiato per l'acuto)
    Q = G('`'); grave = ((1.0,0),(0,1.0)); acute = ((-1.0,0),(0,1.0))
mk = {}
for ch, b in [('à','a'),('è','e'),('ì','i'),('ò','o'),('ù','u'),('À','A'),('È','E'),('Ì','I'),('Ò','O'),('Ù','U')]:
    base = dotless('i') if b == 'i' else G(b); mk[ch] = comp('acc_'+hex(ord(ch)), base, [place(base, Q, grave)])
for ch, b in [('á','a'),('é','e'),('í','i'),('ó','o'),('ú','u'),('É','E'),('Á','A'),('Í','I'),('Ó','O'),('Ú','U')]:
    base = dotless('i') if b == 'i' else G(b); mk[ch] = comp('acc_'+hex(ord(ch)), base, [place(base, Q, acute)])
# dieresi: due puntini
for ch, b in [('ä','a'),('ö','o'),('ü','u'),('Ä','A'),('Ö','O'),('Ü','U'),('ë','e')]:
    base = G(b); s = ((.9,0),(0,.9)); bp = bbox(pts(base)); w = bp[2]-bp[0]
    p1 = place(base, D, s, gap=50, dxf=-.2); p2 = place(base, D, s, gap=50, dxf=.2)
    mk[ch] = comp('acc_'+hex(ord(ch)), base, [p1, p2])
# tilde, cediglia
mk['ñ'] = comp('acc_f1', G('n'), [place(G('n'), G('~'), ((.8,0),(0,.8)), gap=40)])
for ch, b in [('ç','c'),('Ç','C')]:
    mk[ch] = comp('acc_'+hex(ord(ch)), G(b), [place(G(b), G(','), ((.9,0),(0,.9)), above=False, gap=-20)])
# puntini di sospensione, lineette, virgolette basse, grado
dw = hmtx[D][0]; mk['…'] = comp('acc_2026', None, [(D, ((1,0),(0,1)), 0, 0), (D, ((1,0),(0,1)), dw*.8, 0), (D, ((1,0),(0,1)), dw*1.6, 0)], adv=int(dw*2.6))
hy = G('-'); hw = hmtx[hy][0]; hb = bbox(pts(hy))
mk['–'] = comp('acc_2013', None, [(hy, ((1.5,0),(0,1)), -hb[0]*1.5 + hw*.1, 0)], adv=int(hw*1.6))
mk['—'] = comp('acc_2014', None, [(hy, ((1.3,0),(0,1)), -hb[0]*1.3 + hw*.1, 0), (hy, ((1.3,0),(0,1)), -hb[0]*1.3 + hw*.1 + (hb[2]-hb[0])*1.1, 0)], adv=int(-hb[0]*1.3 + hw*.2 + (hb[2]-hb[0])*2.4))
lt, gt = G('<'), G('>'); lw = hmtx[lt][0]
mk['«'] = comp('acc_ab', None, [(lt, ((.6,0),(0,.6)), 0, 120), (lt, ((.6,0),(0,.6)), lw*.35, 120)], adv=int(lw*.95))
mk['»'] = comp('acc_bb', None, [(gt, ((.6,0),(0,.6)), 0, 120), (gt, ((.6,0),(0,.6)), lw*.35, 120)], adv=int(lw*.95))
if ord('°') not in cm:
    o = G('o'); ob = bbox(pts(o)); capb = bbox(pts(G('E')))
    mk['°'] = comp('acc_b0', None, [(o, ((.45,0),(0,.45)), -ob[0]*.45 + 20, capb[3] - ob[3]*.45)], adv=int(hmtx[o][0]*.55))
# euro: la C del font con due trattini del font che la attraversano
C = G('C'); cb = bbox(pts(C)); hb2 = bbox(pts(hy)); cw = cb[2]-cb[0]; ch = cb[3]-cb[1]
sx = cw*.78/(hb2[2]-hb2[0]); mbar = ((round(min(sx,1.9),3),0),(0,.8)); hmid = (hb2[1]+hb2[3])/2*.8
bx = cb[0] - cw*.22 - hb2[0]*min(sx,1.9)
mk['€'] = comp('acc_20ac', C, [(hy, mbar, bx, cb[1]+ch*.58-hmid), (hy, mbar, bx, cb[1]+ch*.38-hmid)])
# solo quelli che il font non ha già
order = f.getGlyphOrder() + [n for n in new if n not in f.getGlyphOrder()]
f.setGlyphOrder(order)
for t in f['cmap'].tables:
    if t.isUnicode():
        for ch, gn in mk.items():
            if ord(ch) not in cm: t.cmap[ord(ch)] = gn
f['maxp'].numGlyphs = len(order)
added = [ch for ch in mk if ord(ch) not in cm]
for n in new: glyf[n].recalcBounds(glyf)
for rec in f['name'].names:
    if rec.nameID in (1, 4, 16): rec.string = fam
    if rec.nameID == 6: rec.string = fam.replace(' ', '')
f.save('tmp-'+out.split('/')[-1]+'.ttf')
o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']; o.notdef_outline = True; o.glyph_names = False
ff = TTFont('tmp-'+out.split('/')[-1]+'.ttf'); s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in added]); s.subset(ff)
ff.flavor = 'woff2'; ff.save(out)
print(out, 'aggiunte:', ''.join(added))
