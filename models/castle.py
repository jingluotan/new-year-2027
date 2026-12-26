"""Castle of design/look-v1/castle-a.png without the crescent and ring: a soft star on top instead.
Gold leads; columns and lanterns are vermilion. Edges are thin tubes, so that they stay lines when sampled as points.
Run: blender -b --factory-startup -P models/castle.py
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *

rng = np.random.default_rng(40)

GOLD = srgb("f6c67c")
LIGHT = srgb("ffe6b8")
ROOF = srgb("d79c60")
TILE = srgb("eab878")
SLATE = srgb("5a70a4")
STONE = srgb("d8cbb4")
RED = srgb("e8442a")
LANTERN = srgb("ff6a38")
GLOW = srgb("ffd08a")
AMBER = srgb("ffb45e")

NT = 7
T = [Mesh() for _ in range(NT)]                   # structure
L = [Mesh() for _ in range(NT)]                   # lanterns, own child node per tier
cur = 0


def add(v, f, c, a, times=1):
    """times: how much denser than a plain surface, up to 5. Kept in the alpha, without copies, to save size."""
    T[cur].add(np.asarray(v, float), np.asarray(f), c, np.asarray(a) * times / 5)


# ---------------------------------------------------------------- lines
def lines(P, Q, r, c=GOLD, a=1.0, times=1):
    """Many straight square struts at once."""
    P, Q = np.atleast_2d(np.asarray(P, float)), np.atleast_2d(np.asarray(Q, float))
    d = Q - P
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    h = np.where(np.abs(d[:, 1:2]) > .9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    u = np.cross(d, h)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(d, u)
    ring = np.stack([u + w, w - u, -u - w, u - w], 1) * r * .7071
    V = np.concatenate([P[:, None] + ring, Q[:, None] + ring], 1).reshape(-1, 3)
    f = []
    for j in range(4):
        k = (j + 1) % 4
        f += [[j, k, k + 4], [j, k + 4, j + 4]]
    F = (np.array(f)[None] + 8 * np.arange(len(P))[:, None, None]).reshape(-1, 3)
    add(V, F, c, a, times)


def strips(A, r, c=GOLD, a=1.0, times=1):
    """Many short polylines (n, k, 3) as three-sided tubes: light on vertices, used for roof tiles."""
    n, k = A.shape[:2]
    d = np.gradient(A, axis=1)
    d /= np.linalg.norm(d, axis=2, keepdims=True)
    u = np.cross(d, [0, 1.0, 0])
    u /= np.maximum(np.linalg.norm(u, axis=2, keepdims=True), 1e-9)
    w = np.cross(u, d)
    V = np.stack([A + w * r, A - w * r * .5 + u * r * .87, A - w * r * .5 - u * r * .87], 2).reshape(-1, 3)
    f = []
    for i in range(k - 1):
        for j in range(3):
            p, q = i * 3 + j, i * 3 + (j + 1) % 3
            f += [[p, p + 3, q + 3], [p, q + 3, q]]
    add(V, (np.array(f)[None] + 3 * k * np.arange(n)[:, None, None]).reshape(-1, 3), c, a, times)


def poly(P, r, c=GOLD, a=1.0, closed=False, times=1):
    P = np.asarray(P, float)
    v, f = tube(P, r, 4, closed)
    add(v, f, c, a, times)


def quad(p, c=SLATE, a=.3):
    """One wall panel, corners in order."""
    add(p, [[0, 1, 2], [0, 2, 3]], c, a)


# ---------------------------------------------------------------- plans: corners counter-clockwise seen from above (outside = left of travel)
def rect(cx, cz, hw, hd):
    return np.array([[cx - hw, cz + hd], [cx + hw, cz + hd], [cx + hw, cz - hd], [cx - hw, cz - hd]], float)


def ngon(cx, cz, r, n, turn=0.0):
    a = np.pi / 2 + np.pi / n + turn - np.arange(n) * 2 * np.pi / n
    a = -a + np.pi
    return np.stack([cx + r * np.cos(a), cz + r * np.sin(a)], 1)[::-1]


def at(p, y):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], np.broadcast_to(y, p.shape[:-1]), p[..., 1]], -1)


def scale(p, k):
    c = p.mean(0)
    return c + (p - c) * k


def grow(p, d):
    c = p.mean(0)
    v = p - c
    return c + v * (1 + d / np.linalg.norm(v, axis=1, keepdims=True))


def walls(p, y0, y1, top=None, c=SLATE, a=.3, r=.07, ec=GOLD, posts=True, base=True):
    q = p if top is None else top
    n = len(p)
    for i in range(n):
        j = (i + 1) % n
        quad([*at(p[[i, j]], y0), *at(q[[j, i]], y1)], c * .6, a * .22)      # walls stay dark, edges lead
    i, j = np.arange(n), (np.arange(n) + 1) % n
    if posts:
        lines(at(p, y0), at(q, y1), r * .8, ec * .85)
    lines(at(q, y1)[i], at(q, y1)[j], r, ec, 1, 2)
    if base:
        lines(at(p, y0)[i], at(p, y0)[j], r, ec)


# ---------------------------------------------------------------- roofs
def roof(e, t, ye, yt, lift=.5, tile=.62, c=ROOF, r=.10, power=1.75, flare=.06, lead=1.0):
    """Curved roof between the eave polygon e and the ridge polygon t, with upturned corners. lead < 1: dimmer lines, for roofs at the back."""
    n = len(e)
    e2 = e.mean(0) + (e - e.mean(0)) * (1 + flare)
    nt = 4
    s = np.linspace(0, 1, nt + 1)

    def surf(i, u, s):
        j = (i + 1) % n
        u, s = np.asarray(u, float), np.asarray(s, float)
        k = np.abs(2 * u - 1) ** 5                                  # near a corner
        a = t[i] * (1 - u[..., None]) + t[j] * u[..., None]
        b0 = e[i] * (1 - u[..., None]) + e[j] * u[..., None]
        b1 = e2[i] * (1 - u[..., None]) + e2[j] * u[..., None]
        b = b0 * (1 - k[..., None]) + b1 * k[..., None]
        p = a * (1 - s[..., None]) + b * s[..., None]
        y = ye + (yt - ye) * (1 - s) ** power + lift * k * s ** 3
        return np.stack([p[..., 0], y, p[..., 1]], -1)

    for i in range(n):
        j = (i + 1) % n
        w = np.linalg.norm(e[j] - e[i])
        m = 8
        U, S = np.meshgrid(np.linspace(0, 1, m + 1), s, indexing="ij")
        V = surf(i, U, S).reshape(-1, 3)
        f = []
        for x in range(m):
            for y in range(nt):
                p, q = x * (nt + 1) + y, (x + 1) * (nt + 1) + y
                f += [[p, p + 1, q + 1], [p, q + 1, q]]
        f = np.array(f)
        nn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]).sum(0)
        add(V, f if nn[1] > 0 else f[:, ::-1], c * .85, .16)
        # tile lines run down the slope
        k = max(int(round(w / tile / 2.6)), 3)
        us = np.linspace(0, 1, k + 1)[1:-1]
        ss = np.linspace(.04, 1, 3)
        A = surf(i, np.repeat(us[:, None], 3, 1), np.repeat(ss[None], len(us), 0)) + [0, .03, 0]
        strips(A, .032, TILE * .8, .7)
        # eave: two lines, the lower one in light gold
        ed = surf(i, np.linspace(0, 1, 11), np.ones(11))
        strips(ed[None], r * 1.15, LIGHT * lead, 1, 4 * lead)
        strips(ed[None] - [0, .28, 0], r * .5, GOLD * .5 * lead)
        # hip ridge
        hip = surf(i, np.zeros(8), np.linspace(0, 1, 8)) + [0, .06, 0]
        poly(hip, r * 1.05, LIGHT * lead, times=3 * lead)
        tip = hip[-1] + (hip[-1] - hip[-2]) * .30 + [0, .22, 0]
        lines(hip[-1], tip, r, LIGHT * lead, lead)
    # dark underside, so that the rear eaves do not shine through when seen from the lake
    S_ = at(np.concatenate([e.mean(0)[None], e]), ye - .30)
    f = np.array([[0, i + 1, (i + 1) % n + 1] for i in range(n)])
    nn = np.cross(S_[f[0, 1]] - S_[0], S_[f[0, 2]] - S_[0])
    add(S_, f if nn[1] < 0 else f[:, ::-1], c * .4, .05)
    tt = at(t, yt)
    if np.linalg.norm(t[0] - t[2]) > .5:
        i, j = np.arange(n), (np.arange(n) + 1) % n
        lines(tt[i], tt[j], r * 1.25, LIGHT * lead, 1, 3 * lead)
    return [surf(i, np.array(0.0), np.array(1.0)) for i in range(n)]


def spire(x, y, z, h, r):
    k = np.linspace(0, 1, 15)
    prof = r * (1 - k) ** .8 * (1 + .40 * np.sin(k * np.pi * 5)) + .035
    v, f = tube(np.stack([np.full(15, x), y + h * k, np.full(15, z)], 1), prof, 8)
    add(v, f, LIGHT, 1)


def lantern(p, s=1.0, drop=.55):
    p = np.asarray(p, float)
    lines(p, p - [0, drop * s, 0], .03, GOLD)
    c = p - [0, (drop + .48) * s, 0]
    v, f = sphere(c, (.36 * s, .46 * s, .36 * s), 8, 6)
    top = np.abs(v[:, 1] - c[1]) / (.46 * s)
    L[cur].add(v, f, mix(LANTERN, GLOW, .15 + .75 * smooth(.6, .95, top)), .4)
    lines(c - [0, .46 * s, 0], c - [0, .95 * s, 0], .045, RED)


def hang(corners, s=1.0, which=None):
    for i, c in enumerate(corners):
        if which is None or i in which:
            lantern(c - np.array([0, .10, 0]), s)


# ---------------------------------------------------------------- details
def rail(P, h=.75, step=1.5, closed=True, r=.045):
    """Balustrade along (x, y, z) points."""
    P = np.asarray(P, float)
    Q = np.roll(P, -1, 0) if closed else P[1:]
    P0 = P if closed else P[:-1]
    up = np.array([0, h, 0])
    lines(P0 + up, Q + up, r * 1.2, GOLD * .9, 1, 2)
    for a, b in zip(P0, Q):
        k = max(int(np.linalg.norm(b - a) / step), 1)
        s = np.linspace(0, 1, k + 1)[:, None]
        B = a * (1 - s) + b * s
        lines(B, B + up, r * .7, GOLD * .4, .6)


def columns(p, y0, y1, gap, r=.15, c=RED, skip_mid=False):
    """Vermilion columns along the sides of a plan, with gold capitals."""
    n = len(p)
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        k = max(int(round(np.linalg.norm(b - a) / gap)), 1)
        s = np.linspace(0, 1, k + 1)[:-1, None]
        B = a * (1 - s) + b * s
        lines(at(B, y0), at(B, y1), r, c)
        lines(at(B, y1 - .32), at(B, y1 - .05), r * 1.6, GOLD * .6, .6)


def windows(p, y0, y1, w=1.05, gap=.35, sides=None, lift=.05, bars=1, c=AMBER):
    """Lattice windows with a warm glow behind the bars."""
    n = len(p)
    ctr = p.mean(0)
    for i in range(n):
        if sides is not None and i not in sides:
            continue
        a, b = p[i], p[(i + 1) % n]
        d = b - a
        W = np.linalg.norm(d)
        d = d / W
        o = np.array([d[1], -d[0]])
        if o @ ((a + b) / 2 - ctr) < 0:
            o = -o
        k = int((W - gap) / (w + gap))
        if k < 1:
            continue
        x0 = (W - k * w - (k - 1) * gap) / 2
        for q in range(k):
            l0 = a + d * (x0 + q * (w + gap)) + o * lift
            l1 = l0 + d * w
            C = [*at(np.array([l0, l1]), y0), *at(np.array([l1, l0]), y1)]
            quad(C, c * .9, .55)
            C = np.array(C)
            lines(C, np.roll(C, -1, 0), .04, GOLD * .8)
            s = np.linspace(0, 1, bars + 2)[1:-1, None]
            B = l0 * (1 - s) + l1 * s
            lines(at(B, y0), at(B, y1), .022, GOLD * .35)


def arch_window(cx, y, cz, nx, nz, w, h, c=AMBER, r=.06):
    """Arched opening on a wall with normal (nx, nz)."""
    o = np.array([nx, 0, nz], float) / np.hypot(nx, nz)
    d = np.array([o[2], 0, -o[0]])
    a = np.linspace(0, np.pi, 9)
    P = [np.array([w / 2, 0]), *[np.array([w / 2 * np.cos(k), h - w / 2 + w / 2 * np.sin(k)]) for k in a], np.array([-w / 2, 0])]
    P = np.array([np.array([cx, y, cz]) + o * .06 + d * q[0] + np.array([0, q[1], 0]) for q in P])
    v = np.concatenate([P.mean(0, keepdims=True), P])
    f = np.array([[0, i + 1, (i + 1) % len(P) + 1] for i in range(len(P))])
    nn = np.cross(v[f[2, 1]] - v[f[2, 0]], v[f[2, 2]] - v[f[2, 0]])
    add(v, f if nn @ o > 0 else f[:, ::-1], c, .55)
    lines(P, np.roll(P, -1, 0), r, LIGHT)


def pavilion(p, y0, y1, ye_out, top, eave=None, lift=.45, win=True, col=None, tile=.62, lan=1.0, r=.09, which=None):
    """A storey: walls, windows, columns, roof. Returns eave corners."""
    walls(p, y0, y1, r=.06)
    if win:
        windows(p, y0 + (y1 - y0) * .22, y1 - (y1 - y0) * .16)
    if col:
        columns(grow(p, .35), y0, y1, col)
    e = grow(p, ye_out)
    k = roof(e, scale(p, top[0]), y1 - .15, y1 + top[1], lift, tile, r=r)
    if lan:
        hang(k, lan, which)
    return k


def bridge(a, b, y, w, rise, thick=.5, arch=3.0):
    """Arched sky-bridge between two points (x, z)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * w / 2
    s = np.linspace(0, 1, 15)
    for sg in (1, -1):
        base = a + n * sg + s[:, None] * d
        top = at(base, y + rise * np.sin(np.pi * s))
        und = at(base, y - thick - arch * (1 - np.sin(np.pi * s) ** .6))
        poly(top, .07, LIGHT, times=3)
        poly(und, .07, GOLD, times=2)
        rail(top, .7, .8, closed=False, r=.04)
        for i in range(14):
            quad([und[i], und[i + 1], top[i + 1], top[i]] if sg < 0 else [und[i + 1], und[i], top[i], top[i + 1]], SLATE, .3)


