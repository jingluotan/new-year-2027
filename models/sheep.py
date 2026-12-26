"""Little sheep of design/look-v1/sheep-a.png: cream wool curls, small curved horns, white face, two arms, two legs.
Run: blender -b --factory-startup -P models/sheep.py
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *

rng = np.random.default_rng(2027)

# ---------------------------------------------------------------- palette (sRGB, from the approved image)
WOOL = srgb("f4cfa0")
CREAM = srgb("ffe4c2")
CURL = srgb("fff0da")
HORN = srgb("d99a64") * .75
HORN_LT = srgb("f2c793")
HOOF = srgb("bd8158") * .65
HOOF_LT = srgb("d99e72") * .65
FACE = srgb("fff8ef") * .62                             # pearl white, cooler than the wool
RIM = srgb("d3c0cd") * .42                              # its soft shade towards the wool
EYE = srgb("8f7fd0") * .30                              # a glow deep in the dark eye
EAR_IN = srgb("e0936c") * .7
BLUSH = srgb("ff9c8c") * .62
NOSE = srgb("d9705f") * .55
INK = srgb("8a4a40") * .45

# ---------------------------------------------------------------- skeleton (x = the sheep's left)
B = {
    "root": (None, (0, 0, 0)),
    "hips": ("root", (0, .30, 0)),
    "chest": ("hips", (0, .48, 0)),
    "head": ("chest", (0, .72, 0)),
}
for s, x in (("l", 1), ("r", -1)):
    B[f"ear_{s}"] = ("head", (.32 * x, 1.045, .02))
    B[f"arm1_{s}"] = ("chest", (.225 * x, .625, .03))
    B[f"arm2_{s}"] = (f"arm1_{s}", (.355 * x, .640, .04))
    B[f"hand_{s}"] = (f"arm2_{s}", (.485 * x, .655, .05))
    B[f"leg1_{s}"] = ("hips", (.142 * x, .23, 0))
    B[f"foot_{s}"] = (f"leg1_{s}", (.142 * x, .085, .01))
B["tail"] = ("hips", (0, .36, -.27))
B["tuft"] = ("head", (0, 1.30, .03))
rig = Rig(B)
names = rig.names

# ---------------------------------------------------------------- smooth base shapes; curls are added on top of them
F = Field()                                               # wool
F.add("hips", ell((0, .345, 0), (.300, .200, .262)))
F.add("chest", ell((0, .555, 0), (.255, .200, .215)), .10)
H = Field()                                               # head wool, a separate ball so that the head can turn
H.add("head", ell((0, 1.022, -.010), (.332, .335, .300)))
H.add("tuft", ell((0, 1.240, .01), (.250, .135, .235)), .08)
A = {}
for s, x in (("l", 1), ("r", -1)):
    P1, P2, P3 = (np.array(B[f"{k}_{s}"][1]) for k in ("arm1", "arm2", "hand"))
    A[s] = Field()
    A[s].add("chest", ell((.12 * x, .60, .02), (.10, .09, .09)))
    A[s].add(f"arm1_{s}", cone(P1, P2, .088, .086), .04)
    A[s].add(f"arm2_{s}", cone(P2, P3 - [.028 * x, 0, 0], .086, .080), .04)
    A[f"leg{s}"] = Field()
    A[f"leg{s}"].add("hips", ell((.12 * x, .30, 0), (.10, .06, .10)))
    A[f"leg{s}"].add(f"leg1_{s}", cone((.142 * x, .23, 0), (.142 * x, .125, .005), .098, .088), .04)

FACE_C, FACE_R = np.array([0, .950, .285]), (.240, .182)   # the opening in the wool, seen from the front


def face_d(p):
    """< 1 inside the face opening (front only)."""
    d = ((p[:, 0] / FACE_R[0]) ** 2 + ((p[:, 1] - FACE_C[1]) / FACE_R[1]) ** 2) ** .5
    return np.where(p[:, 2] > .05, d, 9)


mesh = Mesh(names)


def field_w(field, p, tau=.022):
    return field.weights(p, names, tau)


# ---------------------------------------------------------------- wool: soft lumps with a spiral on each
def scatter(field, lo, hi, gap, keep=None, tries=9000, fixed=()):
    """Even points on the surface of a field (dart throwing)."""
    p = rng.uniform(lo, hi, (tries, 3))
    d = field(p)
    p = field.project(p[np.abs(d) < .06])
    if keep is not None:
        p = p[keep(p)]
    out = [field.project(np.array(q[:3], float)[None])[0] for q in fixed]        # (x, y, z, radius)
    gaps = [gap * .5 + q[3] * .72 for q in fixed]
    for q in p:
        if all(np.linalg.norm(q - o) > g for o, g in zip(out, gaps)):
            out.append(q)
            gaps.append(gap)
    return np.array(out)


def puffs(field, seeds, r):
    """Union of the base with one round cloud per seed; creases stay visible. Returns the field and the centres."""
    r = np.broadcast_to(r, (len(seeds),))
    C = seeds - field.grad(seeds) * r[:, None] * .42

    def f(p):
        b = np.empty(len(p))
        for s in range(0, len(p), 20000):
            q = p[s:s + 20000]
            b[s:s + 20000] = (np.sqrt(((q[:, None] - C[None]) ** 2).sum(-1)) - r).min(1)
        return smin(field(p), b, .010)
    g = Field()
    g.items = [("x", f, .01)]
    return g, C


def wool(field, lo, hi, gap, r, vox, wfun, keep=None, cut=None, turns=1.5, fixed=(), rows=3):
    seeds = scatter(field, lo, hi, gap, keep, fixed=fixed)
    radii = np.array([q[3] for q in fixed] + [r] * (len(seeds) - len(fixed)))
    L, C = puffs(field, seeds, radii)
    v, f = L.mesh(np.array(lo) - .09, np.array(hi) + .09, vox)
    if cut is not None:
        f = f[~cut(v[f].mean(1))]
        used = np.unique(f)
        m = np.full(len(v), -1)
        m[used] = np.arange(len(used))
        v, f = v[used], m[f]
    # creases: dimmer cream, never empty; crowns: light cream
    top = smooth(r * .05, r * .50, field(v))
    mesh.add(v, f, mix(WOOL * .80, CREAM, top), .46 + .10 * top, wfun(v))
    # one bold spiral ridge per puff: narrow ribbons side by side, so that
    # sampled points line up in rows
    for i, (q, R) in enumerate(zip(seeds, radii)):
        n = field.grad(q[None])[0]
        u = np.cross([0, 1, 0], n)
        u = np.array([1.0, 0, 0]) if np.linalg.norm(u) < .15 else u / np.linalg.norm(u)
        w = np.cross(n, u)
        a0, sg = rng.uniform(0, 2 * np.pi), (1 if q[0] >= 0 else -1)
        t = np.linspace(0, 1, 400)
        rad = R * (.07 + .80 * t)
        an = a0 + sg * t ** .85 * turns * 2 * np.pi
        flat = np.stack([rad * np.cos(an), rad * np.sin(an)], 1)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(flat, axis=0), axis=1))])
        for k in range(rows):
            m = np.linspace(0, 1, 28) * s[-1]
            tt = np.interp(m, s, t)
            gap_ = ROW * (.35 + .85 * np.sin(np.pi * np.clip(tt * .9 + .08, 0, 1)))        # the ridge swells and thins
            aa = a0 + sg * tt ** .85 * turns * 2 * np.pi
            edge = []
            for side in (-.5, .5):
                d = R * (.07 + .80 * tt) + (k - (rows - 1) / 2) * gap_ + side * LINE
                edge.append(C[i] + n * np.sqrt(np.maximum((R + .003) ** 2 - d ** 2, 0))[:, None]
                            + (d * np.cos(aa))[:, None] * u + (d * np.sin(aa))[:, None] * w)
            V = np.stack(edge, 1).reshape(-1, 3)
            mid = (edge[0] + edge[1]) / 2
            oth = np.linalg.norm(mid[:, None] - C[None], axis=2) - radii[None]
            oth[:, i] = 9
            ok = (oth.min(1) > .001) & (field(mid) > -.002)
            if cut is not None:
                ok &= ~cut(mid)
            F_ = []
            for j in range(27):
                if ok[j] and ok[j + 1]:
                    p = 2 * j
                    F_ += [[p, p + 1, p + 3], [p, p + 3, p + 2]]
            if not F_:
                continue
            F_ = np.array(F_)
            nn = np.cross(V[F_[:, 1]] - V[F_[:, 0]], V[F_[:, 2]] - V[F_[:, 0]]).sum(0)
            F_ = F_ if nn @ n > 0 else F_[:, ::-1]
            used = np.unique(F_)
            m = np.full(len(V), -1)
            m[used] = np.arange(len(used))
            mesh.add(V[used], m[F_], CURL, 1, wfun(V[used]))
    return L


ROW, LINE = .0062, .0042                                # distance between the rows of a ridge, width of one row
wool(F, (-.33, .13, -.30), (.33, .78, .30), .100, .084, .0190, lambda p: field_w(F, p, .05),
     keep=lambda p: (p[:, 1] < .68))
in_face = lambda p: face_d(p) < .97
HL = wool(H, (-.36, .70, -.34), (.36, 1.39, .33), .130, .100, .0190, lambda p: field_w(H, p, .04),
          keep=lambda p: (face_d(p) > 1.14) & ~((p[:, 1] < .80) & (np.hypot(p[:, 0], p[:, 2]) < .17)), cut=in_face,
          fixed=[(0, 1.185, .28, .122), (.195, 1.150, .22, .104), (-.195, 1.150, .22, .104), (0, 1.34, .10, .112), (.17, 1.31, .08, .100), (-.17, 1.31, .08, .100)]
          + [(np.sin(a) * .268, .950 - np.cos(a) * .222, .15, .060) for a in np.radians([0, 27, -27, 54, -54])]
          + [(np.sin(a) * .300, .950 - np.cos(a) * .222, .12, .070) for a in np.radians([84, -84, 113, -113])])
for s, x in (("l", 1), ("r", -1)):
    fa = A[s]
    lo, hi = (min(.15 * x, .56 * x), .53, -.08), (max(.15 * x, .56 * x), .76, .16)
    wool(fa, lo, hi, .082, .060, .0175, lambda p, fa=fa: field_w(fa, p, .025), keep=lambda p, x=x: p[:, 0] * x > .24)
    fl = A[f"leg{s}"]
    lo, hi = (.142 * x - .12, .05, -.12), (.142 * x + .12, .36, .12)
    wool(fl, lo, hi, .082, .060, .0175, lambda p, fl=fl: field_w(fl, p, .025), keep=lambda p: (p[:, 1] < .20) & (p[:, 1] > .10))
tl = Field()
tl.add("tail", ell((0, .375, -.300), (.075, .070, .065)))
wool(tl, (-.10, .28, -.40), (.10, .47, -.20), .062, .050, .0175, lambda p: field_w(tl, p), keep=lambda p: p[:, 2] < -.28)

# ---------------------------------------------------------------- face: a white dome of fine, even dots set into the wool
# The dots only add light. What is dark on it (eyes, nose, mouth, the soft line around it) is a place without white dots.
D = Field()
D.add("head", ell((0, .945, .02), (.268, .215, .268)))


def on_face(x, y, lift=.002):
    """Point of the face dome straight ahead of (x, y)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    q = np.clip(1 - (x / .268) ** 2 - ((y - .945) / .215) ** 2, 1e-4, 1)
    P = np.stack([x, y, .02 + .268 * np.sqrt(q)], -1)
    return D.project(P.reshape(-1, 3), lift=lift).reshape(P.shape)