# ================================================================ tier 0: the stepped island
cur = 0
NST, H0 = 10, 4.0
RX0, RX1, RZ0, RZ1 = 37.6, 31.6, 25.0, 19.0
a = np.linspace(0, 2 * np.pi, 121)[:-1]


def oval(k, y):
    rx, rz = RX0 + (RX1 - RX0) * k, RZ0 + (RZ1 - RZ0) * k
    # a rounded, slightly squared oval
    c, s = np.cos(a), np.sin(a)
    q = (np.abs(c) ** 2.5 + np.abs(s) ** 2.5) ** (-1 / 2.5)
    return np.stack([rx * c * q, np.full(120, y), rz * s * q], 1)


def ring_faces(m):
    i = np.arange(m)
    j = (i + 1) % m
    return np.concatenate([np.stack([i, i + m, j + m], 1), np.stack([i, j + m, j], 1)])


for i in range(NST):
    y0, y1 = H0 * i / NST, H0 * (i + 1) / NST
    lo, hi = oval(i / NST, y0), oval(i / NST, y1)
    nx = oval((i + 1) / NST, y1)
    add(np.concatenate([lo, hi]), ring_faces(120), SLATE * .6, .05)
    add(np.concatenate([hi, nx]), ring_faces(120), SLATE * .6, .05)
    poly(hi, .06, STONE * (1 if i == NST - 1 else .7), closed=True, times=1 + (i == NST - 1))
top = oval(1, H0)
add(np.concatenate([[[0, H0, 0]], top]), [[0, (i + 1) % 120 + 1, i + 1] for i in range(120)], SLATE * .6, .04)


def edge_z(x, k):
    """Front of step ring k at a given x."""
    P = oval(k, 0)
    P = P[P[:, 2] > 0]
    o = np.argsort(P[:, 0])
    return np.interp(x, P[o, 0], P[o, 2])


# two stone ramps that frame the great stair
for sg in (1, -1):
    xs = np.array([[13.6, 10.0], [15.0, 11.0]])            # (bottom, top) for the inner and outer edge
    pts = []
    for xb, xt in xs:
        b = np.array([sg * xb, .15, edge_z(xb, 0) + .5])
        t = np.array([sg * xt, H0 + .25, edge_z(xt, 1) + .1])
        pts.append((b, t))
        lines(b, t, .11, LIGHT)
    (b0, t0), (b1, t1) = pts
    q = [b0, b1, t1, t0] if sg > 0 else [b1, b0, t0, t1]
    quad(q, STONE, .35)
    lines([b0, t0], [b1, t1], .11, LIGHT)
    for b, t in pts:
        g0 = b * [1, 0, 1]
        quad([g0, b, t, t * [1, 0, 1] + [0, H0 - .1, 0]], SLATE, .2)