EX, EY = .134, .978                                     # the eyes: middle and half axes
EA, EB = .046, .057
MOUTH = [(0, y) for y in np.linspace(.912, .880, 6)]
for x in (1, -1):
    t = np.linspace(0, 1, 24)
    MOUTH += list(zip(x * .078 * t, .880 - .022 * np.sin(np.pi * t ** .85) + .010 * t ** 2))
MOUTH = np.array(MOUTH)
b = np.linspace(-1, 1, 12)
BROWS = [np.stack([x * .146 + .023 * b, 1.066 - .010 * b ** 2 - x * .004 * b], 1) for x in (1, -1)]
SIDE = 128                                              # a square net, bent into the oval


def winding(n):
    """Cells of an n x n net along a Hilbert curve: neighbours stay together, so the dots of the page lie evenly."""
    k = np.arange(n * n)
    x, y, t, m = np.zeros_like(k), np.zeros_like(k), k.copy(), 1
    while m < n:
        rx = 1 & (t // 2)
        ry = 1 & (t ^ rx)
        flip = (ry == 0) & (rx == 1)
        x, y = np.where(flip, m - 1 - x, x), np.where(flip, m - 1 - y, y)
        x, y = np.where(ry == 0, y, x), np.where(ry == 0, x, y)
        x, y, t, m = x + m * rx, y + m * ry, t // 4, m * 2
    return x, y


gx, gy = (g.ravel() for g in np.meshgrid(np.linspace(-1, 1, SIDE + 1), np.linspace(-1, 1, SIDE + 1), indexing="ij"))
X, Y = gx * np.sqrt(1 - gy ** 2 / 2), gy * np.sqrt(1 - gx ** 2 / 2)
far = np.hypot(X, Y)
X, Y = X * FACE_R[0] * .99, FACE_C[1] + Y * FACE_R[1] * .99
fv = on_face(X, Y, 0)
i, j = winding(SIDE)
p = i * (SIDE + 1) + j
q = p + SIDE + 1
net = np.stack([np.stack([p, q, q + 1], 1), np.stack([p, q + 1, p + 1], 1)], 1).reshape(-1, 3)      # counter-clockwise from the front
ff = np.stack([net, net + len(fv)], 1).reshape(-1, 3)     # twice as many dots as on the wool, each half as bright: smooth like porcelain
fv, X, Y, far = np.tile(fv, (2, 1)), np.tile(X, 2), np.tile(Y, 2), np.tile(far, 2)
eye = np.minimum(*[np.hypot((X - x * EX) / EA, (Y - EY) / EB) for x in (1, -1)])
snout = np.hypot(X / .026, (Y - .927) / .0185)
smile = np.sqrt(((np.stack([X, Y], 1)[:, None] - np.concatenate([MOUTH, *BROWS])[None]) ** 2).sum(-1)).min(1)
cheek = np.exp(-np.minimum(*[((X - x * .176) / .034) ** 2 + ((Y - .900) / .027) ** 2 for x in (1, -1)]))
tone = mix(FACE, RIM, np.maximum(smooth(.66, 1, far), .35 * smooth(.96, .80, Y)))
tone = mix(tone, BLUSH, .85 * cheek)
dots = .95 * smooth(.97, 1.07, eye) * smooth(.9, 1.1, snout) * smooth(.0045, .0085, smile) * (1 - .75 * smooth(.94, 1, far))
mesh.add(fv, ff, tone, dots, "head")


def disc(cx, cy, rx, ry, color, alpha, lift=.003, rings=6, times=1, soft=None):
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    R = np.linspace(0, 1, rings + 1)[1:]
    X = np.concatenate([[cx], (cx + rx * np.outer(R, np.cos(a))).ravel()])
    Y = np.concatenate([[cy], (cy + ry * np.outer(R, np.sin(a))).ravel()])
    V = on_face(X, Y, lift)
    f_ = [[0, 1 + j, 1 + (j + 1) % 28] for j in range(28)]
    for k in range(rings - 1):
        for j in range(28):
            p, q = 1 + k * 28 + j, 1 + k * 28 + (j + 1) % 28
            f_ += [[p, p + 28, q + 28], [p, q + 28, q]]
    al = np.full(len(V), float(alpha))
    if soft:
        al *= np.exp(-(np.concatenate([[0], np.repeat(R, 28)]) / soft) ** 2)
    mesh.add(V, np.array(f_), color, al, "head", times)


def line(pts, r, color, times=2, closed=False):
    P = np.array(pts, float)
    P = on_face(P[:, 0], P[:, 1], .003)
    tv, tf = tube(P, r, 5, closed)
    mesh.add(tv, tf, color, 1, "head", times)


for x in (1, -1):
    disc(x * EX + .30 * EA, EY + .34 * EB, .0110, .0125, np.ones(3) * .45, 1, lift=.006, rings=3, times=14, soft=1.1)     # the highlight, on the same side in both eyes
    disc(x * EX - .32 * EA, EY - .40 * EB, .0052, .0058, np.ones(3) * .4, 1, lift=.006, rings=3, times=8, soft=1)
    a = np.linspace(np.radians(205), np.radians(335), 24)
    line(np.stack([x * EX + .72 * EA * np.cos(a), EY + .74 * EB * np.sin(a)], 1), .0060 * np.sin(np.linspace(0, np.pi, 24)) + .0004, EYE, 1)
# nose: small rounded triangle, then the w-shaped mouth
a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
nr = 1 / np.maximum.reduce([np.cos(a - k) for k in (np.pi / 2, np.pi * 7 / 6, np.pi * 11 / 6)])
nr = np.minimum(nr, 1.45)
R = np.linspace(0, 1, 6)[1:]
X = np.concatenate([[0], (np.outer(R, nr * np.cos(a)) * .0185).ravel()])
Y = np.concatenate([[.925], (.925 - np.outer(R, nr * np.sin(a)) * -.0125).ravel()])
V = on_face(X, Y, .008)
f_ = [[0, 1 + j, 1 + (j + 1) % 28] for j in range(28)]
for k in range(4):
    for j in range(28):
        p, q = 1 + k * 28 + j, 1 + k * 28 + (j + 1) % 28
        f_ += [[p, p + 28, q + 28], [p, q + 28, q]]
mesh.add(V, np.array(f_), NOSE, 1, "head", 3)
for brow in BROWS:
    line(brow, .0030, INK, 2)
line(MOUTH[:6], .0026, INK, 2)
for k in (0, 1):
    line(MOUTH[6 + 24 * k:30 + 24 * k], .0028, INK, 2)

# ---------------------------------------------------------------- horns: ringed spirals beside the crown
for s, x in (("l", 1), ("r", -1)):
    t = np.linspace(0, 1, 60)
    an = np.radians(150 - 350 * t)                        # from the head: up, outwards, down, and curl in
    rad = .112 * (1 - .80 * t ** 1.15)
    c = np.array([.385, 1.228])
    P = np.stack([x * (c[0] + rad * 1.02 * np.cos(an)), c[1] + rad * np.sin(an), .035 + .055 * t], 1)
    base = np.array([[x * .225, 1.225, .025]])
    P = np.concatenate([base + (P[:1] - base) * k for k in (0, .35, .7)] + [P])
    P = spline(P, 64)
    u = np.linspace(0, 1, 64)
    r = .043 * (1 - .66 * u ** 1.1) * (1 + .07 * np.sin(u * 2 * np.pi * 15))
    tv, tf = tube(P, r, 12, up=(0, 0, 1))
    band = np.append(np.repeat(.5 + .5 * np.sin(u * 2 * np.pi * 15), 12), [0, 1])
    mesh.add(tv, tf, mix(HORN, HORN_LT, band * .5), .55, "head")
    for i in range(15):                                   # ribs
        j = int((i + .25) / 15 * 63)
        d = P[min(j + 1, 63)] - P[max(j - 1, 0)]
        d /= np.linalg.norm(d)
        e1 = np.cross(d, [0, 0, 1.0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(d, e1)
        k = np.linspace(0, 2 * np.pi, 16, endpoint=False)[:, None]
        rv, rf = tube(P[j] + (np.cos(k) * e1 + np.sin(k) * e2) * r[j] * 1.03, .0030 * (1 - .4 * i / 15), 3, True)
        mesh.add(rv, rf, HORN_LT, 1, "head")

# ---------------------------------------------------------------- ears: drooping leaves, rose inside
for s, x in (("l", 1), ("r", -1)):
    base, tip = np.array([.300 * x, 1.055, .02]), np.array([.520 * x, 1.012, .06])
    axis = tip - base
    face = np.array([.10 * x, -.18, 1.0])
    side = np.cross(face, axis)
    side /= np.linalg.norm(side)
    side *= np.sign(side[1])
    face = np.cross(axis, side)
    face /= np.linalg.norm(face)
    face *= np.sign(face[2])
    nt, nu = 20, 13
    t, u = np.linspace(0, 1, nt), np.linspace(-1, 1, nu)
    half = .060 * np.sin(np.pi * np.clip(.13 + .87 * t, 0, 1) ** .95) ** .7
    half[-1] = .002
    droop = -.030 * np.sin(np.pi * t * .9)[:, None, None] * np.array([0, -1.0, 0])
    mid = base + t[:, None, None] * axis + droop
    front = mid + (u[None, :, None] * half[:, None, None]) * side
    back = front - face * (.034 * (1 - u[None, :, None] ** 2) ** .5 * np.minimum(1, half / .03)[:, None, None] + .001)
    front = front - face * (.014 * (1 - u[None, :, None] ** 2) * np.minimum(1, half / .03)[:, None, None])
    g = []
    for i in range(nt - 1):
        for j in range(nu - 1):
            p = i * nu + j
            g += [[p, p + 1, p + nu + 1], [p, p + nu + 1, p + nu]]
    g = np.array(g)
    uu = np.abs(np.tile(u, nt))
    tt = np.repeat(t, nu)
    inner = (1 - smooth(.45, .75, uu)) * smooth(.02, .2, tt) * (1 - smooth(.80, .95, tt))
    for sheet, sign in ((front, 1), (back, -1)):
        V = sheet.reshape(-1, 3)
        nn = np.cross(V[g[:, 1]] - V[g[:, 0]], V[g[:, 2]] - V[g[:, 0]]).sum(0)
        q = g if (nn @ face) * sign > 0 else g[:, ::-1]
        if sign > 0:
            mesh.add(V, q, mix(CREAM, EAR_IN, inner), .55 + .45 * inner, f"ear_{s}")
        else:
            mesh.add(V, q, CREAM, .55, f"ear_{s}")
    rim = np.concatenate([front[:, 0], front[::-1, -1][1:]])
    tv, tf = tube(rim, .0045, 5)
    mesh.add(tv, tf, CURL, 1, f"ear_{s}")

# ---------------------------------------------------------------- hooves: cloven hands and feet
for s, x in (("l", 1), ("r", -1)):
    c = Field()
    w0 = np.array(B[f"hand_{s}"][1]) + [.004 * x, .004, 0]
    c.add("h", cone(w0 - [.02 * x, 0, 0], w0 + [.030 * x, .004, 0], .046, .047))
    c.add("h", cone(w0 + [.030 * x, .012, 0], w0 + [.082 * x, .040, .004], .036, .022), .012)
    c.add("h", cone(w0 + [.030 * x, -.012, 0], w0 + [.090 * x, -.018, .004], .036, .022), .012)
    v, f = c.mesh(w0 - .15, w0 + .15, .0095)
    hi = smooth(.03, .11, (v[:, 0] - w0[0]) * x)
    mesh.add(v, f, mix(HOOF, HOOF_LT, hi), 1, f"hand_{s}")
    c = Field()
    o = np.array([.142 * x, 0, .012])
    for k in (1, -1):
        c.add("h", cone(o + [.026 * k, .082, 0], o + [.030 * k, .036, .026], .044, .036), .008)
    box = c.items
    v, f = c.mesh(o + [-.12, -.06, -.12], o + [.12, .16, .14], .0095)
    v[:, 1] = np.maximum(v[:, 1], 0)
    lo = smooth(.05, .0, v[:, 1])
    mesh.add(v, f, mix(HOOF, HOOF_LT, .6 * lo + .15), 1, f"foot_{s}")


# ---------------------------------------------------------------- posing
# pose vector per moment; arms are given as directions so that any reach is possible
KEYS = ["dx", "dy", "dz", "sq", "bx", "by", "bz", "cx", "cz", "hx", "hy", "hz",
        "lz", "ly", "lb", "rz", "ry", "rb", "ls", "rs", "ll", "rl", "lt", "rt", "ear", "tail"]
# dx dy dz: body; sq: stretch (+) or squash (-); b*: hips; c*: chest; h*: head (degrees)
# l/r + z: arm raise (0 = level, + up), y: arm forward, b: elbow bend, s: reach (extra length)
# ll rl: foot lift; lt rt: foot tilt; ear: ears up; tail: wag


def P(**k):
    v = np.zeros(len(KEYS))
    for a, b in k.items():
        v[KEYS.index(a)] = b
    return v


REST = P(lz=-52, rz=-52, ly=10, ry=10, lb=-6, rb=-6)


def R(base=REST, **k):
    v = base.copy()
    for a, b in k.items():
        v[KEYS.index(a)] = b
    return v


def solve(v):
    q = dict(zip(KEYS, v))
    s = q["sq"]
    sy, sx = 1 + s, 1 / np.sqrt(max(1 + s, .2))
    # The hips carry the squash: feet stay on the ground, legs shorten with the body.
    out = {"root": {"R": euler(0, 0, 0), "t": (q["dx"], q["dy"], q["dz"]), "s": (sx, sy, sx)},
           "hips": {"R": euler(q["bx"], q["by"], q["bz"])},
           "chest": {"R": euler(q["cx"], 0, q["cz"])},
           # the head keeps more of its shape than the body
           "head": {"R": euler(q["hx"], q["hy"], q["hz"]), "s": (1 / sx ** .55, 1 / sy ** .55, 1 / sx ** .55)},
           "tail": {"R": euler(0, q["tail"], 0)}, "tuft": {}}
    for sd, x in (("l", 1), ("r", -1)):
        up, fw, bend, reach = q[sd + "z"], q[sd + "y"], q[sd + "b"], q[sd + "s"]
        out[f"arm1_{sd}"] = {"R": euler(0, -fw * x, 0) @ euler(0, 0, up * x)}
        out[f"arm2_{sd}"] = {"R": euler(0, 0, bend * x), "t": (reach * .5 * x, 0, 0)}
        out[f"hand_{sd}"] = {"R": euler(0, 0, bend * .5 * x), "t": (reach * .5 * x, 0, 0)}
        out[f"ear_{sd}"] = {"R": euler(0, 0, q["ear"] * x)}
        # feet stay flat on the ground while the hips turn a little
        G = euler(q["bx"], q["by"], q["bz"]).T
        out[f"leg1_{sd}"] = {"R": G @ euler(q[sd + "t"]), "t": (0, q[sd + "l"], 0)}
        out[f"foot_{sd}"] = {"R": euler(-.4 * q[sd + "t"])}
    return out


SOFT = ("ear_l", "ear_r", "tuft", "tail")


def follow(poses, loop=False):
    """Ears, tuft and tail lag behind the body."""
    tips = {"ear_l": (.52, 1.012, .06), "ear_r": (-.52, 1.012, .06), "tuft": (0, 1.40, .03), "tail": (0, .375, -.37)}
    stiff = {"ear_l": (520, 15), "ear_r": (520, 15), "tuft": (700, 18), "tail": (600, 14)}
    Ws = [rig.world(p) for p in poses]
    out = [dict(p) for p in poses]
    for b in SOFT:
        c = Chain(rig, [b], tips[b], *stiff[b])
        for r in range(4 if loop else 1):
            for i, W in enumerate(Ws):
                prev = Ws[i - 1] if (i or loop) else W
                c.step(prev, W, 1 / FPS)
                q = {}
                c.write(W, q)
                # limit the swing, then add the posed part
                w_ = quat(q[b]["R"])
                ang = 2 * np.arccos(min(1, w_[0]))
                lim = np.radians(28)
                R_ = q[b]["R"]
                if ang > lim:
                    ax = w_[1:] / np.linalg.norm(w_[1:])
                    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
                    R_ = np.eye(3) + np.sin(lim) * K + (1 - np.cos(lim)) * K @ K
                out[i][b] = {"R": R_ @ poses[i].get(b, {}).get("R", np.eye(3))}
    return out




def frames(fun, T):
    n = round(T * FPS)
    return [fun(i / FPS) for i in range(n + 1)]


def idle(t, T=3.2):
    a = 2 * np.pi * t / T
    return R(sq=.012 * np.sin(2 * a), cx=1.0 * np.sin(2 * a), bz=1.6 * np.sin(a), cz=-1.0 * np.sin(a), hz=3.2 * np.sin(a - .5),
             hx=1.6 * np.sin(2 * a - .7), hy=3 * np.sin(a), lz=-52 + 3.5 * np.sin(2 * a - .6), rz=-52 + 3.5 * np.sin(2 * a - .6),
             ear=3 * np.sin(2 * a), tail=10 * np.sin(4 * a))


UP = dict(lz=38, rz=38, ly=4, ry=4, lb=10, rb=10, ls=.03, rs=.03)


def cheer(t, T=.9):
    """Two light bounces per loop, arms up and waving."""
    a = 2 * np.pi * t / T
    h = abs(np.sin(a))
    k = np.cos(2 * a)                                     # +1 on the ground
    e = R(**UP)
    e = R(e, dy=.075 * h ** 1.2, sq=-.045 * k + .0, bz=3.0 * np.sin(a), hz=-5 * np.sin(a), hx=-7 + 2.5 * k,
          lz=38 + 9 * np.sin(a) - 4 * k, rz=38 - 9 * np.sin(a) - 4 * k, lt=10 * h, rt=10 * h, ear=6 * (1 - k), tail=16 * np.sin(2 * a))
    return e


def clips():
    out = {}
    first = idle(0)
    id_ = follow([solve(idle(i / FPS)) for i in range(round(3.2 * FPS))], loop=True)
    out["idle"] = id_ + [id_[0]]

    # scratch: looks puzzled, the left hand goes to the side of the head and scratches four times
    rub = dict(lz=34, ly=26, lb=34, ls=.090)
    K = [(0, *first), (.22, *R(first, lz=-60, hz=-3, sq=-.02)),
         (.55, *R(**rub, hz=-13, hx=4, hy=-6, cz=-4, bz=-2, sq=.01)), (.70, *R(**rub, hz=-14, hx=5, hy=-6, cz=-4, bz=-2)),
         (1.75, *R(**rub, hz=-14, hx=3, hy=8, cz=-4, bz=-2)), (1.95, *R(**rub, hz=-10, hx=2, hy=4, cz=-3, bz=-1)),
         (2.3, *R(first, lz=-58, hz=4, hx=-3, sq=.015)), (2.6, *first)]

    def scr(t):
        v = curve(K, t)
        g = smooth(.60, .72, t) * (1 - smooth(1.72, 1.86, t))
        s = np.sin(2 * np.pi * (t - .62) * 4.2)
        v[KEYS.index("lb")] += 13 * g * s
        v[KEYS.index("lz")] += 4 * g * s
        v[KEYS.index("hz")] += 1.6 * g * np.sin(2 * np.pi * (t - .66) * 4.2)
        v[KEYS.index("ear")] = 8 * g * abs(s)
        return v
    out["scratch"] = follow([solve(x) for x in frames(scr, 2.6)])

    # hop: squash, stretch, float, land in a squash, settle
    K = [(0, *first), (.22, *R(first, sq=-.20, lz=-66, rz=-66, ly=-25, ry=-25, hx=7, cx=5, ear=-6)),
         (.32, *R(first, sq=.17, dy=.05, lz=-10, rz=-10, hx=-7, cx=-3, lt=16, rt=16)),
         (.52, *R(first, sq=.03, dy=.34, lz=22, rz=22, hx=-3, ll=.035, rl=.035, lt=-10, rt=-10, ear=8)),
         (.72, *R(first, sq=.10, dy=.06, lz=12, rz=12, hx=2, lt=0, rt=0, ear=16)),
         (.80, *R(first, sq=-.21, dy=0, lz=-46, rz=-46, hx=9, cx=5)),
         (.96, *R(first, sq=.06, lz=-46, rz=-46, hx=-3)), (1.10, *R(first, sq=-.018)), (1.25, *first)]
    out["hop"] = follow([solve(x) for x in frames(lambda t: curve(K, t), 1.25)])

    # open_arms: a breath in, then both arms sweep out and up, the sheep rises and looks up
    c0 = cheer(0)
    K = [(0, *first), (.30, *R(first, sq=-.15, lz=-70, rz=-70, ly=42, ry=42, lb=18, rb=18, hx=13, cx=7, ear=-8)),
         (.40, *R(first, sq=-.15, lz=-69, rz=-69, ly=42, ry=42, lb=18, rb=18, hx=13, cx=7, ear=-8)),
         (.66, *R(sq=.13, dy=.07, lz=18, rz=18, ly=2, ry=2, lb=-6, rb=-6, ls=.05, rs=.05, hx=-13, cx=-4, ear=14, lt=8, rt=8)),
         (.86, *R(R(**UP), sq=-.03, lz=56, rz=56, hx=-13, cx=-3, ls=.05, rs=.05, ear=6)),
         (1.05, *R(R(**UP), sq=.02, lz=40, rz=40, hx=-9, cx=-1)), (1.30, *c0), (1.70, *c0)]
    op = follow([solve(x) for x in frames(lambda t: curve(K, t), 1.70)])
    ch = follow([solve(cheer(i / FPS)) for i in range(round(.9 * FPS))], loop=True)
    out["cheer"] = ch + [ch[0]]
    # the held pose is the first frame of cheer, including ears and tail
    n = len(op)
    for i in range(n):
        k = smooth(n - 26, n - 1, i)
        if k > 0:
            for b in SOFT:
                qa, qc = quat(op[i][b]["R"]), quat(ch[0][b]["R"])
                qc = -qc if qa @ qc < 0 else qc
                w_, x, y, z = (lambda q: q / np.linalg.norm(q))(qa * (1 - k) + qc * k)
                op[i][b] = {"R": np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w_), 2 * (x * z + y * w_)],
                                           [2 * (x * y + z * w_), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w_)],
                                           [2 * (x * z - y * w_), 2 * (y * z + x * w_), 1 - 2 * (x * x + y * y)]])}
    out["open_arms"] = op
    return out


# the wool lumps add a little height: bring the whole model to exactly 1.4 m
top = max(v.max(0)[1] for v in mesh.v)
K_ = 1.4 / top
mesh.v = [v * K_ for v in mesh.v]
rig.pos = {n: p * K_ for n, p in rig.pos.items()}

if __name__ == "__main__":
    bpy = new_scene()
    arm = make_armature(bpy, rig, "sheep_rig")
    ob = make_object(bpy, "sheep", mesh)
    ob.parent = arm
    ob.modifiers.new("Armature", "ARMATURE").object = arm
    for name, poses in clips().items():
        bake(bpy, arm, rig, name, poses)
    print("sheep:", mesh.n, "verts,", len(names), "bones, scaled by", round(K_, 3))
    export(bpy, "sheep.glb", True)