# ================================================================ tier 1: gate, galleries, gate towers, corner turrets
cur = 1
Y1 = H0
for sg in (1, -1):
    for zz, front in ((9.5, True), (-9.5, False)):
        p = rect(sg * 19.0, zz, 8.3, 1.9)
        walls(p, Y1, Y1 + .55, c=STONE, r=.07)
        inner = rect(sg * 19.0, zz, 8.0, .9)
        walls(inner, Y1 + .55, Y1 + 3.7, posts=False, base=False, r=.04)
        windows(inner, Y1 + 1.3, Y1 + 3.0, 1.3, .7, sides=[0 if front else 2])
        columns(p, Y1 + .55, Y1 + 3.75, 1.65, .12)
        lines(at(p, Y1 + 3.75), at(np.roll(p, -1, 0), Y1 + 3.75), .09, LIGHT)
        rail(at(p, Y1 + .55), .6, .8)
        roof(grow(p, .9), rect(sg * 19.0, zz, 7.6, .12), Y1 + 3.8, Y1 + 5.6, .35, .55, lead=1 if front else .3)
    # side galleries close the court
    p = rect(sg * 25.6, 0, 1.5, 7.4)
    walls(p, Y1, Y1 + .55, c=STONE, r=.07)
    columns(p, Y1 + .55, Y1 + 3.5, 1.85, .12)
    lines(at(p, Y1 + 3.5), at(np.roll(p, -1, 0), Y1 + 3.5), .08, LIGHT)
    roof(grow(p, .8), rect(sg * 25.6, 0, .12, 6.8), Y1 + 3.55, Y1 + 5.1, .3, .6, lead=.35)
    # corner turrets
    for zz in (9.5, -9.5):
        p = rect(sg * 28.6, zz, 1.45, 1.45)
        walls(p, Y1, Y1 + 4.9, top=scale(p, .82))
        arch_window(sg * 28.6, Y1 + 2.4, zz + np.sign(zz) * 1.36, 0, np.sign(zz), .7, 1.4)
        k = roof(grow(scale(p, .82), 1.1), scale(p, .08), Y1 + 4.8, Y1 + 7.0, .45, .5)
        spire(sg * 28.6, Y1 + 6.9, zz, 1.3, .20)
        hang(k, .95)
    # gate towers
    p = rect(sg * 8.9, 12.2, 1.75, 1.75)
    walls(p, Y1, Y1 + 6.2, top=scale(p, .80), r=.08)
    c = np.array([sg * 8.9, Y1 + 4.55, 12.2 + 1.52])
    ca = np.linspace(0, 2 * np.pi, 17)[:-1]
    poly(np.stack([c[0] + .42 * np.cos(ca), c[1] + .42 * np.sin(ca), np.full(16, c[2])], 1), .06, GLOW, closed=True)
    k = roof(grow(scale(p, .80), 1.25), scale(p, .07), Y1 + 6.1, Y1 + 8.5, .55, .5)
    spire(sg * 8.9, Y1 + 8.4, 12.2, 1.4, .22)
    hang(k, 1.15)
# entrance stair and gate hall
for i in range(9):
    y, z = Y1 + 2.9 * (i + 1) / 9, 15.0 - 3.6 * i / 9
    quad([[-5.0, y - .32, z], [5.0, y - .32, z], [5.0, y, z], [-5.0, y, z]], SLATE * .6, .08)
    quad([[-5.0, y, z], [5.0, y, z], [5.0, y, z - .4], [-5.0, y, z - .4]], SLATE * .6, .08)
    lines([-5.0, y, z], [5.0, y, z], .05, STONE * .7)
for sg in (1, -1):
    P = np.array([[sg * 5.2, Y1 + .1, 15.4], [sg * 5.2, Y1 + 2.95, 11.4]])
    rail(P, .95, .8, closed=False, r=.06)
    lines(P[0], P[1], .10, LIGHT)
p = rect(0, 8.6, 5.4, 2.6)
walls(p, Y1, Y1 + 2.9, c=STONE, r=.08)
rail(at(p, Y1 + 2.9)[[1, 2, 3, 0]], .7, .9, closed=False)
bk = rect(0, 7.6, 5.0, 1.2)
walls(bk, Y1 + 2.9, Y1 + 7.0, r=.06)
columns(rect(0, 8.7, 5.0, 2.3), Y1 + 2.9, Y1 + 7.05, 2.5, .19)
for w, h, r_, cc in ((2.3, 3.2, .20, LIGHT), (3.2, 3.8, .13, GOLD)):                  # great door, double frame
    s = np.linspace(0, np.pi, 11)
    P = [[w / 2, 0], *[[w / 2 * np.cos(k), h - w * .38 + w * .38 * np.sin(k) ** .8] for k in s], [-w / 2, 0]]
    poly([[q[0], Y1 + 2.9 + q[1], 8.86] for q in P], r_, cc)
quad([[-1.0, Y1 + 2.95, 8.84], [1.0, Y1 + 2.95, 8.84], [1.0, Y1 + 5.4, 8.84], [-1.0, Y1 + 5.4, 8.84]], AMBER, .8)
windows(np.array([[-4.9, 8.8], [-1.8, 8.8], [-1.8, 7.0], [-4.9, 7.0]]), Y1 + 3.8, Y1 + 6.2, 1.1, .3, sides=[0])
windows(np.array([[1.8, 8.8], [4.9, 8.8], [4.9, 7.0], [1.8, 7.0]]), Y1 + 3.8, Y1 + 6.2, 1.1, .3, sides=[0])
k = roof(grow(rect(0, 8.7, 5.0, 2.3), 1.3), rect(0, 8.4, 3.0, .15), Y1 + 7.0, Y1 + 9.0, .55, .5)
hang(k, 1.15, (0, 1))
# curved front gable over the gate
s = np.linspace(-1, 1, 25)
g = np.stack([s * 3.0, Y1 + 7.35 + 1.75 * np.cos(s * np.pi / 2) ** 1.6 + .30 * np.abs(s) ** 6, np.full(25, 12.0)], 1)
poly(g, .14, LIGHT, times=4)
poly(g - [0, .38, 0], .06, GOLD * .6)
for i in range(24):
    b = g[[i, i + 1]].copy()
    b[:, 1] = Y1 + 7.2
    quad([b[0], b[1], g[i + 1], g[i]], ROOF * .6, .10)
lines(g[2:-2:2], g[2:-2:2] + np.stack([np.zeros(11), .2 + 0 * s[2:-2:2], np.full(11, -3.2)], 1), .030, TILE * .5, .5)
spire(0, Y1 + 9.05, 11.9, .9, .16)

# ================================================================ tier 2: great hall, wings, side pagodas
cur = 2
Y2 = Y1
hall = rect(0, 0, 5.6, 5.4)
p = rect(0, -.6, 11.6, 4.6)                                  # wings, two roofs
walls(p, Y2, Y2 + 5.2, c=STONE, r=.08)
rail(at(grow(p, .5), Y2 + 5.2), .75, .95)
walls(scale(p, .94), Y2 + 5.2, Y2 + 8.4, r=.06)
windows(scale(p, .94), Y2 + 5.9, Y2 + 7.8, 1.15, .45)
columns(p, Y2 + 5.2, Y2 + 8.45, 1.95, .14)
k = roof(grow(p, 2.0), scale(p, .84), Y2 + 8.4, Y2 + 10.4, .7, .6)
hang(k, 1.1)
q = scale(p, .84)
walls(q, Y2 + 10.4, Y2 + 12.2, r=.06)
windows(q, Y2 + 10.75, Y2 + 11.9, .95, .4)
k = roof(grow(q, 1.9), rect(0, -.6, 8.0, .4), Y2 + 12.1, Y2 + 14.6, .7, .6)
hang(k, 1.05)
walls(hall, Y2 + 5.2, Y2 + 11.4, r=.08)                      # hall front, one step ahead of the wings
windows(hall, Y2 + 8.9, Y2 + 11.0, 1.15, .4, sides=[0, 2])
columns(grow(hall, .45), Y2 + 7.0, Y2 + 11.4, 2.1, .18)
k = roof(grow(hall, 2.4), scale(hall, .86), Y2 + 11.4, Y2 + 13.4, .9, .55, r=.12)
hang(k, 1.25)
for sg in (1, -1):                                           # side pagodas
    p = rect(sg * 20.3, 2.6, 2.7, 2.7)
    walls(p, Y2, Y2 + 5.6, c=STONE, r=.07)
    pavilion(p, Y2 + 5.6, Y2 + 8.3, 1.6, (.80, 1.3), col=1.8, lan=1.05)
    q = scale(p, .78)
    k = pavilion(q, Y2 + 9.6, Y2 + 11.6, 1.6, (.06, 2.4), col=1.4, lan=1.05, lift=.55)
    spire(sg * 20.3, Y2 + 13.9, 2.6, 1.7, .24)
    bridge((sg * 17.7, 1.0), (sg * 11.8, .4), Y2 + 6.1, 2.0, .8, arch=2.4)

# ================================================================ tier 3: upper hall with gables, four towers, sky-bridges
cur = 3
u1 = rect(0, 0, 4.7, 4.5)
walls(u1, 17.3, 20.0, r=.07)
windows(u1, 17.9, 19.5, 1.15, .4)
columns(grow(u1, .35), 17.3, 20.0, 1.9, .16)
k = roof(grow(u1, 2.3), scale(u1, .62), 20.0, 22.3, .95, .52, r=.12)
hang(k, 1.25)


def gable(z, y, w, h, back):
    s = np.linspace(-1, 1, 21)
    P = np.stack([s * w, y + h * (1 - np.abs(s)) ** 1.5 + .28 * np.abs(s) ** 6, np.full(21, z)], 1)
    poly(P, .13, LIGHT, times=4)
    poly(P * [.80, 1, 1] - [0, .42, 0], .06, GOLD)
    for i in range(20):
        b = P[[i, i + 1]].copy()
        b[:, 1] = y - .05
        o = [b[0], b[1], P[i + 1], P[i]]
        quad(o if back < 0 else o[::-1], ROOF * .6, .10)
    lines(P[1:-1:1], P[1:-1:1] + [0, .1, back], .030, TILE * .5, .5)
    lines([0, y + h, z], [0, y + h, z + back], .13, LIGHT)
    lines([[0, y + h * .1, z], [-w * .30, y + h * .22, z]], [[0, y + h * .8, z], [w * .30, y + h * .22, z]], .06, GOLD)
    spire(0, y + h, z, .8, .14)


gable(5.6, 20.55, 3.7, 2.9, -3.2)
u2 = scale(u1, .60)
walls(u2, 22.2, 23.5, r=.06)
windows(u2, 22.4, 23.3, .8, .3)
k = roof(grow(u2, 1.9), rect(0, 0, 1.6, .15), 23.4, 25.4, .75, .48)
hang(k, 1.1)
gable(4.3, 23.75, 2.4, 2.0, -2.6)


def tower(x, z, r, y0, y1, n, pav, eave, peak, sp, win=True, lan=1.1):
    """Shaft with a balcony and an open pavilion on top."""
    p = ngon(x, z, r, n)
    walls(p, y0, y1 - 1.0, top=scale(p, .88), r=.075)
    q = scale(p, .88)
    walls(q, y1 - 1.0, y1, top=scale(p, 1.10), c=STONE, r=.07, base=False)
    b = scale(p, 1.10)
    rail(at(b, y1), .72, .7)
    if win:
        for f in (.45, .75):
            arch_window(x, y0 + (y1 - y0) * f, z + r * np.cos(np.pi / n) * (1 - .12 * f) + .02, 0, 1, .55, 1.1)
            arch_window(x, y0 + (y1 - y0) * f, z - r * np.cos(np.pi / n) * (1 - .12 * f) - .02, 0, -1, .55, 1.1)
    m = scale(p, .78)
    columns(m, y1, y1 + pav, r * .8, .11)
    walls(scale(p, .55), y1, y1 + pav, r=.04, c=AMBER, a=.30)
    lines(at(m, y1 + pav), at(np.roll(m, -1, 0), y1 + pav), .08, LIGHT)
    k = roof(grow(m, eave), scale(p, .06), y1 + pav, y1 + pav + peak, .50, .46)
    spire(x, y1 + pav + peak - .1, z, sp, .22)
    hang(k, lan, None if n < 6 else range(0, n, 2))
    return k


for sg in (1, -1):
    tower(sg * 16.8, -3.6, 2.45, H0, 20.8, 8, 2.1, 1.35, 2.3, 1.7)
    tower(sg * 8.3, 1.6, 1.55, 16.4, 21.8, 4, 1.4, 1.05, 1.7, 1.2, lan=.95)
    bridge((sg * 14.6, -3.4), (sg * 9.6, -.4), 20.0, 1.7, .9, arch=2.8)

# ================================================================ tier 4: great tower and rear pagodas
cur = 4
CZ = -5.2
o = ngon(0, CZ, 4.25, 8)
walls(o, H0, 27.2, top=scale(o, .90), r=.10)
for f in (24.2, 25.6):
    lines(at(scale(o, .905), f), at(np.roll(scale(o, .905), -1, 0), f), .07, GOLD)
for i in range(8):
    m = (scale(o, .90)[i] + scale(o, .90)[(i + 1) % 8]) / 2
    d = m - [0, CZ]
    arch_window(m[0] * 1.012, 21.2 if abs(d[0]) > 1 or d[1] < 0 else 26.0 - .4, CZ + d[1] * 1.012, d[0], d[1], .7, 1.5)
walls(scale(o, .90), 27.2, 28.3, top=scale(o, 1.02), c=STONE, r=.09, base=False)
walls(scale(o, 1.02), 28.3, 29.3, top=scale(o, 1.10), c=STONE, r=.10, base=False)
for sg in (1, -1):
    p = rect(sg * 8.4, -8.4, 2.3, 2.3)
    walls(p, H0, 21.0, top=scale(p, .92), r=.07)
    for y in (12.0, 16.5):
        arch_window(sg * 8.4, y, -8.4 - 2.22, 0, -1, .7, 1.5)
        arch_window(sg * (8.4 + 2.22), y, -8.4, sg, 0, .7, 1.5)
    q = scale(p, .92)
    pavilion(q, 21.0, 23.4, 1.5, (.76, 1.2), col=1.45, lan=1.05)
    pavilion(scale(q, .76), 24.6, 26.4, 1.5, (.06, 2.3), col=1.2, lan=1.0, lift=.55)
    spire(sg * 8.4, 28.6, -8.4, 1.8, .24)
    bridge((sg * 6.3, -7.4), (sg * 3.6, -6.2), 21.6, 1.5, .4, arch=1.6)

# ================================================================ tier 5: crown pavilion
cur = 5
b = scale(o, 1.12)
quads = at(b, 29.3)
rail(quads, .85, .7, r=.06)
lines(quads, np.roll(quads, -1, 0), .11, LIGHT)
m = scale(o, .84)
walls(m, 29.3, 32.6, r=.06)
columns(scale(o, .96), 29.3, 32.7, 1.6, .15)
for i in range(8):
    c = (m[i] + m[(i + 1) % 8]) / 2
    d = c - [0, CZ]
    arch_window(c[0], 29.8, CZ + d[1], d[0], d[1], 1.35, 2.3)
k = roof(grow(scale(o, .96), 1.95), scale(o, .50), 32.6, 34.5, 1.05, .46, r=.13)
hang(k, 1.45)
m2 = scale(o, .50)
walls(m2, 34.4, 35.1, r=.06, c=AMBER, a=.45)
k = roof(grow(m2, 1.0), scale(o, .05), 35.0, 37.0, .60, .42, r=.10)
spire(0, 36.9, CZ, 1.5, .34)

# ================================================================ tier 6: the soft star
cur = 6
SY, SR = 38.95, 1.05
v0 = []
for i in range(8):                                           # four long rays, four short ones
    a_ = np.pi / 2 + i * np.pi / 4
    R_ = SR if i % 2 == 0 else SR * .80
    v0.append([R_ * np.cos(a_), SY + R_ * np.sin(a_), CZ])
    a_ += np.pi / 8
    v0.append([SR * .30 * np.cos(a_), SY + SR * .30 * np.sin(a_), CZ])
v0 = np.array(v0)
V = np.concatenate([v0, [[0, SY, CZ + .20], [0, SY, CZ - .20]]])
F = [[16, i, (i + 1) % 16] for i in range(16)] + [[17, (i + 1) % 16, i] for i in range(16)]
far = np.linalg.norm(V[:, :2] - [0, SY], axis=1) / SR
add(V, F, mix(np.ones(3), GLOW, np.clip(far, 0, 1)), 1, times=5)
v, f = sphere((0, SY, CZ), .34, 12, 8)
add(v, f, LIGHT, 1, times=4)
for i in range(70):                                          # a thin halo of dust around it
    d = rng.normal(size=3)
    d /= np.linalg.norm(d)
    q = np.array([0, SY, CZ]) + d * [1, .9, 1] * SR * (.45 + .55 * rng.random() ** .6)
    s_ = .030 + .03 * rng.random()
    t_ = np.array([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]) * s_
    add(q + t_, [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]], GLOW, 1)

if __name__ == "__main__":
    top = max(v.max(0)[1] for m in T for v in m.v)
    k = 40.0 / top
    bpy = new_scene()
    tot = 0
    for i in range(NT):
        for m in (T[i], L[i]):
            m.v = [v * k for v in m.v]
        ob = make_object(bpy, f"tier_{i}", T[i])
        tot += T[i].n
        if L[i].n:
            la = make_object(bpy, f"tier_{i}_lanterns", L[i])
            la.parent = ob
            tot += L[i].n
    print("castle:", tot, "verts, scaled by", round(k, 4))
    export(bpy, "castle.glb", False)
