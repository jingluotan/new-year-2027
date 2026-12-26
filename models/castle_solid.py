"""The castle of act 3: surfaces on which the film places its dots, and the dark body behind them.
Tiled roofs, brackets, round columns, lattice windows, balustrades; the light is calculated once by Cycles and stored per vertex.
Run: blender -b --factory-startup -P models/castle_solid.py [-- fast]
     node tools/pack-model.js .local/castle-raw.glb public/models/castle.glb
       (fast: few light samples; pack: keep the light of the last run)

Vertex data of the GLB: POSITION; COLOR_0 = the colour it shows in the finished light, sqrt(light / 3), material in alpha (number * 32 + 16).
"""
import json
import os
import struct
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import srgb, mix, smooth, sphere, tube, OUT, new_scene

FAST = "fast" in sys.argv
rng = np.random.default_rng(40)
STONE_, WOOD_, TILE_, GOLD_, PANE_, SILK_ = range(6)

GOLD, PALEGOLD = srgb("e8b45c"), srgb("ffd792")
TILE, RIDGE = srgb("35465a"), srgb("2b3848")
RED, DEEP = srgb("b8301c"), srgb("6e1a12")
STONE, PALE, SHAFT = srgb("a9a196"), srgb("cfc6b8"), srgb("77787f")
JADE, INK = srgb("2f7a68"), srgb("274a72")
WINDOW, SILK = srgb("ffb052"), srgb("ff3a16")
LIFT = np.array([0, 1.0, 0])

NT = 7
parts = {(i, k): [] for i in range(NT) for k in ("", "_lanterns")}
lamps = []                                                 # hidden lights, only for the calculation
cur = 0


def add(v, f, c, mat, smooth_=False, glow=0.0, where=""):
    """f: triangles or quads. Flat parts get their own corners, smooth ones share them. glow: light it gives itself."""
    v, f = np.asarray(v, float), np.asarray(f, int)
    c = np.broadcast_to(np.asarray(c, float), (len(v), 3))
    g = np.broadcast_to(np.asarray(glow, float), (len(v),))
    k = f.shape[1]
    tri = f if k == 3 else np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    if smooth_:
        n = np.zeros_like(v)
        fn = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
        for j in range(3):
            np.add.at(n, tri[:, j], fn)
    else:
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) if k == 3 else np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]])
        n = np.repeat(fn, k, 0)
        v, c, g = v[f].reshape(-1, 3), c[f].reshape(-1, 3), g[f].reshape(-1)
        q = np.arange(len(f) * k).reshape(-1, k)
        tri = q if k == 3 else np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    parts[cur, where].append((v, n, c, g, np.full(len(v), mat), tri))


# ---------------------------------------------------------------- solids
def boxes(P, Q, w, h, c, mat, glow=0.0, step=None, up=LIFT, where=""):
    """Beams from P to Q, w wide and h high, centred on the line."""
    P, Q = np.atleast_2d(np.asarray(P, float)), np.atleast_2d(np.asarray(Q, float))
    d = Q - P
    L = np.linalg.norm(d, axis=1, keepdims=True)
    d = d / np.maximum(L, 1e-9)
    u = np.where(np.abs(d @ up)[:, None] > .95, [[0, 0, 1.0]], up[None])
    s = np.cross(d, u)
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    t = np.cross(s, d)
    m = 1 if step is None else max(1, int(np.ceil(L.max() / step)))
    ring = np.stack([-s * w / 2 - t * h / 2, s * w / 2 - t * h / 2, s * w / 2 + t * h / 2, -s * w / 2 + t * h / 2], 1)
    k = np.linspace(0, 1, m + 1)
    V = (P[:, None, None] + (Q - P)[:, None, None] * k[None, :, None, None] + ring[:, None]).reshape(-1, 3)
    f = [[3, 2, 1, 0], [m * 4, m * 4 + 1, m * 4 + 2, m * 4 + 3]]
    for i in range(m):
        for j in range(4):
            a, b = i * 4 + j, i * 4 + (j + 1) % 4
            f.append([a, b, b + 4, a + 4])
    f = np.array(f)[:, ::-1]
    n = len(P)
    F = (f[None] + 4 * (m + 1) * np.arange(n)[:, None, None]).reshape(-1, 4)
    cc = np.asarray(c, float)
    if cc.ndim == 2:
        cc = np.repeat(cc, 4 * (m + 1), 0)
    # outward check on one face
    a, b, e = V[F[2, 0]], V[F[2, 1]], V[F[2, 2]]
    if np.cross(b - a, e - a) @ (V[F[2]].mean(0) - (P[0] + Q[0]) / 2) < 0:
        F = F[:, ::-1]
    add(V, F, cc, mat, False, glow, where)


def rods(P, Q, r0, r1, n, c, mat, m=4, glow=0.0, where=""):
    """Round shafts, smooth."""
    P, Q = np.atleast_2d(np.asarray(P, float)), np.atleast_2d(np.asarray(Q, float))
    d = (Q - P) / np.linalg.norm(Q - P, axis=1, keepdims=True)
    h = np.where(np.abs(d[:, 1:2]) > .9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    u = np.cross(d, h)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(d, u)
    a = np.arange(n) / n * 2 * np.pi
    ring = u[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None]
    k = np.linspace(0, 1, m + 1)
    r = r0 + (r1 - r0) * k
    V = (P[:, None, None] + (Q - P)[:, None, None] * k[None, :, None, None] + ring[:, None] * r[None, :, None, None]).reshape(-1, 3)
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m) for j in range(n)]
    F = (np.array(f)[None] + n * (m + 1) * np.arange(len(P))[:, None, None]).reshape(-1, 4)
    add(V, F, c, mat, True, glow, where)


def pipe(path, r, c, mat, sides=6, closed=False, glow=0.0):
    v, f = tube(path, r, sides, closed)
    add(v, f, c, mat, True, glow)


def grid(a, b, c, d, col, mat, cell=.55, glow=0.0):
    """Flat panel with corners a b c d (counter-clockwise from the front), divided so that light can fall off across it."""
    a, b, c, d = (np.asarray(q, float) for q in (a, b, c, d))
    m = max(1, int(np.ceil(max(np.linalg.norm(b - a), np.linalg.norm(c - d)) / cell)))
    n = max(1, int(np.ceil(max(np.linalg.norm(d - a), np.linalg.norm(c - b)) / cell)))
    U, S = np.meshgrid(np.linspace(0, 1, m + 1), np.linspace(0, 1, n + 1), indexing="ij")
    U, S = U.ravel()[:, None], S.ravel()[:, None]
    V = (a * (1 - U) + b * U) * (1 - S) + (d * (1 - U) + c * U) * S
    f = [[i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1] for i in range(m) for j in range(n)]
    add(V, f, col, mat, True, glow)


# ---------------------------------------------------------------- plans, as in castle.py
def rect(cx, cz, hw, hd):
    return np.array([[cx - hw, cz + hd], [cx + hw, cz + hd], [cx + hw, cz - hd], [cx - hw, cz - hd]], float)


def ngon(cx, cz, r, n):
    a = np.pi / 2 + np.pi / n - np.arange(n) * 2 * np.pi / n
    a = np.pi - a
    p = np.stack([cx + r * np.cos(a), cz + r * np.sin(a)], 1)
    q = p - [cx, cz]
    return p if (q[0, 0] * q[1, 1] - q[0, 1] * q[1, 0]) < 0 else p[::-1]


def at(p, y):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], np.broadcast_to(y, p.shape[:-1]), p[..., 1]], -1)


def scale(p, k):
    c = p.mean(0)
    return c + (p - c) * k


def grow(p, d):
    """Every side moves out by the same distance."""
    n = len(p)
    out = []
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        n0, n1 = outward(a, b), outward(b, c)
        m = n0 + n1
        out.append(b + m * d / (m @ n0))
    return np.array(out)


def outward(a, b):
    d = (b - a) / np.linalg.norm(b - a)
    return np.array([-d[1], d[0]])


def sides(p):
    """Each side with its direction and outward normal; sides that nobody on the lake can see are marked."""
    n = len(p)
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        o = outward(a, b)
        yield i, a, b, o, o[1] > -.3


# ---------------------------------------------------------------- walls and what is on them
def walls(p, y0, y1, top=None, c=STONE, mat=STONE_, trim=True, cell=.55):
    q = p if top is None else top
    n = len(p)
    for i, a, b, o, seen in sides(p):
        j = (i + 1) % n
        grid(at(a, y0), at(b, y0), at(q[j], y1), at(q[i], y1), c, mat, cell if seen else 2.5)
    if trim:                                               # a fine gold line under the top, no outline at the corners
        i, j = np.arange(n), (np.arange(n) + 1) % n
        boxes(at(grow(q, .06), y1 - .06)[i], at(grow(q, .06), y1 - .06)[j], .10, .10, GOLD, GOLD_, .22, 2.0)


def plinth(p, y0, y1, out=.28):
    """Stone base with a foot and a cornice."""
    e = grow(p, out)
    n = len(p)
    i, j = np.arange(n), (np.arange(n) + 1) % n
    walls(p, y0, y1, c=STONE, trim=False)
    h = min(.22, (y1 - y0) / 3)
    for y, w in ((y0 + h / 2, out * 2), (y1 - h / 2, out * 2)):
        boxes(at(p, y)[i], at(p, y)[j], w, h, PALE, STONE_, 0, .8)
    lid = at(np.concatenate([p.mean(0)[None], p]), y1)
    add(lid, [[0, k + 1, (k + 1) % n + 1] for k in range(n)], STONE, STONE_)
    glowline(e, y0 + .05, .35)


def glowline(p, y, out=.4, power=1.0, faces=None):
    """Hidden lamps on the ground around a wall, shining up and back at it."""
    for i, a, b, o, seen in sides(p):
        if seen and (faces is None or i in faces):
            c0, c1 = a + o * out, b + o * out
            d = (b - a) / np.linalg.norm(b - a)
            c0, c1 = c0 + d * .3, c1 - d * .3
            lamps.append((np.array([*at(np.array([c0, c1]), y), *at(np.array([c1 + o * .16, c0 + o * .16]), y + .02)]), power))


def lattice(l0, l1, y0, y1, o, bars=(3, 4), arch=False):
    """A lit paper window behind a fine wooden lattice."""
    o3 = np.array([o[0], 0, o[1]])
    w = np.linalg.norm(l1 - l0)
    tone = rng.uniform(.62, 1.12)
    warm = mix(WINDOW, srgb("ff8a30"), rng.uniform(0, .45))
    m, n = 3, 4
    U, S = np.meshgrid(np.linspace(0, 1, m + 1), np.linspace(0, 1, n + 1), indexing="ij")
    P = at(l0 + (l1 - l0) * U.ravel()[:, None], y0 + (y1 - y0) * S.ravel())
    light = tone * (.62 + .55 * np.exp(-((U.ravel() - .5) / .42) ** 2 - ((S.ravel() - .42) / .45) ** 2))
    f = [[i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1] for i in range(m) for j in range(n)]
    add(P, f, warm, PANE_, True, light)
    F = P[[0, m * (n + 1), m * (n + 1) + n, n]] + o3 * .05
    boxes(F, np.roll(F, -1, 0), .11, .10, DEEP * 1.4, WOOD_)
    q = o3 * .03
    nx = max(1, int(round(w / .34)))
    s = np.linspace(0, 1, nx + 1)[1:-1, None]
    if len(s):
        B = l0 + (l1 - l0) * s
        boxes(at(B, y0) + q, at(B, y1) + q, .045, .045, DEEP, WOOD_)
    for k in ((.30, .70) if y1 - y0 < 1.6 else (.22, .30, .74, .82)):
        a, b = at(l0, y0 + (y1 - y0) * k) + q, at(l1, y0 + (y1 - y0) * k) + q
        boxes(a, b, .045, .045, DEEP, WOOD_)


def bays(p, y0, y1, gap, r=.15, wall=.55, windows=True, sill=.24, faces=None, cap=True):
    """A storey: round columns in front, lit lattice between them, a painted beam and brackets above."""
    n = len(p)
    inner = grow(p, -wall)
    head = y1 - .42
    for i, a, b, o, seen in sides(p):
        L = np.linalg.norm(b - a)
        d = (b - a) / L
        k = max(int(round(L / gap)), 1)
        s = np.linspace(0, 1, k + 1)[:, None]
        B = a * (1 - s) + b * s
        o3 = np.array([o[0], 0, o[1]])
        if not seen:
            grid(at(inner[i], y0), at(inner[(i + 1) % n], y0), at(inner[(i + 1) % n], y1), at(inner[i], y1), DEEP, WOOD_, 2.5)
            continue
        rods(at(B[:-1], y0), at(B[:-1], y1 - .1), r, r * .92, 10, RED, WOOD_)
        rods(at(B[:-1], y0), at(B[:-1], y0 + .16), r * 1.55, r * 1.45, 10, PALE, STONE_, 1)
        rods(at(B[:-1], head - .16), at(B[:-1], head - .04), r * 1.18, r * 1.18, 10, GOLD, GOLD_, 1, .18)
        # wall behind the columns
        wa, wb = inner[i], inner[(i + 1) % n]
        grid(at(wa, y0), at(wb, y0), at(wb, y1), at(wa, y1), DEEP, WOOD_)
        if windows and (faces is None or i in faces):
            W = np.linalg.norm(wb - wa)
            bw = W / k
            for q in range(k):
                c0 = wa + d * (bw * q + r + .06) + o * .04
                c1 = wa + d * (bw * (q + 1) - r - .06) + o * .04
                ww = np.linalg.norm(c1 - c0)
                if ww < .35:
                    continue
                m = max(1, int(round(ww / .95)))
                for z in range(m):
                    lattice(c0 + (c1 - c0) * (z / m) + d * .03, c0 + (c1 - c0) * ((z + 1) / m) - d * .03, y0 + (y1 - y0) * sill, head - .18, o)
        # painted beam: jade and blue fields between gold lines
        pa, pb = at(a, head + .13), at(b, head + .13)
        boxes(pa, pb, .20, .30, INK * .8, WOOD_, 0, .8)
        t = np.linspace(0, 1, 2 * k + 1)[:, None]
        m0, m1 = pa * (1 - t[:-1]) + pb * t[:-1], pa * (1 - t[1:]) + pb * t[1:]
        e = (m1 - m0) * .12
        boxes(m0 + e + o3 * .09, m1 - e + o3 * .09, .06, .17, JADE, WOOD_)
        boxes(np.stack([pa, pa]) + [[0, .17, 0], [0, -.17, 0]] + o3 * .06, np.stack([pb, pb]) + [[0, .17, 0], [0, -.17, 0]] + o3 * .06, .14, .045, GOLD, GOLD_, .20, 1.5)
        # brackets carry the eave
        if cap:
            m = max(2, int(round(L / .62)))
            t = ((np.arange(m) + .5) / m)[:, None]
            C = at(a * (1 - t) + b * t, 0)
            for q, (w, y, out) in enumerate(((.20, .30, .10), (.34, .42, .26), (.50, .54, .42))):
                boxes(C + LIFT * (head + y) - o3 * .1, C + LIFT * (head + y) + o3 * out, w, .10, (JADE, INK, RED)[q], WOOD_)


def arch_window(cx, y, cz, nx, nz, w, h):
    o = np.array([nx, 0, nz], float) / np.hypot(nx, nz)
    d = np.array([o[2], 0, -o[0]])
    if o[2] < -.3:
        return
    a = np.linspace(0, np.pi, 11)
    P = [np.array([w / 2, 0]), *[np.array([w / 2 * np.cos(k), h - w / 2 + w / 2 * np.sin(k)]) for k in a], np.array([-w / 2, 0])]
    c0 = np.array([cx, y, cz])
    P = np.array([c0 + o * .05 + d * q[0] + LIFT * q[1] for q in P])
    v = np.concatenate([P.mean(0, keepdims=True), P])
    f = np.array([[0, i + 1, (i + 1) % len(P) + 1] for i in range(len(P))])
    nn = np.cross(v[f[2, 1]] - v[f[2, 0]], v[f[2, 2]] - v[f[2, 0]])
    tone = rng.uniform(.75, 1.05)
    add(v, f if nn @ o > 0 else f[:, ::-1], WINDOW, PANE_, True, np.concatenate([[1.15], np.full(len(P), .7)]) * tone)
    pipe(P + o * .03, .075, PALE, STONE_)
    boxes(P[0] - LIFT * .06 + d * .14 + o * .05, P[-1] - LIFT * .06 - d * .14 + o * .05, .30, .13, PALE, STONE_)
    boxes(c0 + o * .09, c0 + o * .09 + LIFT * (h - .05), .05, .05, DEEP, WOOD_)
    for k in (.35, .62):
        boxes(c0 + o * .09 + d * w * .47 + LIFT * h * k, c0 + o * .09 - d * w * .47 + LIFT * h * k, .045, .045, DEEP, WOOD_)


# ---------------------------------------------------------------- roofs
def roof(e, t, ye, yt, lift=.5, over=1.0, power=1.75, flare=.05, r=.13, tile=.40):
    """Curved tiled roof between the eave polygon e and the ridge polygon t, corners turned up. over: how far it stands out from the wall."""
    n = len(e)
    e2 = e.mean(0) + (e - e.mean(0)) * (1 + flare)
    big = np.linalg.norm(t[0] - t[2]) > .6

    def surf(i, u, s, dy=0.0):
        j = (i + 1) % n
        u, s = np.asarray(u, float), np.asarray(s, float)
        k = np.abs(2 * u - 1) ** 5
        a = t[i] * (1 - u[..., None]) + t[j] * u[..., None]
        b0 = e[i] * (1 - u[..., None]) + e[j] * u[..., None]
        b1 = e2[i] * (1 - u[..., None]) + e2[j] * u[..., None]
        b = b0 * (1 - k[..., None]) + b1 * k[..., None]
        p = a * (1 - s[..., None]) + b * s[..., None]
        y = ye + (yt - ye) * (1 - s) ** power + lift * k * s ** 3 + dy
        return np.stack([p[..., 0], y, p[..., 1]], -1)

    for i, a, b, o, seen in sides(e):
        L = np.linalg.norm(b - a)
        o3 = np.array([o[0], 0, o[1]])
        d3 = np.array([b[0] - a[0], 0, b[1] - a[1]]) / L
        m, ns = max(8, int(L / .8)) if seen else 6, 7
        U, S = np.meshgrid(np.linspace(0, 1, m + 1), np.linspace(0, 1, ns + 1), indexing="ij")
        f = np.array([[x * (ns + 1) + y, (x + 1) * (ns + 1) + y, (x + 1) * (ns + 1) + y + 1, x * (ns + 1) + y + 1] for x in range(m) for y in range(ns)])
        V = surf(i, U, S).reshape(-1, 3)
        nn = np.cross(V[f[:, 2]] - V[f[:, 0]], V[f[:, 3]] - V[f[:, 1]]).sum(0)
        add(V, f if nn[1] > 0 else f[:, ::-1], TILE * .8, TILE_, True)
        if not seen:
            continue
        # rows of round tiles; each row is straight down the slope, so rows end at the hips
        k = max(int(round(L / tile)), 4)
        rows = []
        for x in (np.arange(k) + .5) / k:
            # start where the row meets the hip: ridge length / eave length
            te = np.linalg.norm(t[(i + 1) % n] - t[i]) / L
            q = abs(2 * x - 1)
            s0 = 0.0 if q <= te else (q - te) / max(1 - te, 1e-6)
            if s0 > .93:
                continue
            s = np.linspace(s0, 1.0, 6)
            half = te + (1 - te) * s
            u = .5 + (x - .5) / np.maximum(half, 1e-3)
            rows.append(surf(i, np.clip(u, 0, 1), s))
        A = np.array(rows)                                 # (rows, 6, 3)
        g = np.gradient(A, axis=1)
        g /= np.maximum(np.linalg.norm(g, axis=2, keepdims=True), 1e-9)
        up = np.cross(d3[None, None], g)
        up *= np.sign(up[..., 1:2] + 1e-9)
        ang = np.linspace(0, np.pi, 5)
        w = .105
        R = A[:, :, None] + d3 * (np.cos(ang) * w)[None, None, :, None] + up[:, :, None] * (np.sin(ang) * w * 1.15)[None, None, :, None]
        V = R.reshape(-1, 3)
        f = np.array([[p * 5 + q, p * 5 + q + 1, p * 5 + q + 6, p * 5 + q + 5] for p in range(5) for q in range(4)])
        F = (f[None] + 30 * np.arange(len(A))[:, None, None]).reshape(-1, 4)
        x0 = V[F[1]]
        if np.cross(x0[2] - x0[0], x0[3] - x0[1])[1] < 0:
            F = F[:, ::-1]
        shade = rng.uniform(.8, 1.2, len(A)).repeat(30)[:, None]
        add(V, F, TILE * shade, TILE_, True)
        # tile ends: a row of small gilded discs
        E = A[:, -1] + up[:, -1] * .03 + o3 * .015
        a8 = np.arange(8) / 8 * 2 * np.pi
        D = np.concatenate([E[:, None], E[:, None] + (d3[None] * np.cos(a8)[:, None] + LIFT[None] * np.sin(a8)[:, None])[None] * .105], 1).reshape(-1, 3)
        f = np.array([[0, q + 1, (q + 1) % 8 + 1] for q in range(8)])
        F = (f[None] + 9 * np.arange(len(E))[:, None, None]).reshape(-1, 3)
        if np.cross(D[1] - D[0], D[2] - D[0]) @ o3 < 0:
            F = F[:, ::-1]
        add(D, F, GOLD * .8, GOLD_, True, .10)
        # eave board with a fine gold line, then the soffit with rafters
        ed = surf(i, np.linspace(0, 1, 25), np.ones(25))
        boxes(ed[:-1] - LIFT * .10, ed[1:] - LIFT * .10, .12, .13, DEEP, WOOD_)
        boxes(ed[:-1] - LIFT * .055 + o3 * .05, ed[1:] - LIFT * .055 + o3 * .05, .055, .055, PALEGOLD, GOLD_, .60)
        depth = min((over + .15) / max(np.linalg.norm(e.mean(0) - (a + b) / 2), .1), .8)
        ub = np.linspace(0, 1, m + 1)
        out = surf(i, ub, np.ones(m + 1)) - LIFT * .15
        cen = at(e.mean(0), 0)
        inn = out + (cen - out) * [1, 0, 1] * depth
        inn[:, 1] = ye + .16
        V = np.stack([out, (out + inn) / 2, inn], 1).reshape(-1, 3)
        f = np.array([[x * 3 + y, x * 3 + y + 1, x * 3 + y + 4, x * 3 + y + 3] for x in range(m) for y in range(2)])
        nn = np.cross(V[f[:, 2]] - V[f[:, 0]], V[f[:, 3]] - V[f[:, 1]]).sum(0)
        add(V, f if nn[1] < 0 else f[:, ::-1], RED * .55, WOOD_, True)
        k = max(int(round(L / .46)), 3)
        ub = (np.arange(k) + .5) / k
        ra = surf(i, ub, np.ones(k)) - LIFT * .20 - o3 * .08
        rb = ra + (cen - ra) * [1, 0, 1] * depth
        rb[:, 1] = ye + .08
        boxes(ra, rb, .12, .12, RED * .8, WOOD_)
        boxes(ra + o3 * .015, ra - o3 * .10, .13, .13, JADE * 1.3, WOOD_)
    # hips with small guardians, and a curl at the end
    for i in range(n):
        if e[i][1] < e.mean(0)[1] - .1 and n == 4 and not big:
            pass
        hip = surf(i, np.zeros(12), np.linspace(0, 1, 12)) + LIFT * .10
        g = hip[-1] - hip[-2]
        g /= np.linalg.norm(g)
        flat = g * [1, 0, 1]
        curl = np.array([hip[-1] + flat * .30 + LIFT * .12, hip[-1] + flat * .52 + LIFT * .34, hip[-1] + flat * .56 + LIFT * .60])
        path = np.concatenate([hip, curl])
        pipe(path, np.concatenate([np.full(12, r), [r * .95, r * .75, r * .25]]), RIDGE, TILE_, 6)
        pipe(path + LIFT * r * .92, np.concatenate([np.full(12, .042), [.042, .036, .015]]), PALEGOLD, GOLD_, 5, glow=.60)
        ln = np.linalg.norm(hip[-1] - hip[0])
        for q in range(min(4, int(ln / .9))):
            c = hip[-1] - (hip[-1] - hip[-4]) / np.linalg.norm(hip[-1] - hip[-4]) * (.15 + .40 * q)
            v, f = sphere(c + LIFT * (r + .12), (.075, .13, .075), 6, 5)
            add(v, f, GOLD, GOLD_, True, .16)
    if big:                                                # ridge or flat rim on top
        tt = at(t, yt)
        for i in range(n):
            a, b = tt[i], tt[(i + 1) % n]
            if np.linalg.norm(b - a) < .5:
                continue
            boxes(a + LIFT * .14, b + LIFT * .14, .26, .34, RIDGE, TILE_, 0, .8)
            boxes(a + LIFT * .34, b + LIFT * .34, .12, .07, PALEGOLD, GOLD_, .60, 1.5)
        w, d = np.ptp(t[:, 0]), np.ptp(t[:, 1])
        if min(w, d) < 1.0:                                # a long ridge ends in two horns that turn inwards
            ax = np.array([1.0, 0, 0]) if w > d else np.array([0, 0, 1.0])
            c = at(t.mean(0), yt + .3)
            for sg in (1, -1):
                p0 = c + ax * sg * max(w, d) / 2
                P = np.array([p0 - ax * sg * .3, p0 + ax * sg * .12 + LIFT * .12, p0 + ax * sg * .22 + LIFT * .42, p0 + ax * sg * .05 + LIFT * .74, p0 - ax * sg * .18 + LIFT * .80])
                pipe(P, [.17, .19, .16, .10, .03], GOLD * .9, GOLD_, 7, glow=.20)
    return [surf(i, np.array(0.0), np.array(1.0)) for i in range(n)]


def spire(x, y, z, h, r):
    k = np.linspace(0, 1, 25)
    prof = r * (1 - k) ** .8 * (1 + .45 * np.sin(k * np.pi * 5)) + .03
    v, f = tube(np.stack([np.full(25, x), y + h * k, np.full(25, z)], 1), prof, 10)
    add(v, f, GOLD, GOLD_, True, .30)


def lantern(p, s=1.0, drop=.45):
    p = np.asarray(p, float)
    c = p - LIFT * (drop + .46) * s
    v, f = sphere(c, (.40 * s, .42 * s, .40 * s), 16, 10)
    h = (v[:, 1] - c[1]) / (.42 * s)
    light = 1.0 + .75 * np.exp(-((h + .15) / .45) ** 2)
    add(v, f, mix(SILK, srgb("ff7a30"), np.exp(-((h + .15) / .40) ** 2) * .55), SILK_, True, light, "_lanterns")
    for sg in (1, -1):
        rods(c + LIFT * sg * .36 * s, c + LIFT * sg * .46 * s, .20 * s, .17 * s, 10, GOLD, GOLD_, 1, .5, "_lanterns")
    rods(p, c + LIFT * .44 * s, .022, .022, 5, GOLD, GOLD_, 1, .1, "_lanterns")
    rods(c - LIFT * .46 * s, c - LIFT * .98 * s, .035 * s, .075 * s, 6, RED, WOOD_, 2, .25, "_lanterns")


def hang(corners, s=1.0, which=None):
    for i, c in enumerate(corners):
        if which is None or i in which:
            lantern(c - LIFT * .16, s)


def rail(P, h=.75, step=1.3, closed=True, c=PALE):
    """Stone balustrade: posts with round heads, panels between them."""
    P = np.asarray(P, float)
    Q = np.roll(P, -1, 0) if closed else P[1:]
    P0 = P if closed else P[:-1]
    mid = P.mean(0) if closed else np.array([0, 0, -2.0])
    for a, b in zip(P0, Q):
        L = np.linalg.norm(b - a)
        o = np.array([b[2] - a[2], 0, a[0] - b[0]]) / max(np.hypot(b[2] - a[2], a[0] - b[0]), 1e-9)
        o = o if o @ ((a + b) / 2 - mid) > 0 else -o
        if o[2] > -.2 and L > .5:                          # a strip of light along its outer foot
            lamps.append((np.array([a + o * .14, b + o * .14, b + o * .22, a + o * .22]) + LIFT * .03, .40))
        k = max(int(L / step), 1)
        s = np.linspace(0, 1, k + 1)[:, None]
        B = a * (1 - s) + b * s
        boxes(B, B + LIFT * h, .16, .16, c, STONE_)
        for q in B:
            v, f = sphere(q + LIFT * (h + .10), .10, 7, 5)
            add(v, f, c, STONE_, True)
        boxes(B[:-1] + LIFT * h * .86, B[1:] + LIFT * h * .86, .10, .10, c, STONE_)
        boxes(B[:-1] + LIFT * h * .30, B[1:] + LIFT * h * .30, .07, h * .46, c * .8, STONE_)


def pavilion(p, y0, y1, over, top, lift=.5, col=1.8, lan=1.0, which=None, r=.14):
    bays(p, y0, y1, col, r)
    k = roof(grow(p, over), scale(p, top[0]), y1 - .05, y1 + top[1], lift, over)
    glowline(grow(p, -.1), y0 + .06, .25, .8)
    hang(k, lan, which)
    return k


def bridge(a, b, y, w, rise, thick=.5, arch=3.0):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * w / 2
    N = 20
    s = np.linspace(0, 1, N + 1)
    tops, unds = [], []
    for sg in (1, -1):
        base = a + n * sg + s[:, None] * d
        top = at(base, y + rise * np.sin(np.pi * s))
        und = at(base, y - thick - arch * (1 - np.sin(np.pi * s) ** .6))
        tops.append(top)
        unds.append(und)
        mid = (top + und) / 2
        V = np.stack([und, mid, top], 1).reshape(-1, 3)
        f = np.array([[i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1] for i in range(N) for j in range(2)])
        nn = np.cross(V[f[:, 2]] - V[f[:, 0]], V[f[:, 3]] - V[f[:, 1]]).sum(0)
        o = np.array([n[0], 0, n[1]]) * sg
        add(V, f if nn @ o > 0 else f[:, ::-1], SHAFT, STONE_, True)
        if o[2] > -.3:
            oo = o / np.linalg.norm(o)
            pipe(und + oo * .05, .12, PALE, STONE_)
            pipe(top + oo * .06, .05, PALEGOLD, GOLD_, 5, glow=.5)
        rail(top[::2], .62, .8, closed=False)
    for T, up in ((tops, 1), (unds, -1)):
        V = np.stack([T[0], T[1]], 1).reshape(-1, 3)
        f = np.array([[i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2] for i in range(N)])
        nn = np.cross(V[f[:, 2]] - V[f[:, 0]], V[f[:, 3]] - V[f[:, 1]]).sum(0)
        add(V, f if nn[1] * up > 0 else f[:, ::-1], STONE, STONE_, True)
    m = at(np.array([a + d * .28, a + d * .72, a + d * .72 + n * .5, a + d * .28 + n * .5]), y - thick - arch * .45)
    lamps.append((m, .5))


def gable(z, y, w, h, back, lit=.55):
    """A curved gable on the front of a roof, with a round window."""
    s = np.linspace(-1, 1, 33)
    P = np.stack([s * w, y + h * (1 - np.abs(s)) ** 1.5 + .28 * np.abs(s) ** 6, np.full(33, z)], 1)
    B = P + [0, .1, back]
    k = np.linspace(0, 1, 5)
    V = (P[:, None] * (1 - k)[None, :, None] + B[:, None] * k[None, :, None]).reshape(-1, 3) + LIFT * .05
    f = np.array([[i * 5 + j, (i + 1) * 5 + j, (i + 1) * 5 + j + 1, i * 5 + j + 1] for i in range(32) for j in range(4)])
    nn = np.cross(V[f[:, 2]] - V[f[:, 0]], V[f[:, 3]] - V[f[:, 1]]).sum(0)
    add(V, f if nn[1] > 0 else f[:, ::-1], TILE * .8, TILE_, True)
    for i in range(1, 32):
        pipe(np.stack([P[i], B[i]]) + LIFT * .08, .085, TILE, TILE_, 6)
    base = P * [1, 0, 1] + LIFT * (y - .1)
    F = np.stack([base, (base + P) / 2, P], 1).reshape(-1, 3) - [0, 0, .28]
    f = np.array([[i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1] for i in range(32) for j in range(2)])
    add(F, f, DEEP * 1.3, WOOD_, True)
    pipe(P - LIFT * .12, .12, DEEP, WOOD_)
    pipe(P + LIFT * .04 + [0, 0, .08], .055, PALEGOLD, GOLD_, 5, glow=.60)
    pipe(P * [.80, 1, 1] + [0, -.42, -.18], .04, GOLD, GOLD_, 5, glow=.25)
    c, R = np.array([0, y + h * .30, z - .22]), h * .17
    a = np.arange(24) / 24 * 2 * np.pi
    C = c + np.stack([np.cos(a), np.sin(a), 0 * a], 1) * R
    add(np.concatenate([c[None], C]), [[0, i + 1, (i + 1) % 24 + 1] for i in range(24)], WINDOW, PANE_, True, np.concatenate([[1.1], np.full(24, .7)]))
    pipe(C + [0, 0, .04], .06, GOLD, GOLD_, 6, True, .3)
    for q in range(4):
        d = np.array([np.cos(q * np.pi / 4), np.sin(q * np.pi / 4), 0]) * R
        boxes(c - d + [0, 0, .04], c + d + [0, 0, .04], .04, .04, DEEP, WOOD_)
    boxes([0, y + h + .16, z + .05], [0, y + h + .16, z + back], .26, .30, RIDGE, TILE_)
    spire(0, y + h + .25, z - .1, .9, .14)
    lamps.append((np.array([[-w * .5, y - .02, z + .10], [w * .5, y - .02, z + .10], [w * .5, y, z + .24], [-w * .5, y, z + .24]]), .5))


def tower(x, z, r, y0, y1, n, pav, eave, peak, sp, lan=1.1):
    p = ngon(x, z, r, n) if n != 4 else rect(x, z, r * .75, r * .75)
    q = scale(p, .88)
    plinth(grow(p, .12), y0, y0 + .7, .12)
    walls(p, y0, y1 - 1.0, top=q, c=SHAFT)
    glowline(p, y0 + .75, .30, 1.4)
    for f in (.35, .68):                                   # string courses divide the shaft
        t = p + (q - p) * f
        i, j = np.arange(n), (np.arange(n) + 1) % n
        yy = y0 + (y1 - 1 - y0) * f
        boxes(at(t, yy)[i], at(t, yy)[j], .22, .16, PALE, STONE_, 0, 1.0)
    b = scale(p, 1.10)
    walls(q, y1 - 1.0, y1, top=b, c=PALE)
    add(at(np.concatenate([b.mean(0)[None], b]), y1), [[0, k + 1, (k + 1) % n + 1] for k in range(n)], STONE, STONE_)
    for k in range(6 * n):                                 # corbels
        i = k // 6
        u = (k % 6 + .5) / 6
        a0, a1 = q[i] * (1 - u) + q[(i + 1) % n] * u, b[i] * (1 - u) + b[(i + 1) % n] * u
        if a1[1] > z - .2:
            boxes(at(a0, y1 - .9), at(a1, y1 - .1), .14, .20, PALE, STONE_)
    rail(at(b, y1), .66, .75)
    for f in (.44, .76):
        front = z + (r * np.cos(np.pi / n) if n != 4 else r * .75) * (1 - .12 * f * (y1 - y0) / (y1 - 1 - y0)) + .02
        arch_window(x, y0 + (y1 - y0) * f - .3, front, 0, 1, .75, 1.45)
    m = scale(p, .78)
    bays(m, y1, y1 + pav, r * .8, .11, .35, sill=.12)
    glowline(m, y1 + .06, .2, .8)
    k = roof(grow(m, eave), scale(p, .06), y1 + pav - .05, y1 + pav + peak, .50, eave)
    spire(x, y1 + pav + peak - .1, z, sp, .20)
    hang(k, lan, None if n < 6 else range(0, n, 2))


# ================================================================ tier 0: the stepped island
cur = 0
NST, H0, NA = 10, 4.0, 240
RX0, RX1, RZ0, RZ1 = 37.6, 31.6, 25.0, 19.0
ang = np.linspace(0, 2 * np.pi, NA + 1)[:-1]


def oval(k, y):
    rx, rz = RX0 + (RX1 - RX0) * k, RZ0 + (RZ1 - RZ0) * k
    c, s = np.cos(ang), np.sin(ang)
    q = (np.abs(c) ** 2.5 + np.abs(s) ** 2.5) ** (-1 / 2.5)
    return np.stack([rx * c * q, np.full(NA, y), rz * s * q], 1)


def band(lo, hi, c, mat=STONE_, glow=0.0):
    i = np.arange(NA)
    j = (i + 1) % NA
    keep = oval(0, 0)[:, 2] > -8
    f = np.stack([i, i + NA, j + NA, j], 1)[keep]
    add(np.concatenate([lo, hi]), f, c, mat, True, glow)


for i in range(NST):
    y0, y1 = H0 * i / NST, H0 * (i + 1) / NST
    lo, hi, nx = oval(i / NST, y0), oval(i / NST, y1), oval((i + 1) / NST, y1)
    lip = hi + (hi - oval((i + 1) / NST, y1)) * .14
    band(lo, hi - LIFT * .10, STONE * .85)
    band(hi - LIFT * .10, lip - LIFT * .09, STONE * .6)
    band(lip - LIFT * .09, lip, PALE)
    band(lip, nx, STONE * rng.uniform(.9, 1.05))
    # a hidden strip of light at the foot of every step
    a0, b0 = lo * [1.004, 1, 1.004] + LIFT * .03, lo * [1.009, 1, 1.009] + LIFT * .03
    for q in range(0, NA, 4):
        z = (q + 4) % NA
        if lo[q, 2] > -4:
            lamps.append((np.array([a0[q], a0[z], b0[z], b0[q]]), .16 + .10 * (i == 0)))
P = oval(1, H0)
add(np.concatenate([[[0, H0, 0]], P]), [[0, (i + 1) % NA + 1, i + 1] for i in range(NA)], STONE, STONE_)
g = np.linspace(0, 1, 9)
for a0 in range(0, NA, 3):                                  # terrace: rings, so that lamp light can fall on it
    b0 = (a0 + 3) % NA
    if P[a0, 2] < -6:
        continue
    A0, B0 = P[a0], P[b0]
    k = np.linspace(.55, 1, 9)[:, None]
    V = np.stack([[0, H0 + .01, 0] + (A0 - [0, H0, 0]) * k, [0, H0 + .01, 0] + (B0 - [0, H0, 0]) * k], 1).reshape(-1, 3)
    f = [[q * 2, q * 2 + 1, q * 2 + 3, q * 2 + 2] for q in range(8)]
    n = np.cross(V[f[0][2]] - V[f[0][0]], V[f[0][3]] - V[f[0][1]])
    add(V, f if n[1] > 0 else np.array(f)[:, ::-1], STONE, STONE_, True)
edge = P[P[:, 2] > 0]
edge = edge[np.argsort(edge[:, 0])]


def edge_z(x, k):
    q = oval(k, 0)
    q = q[q[:, 2] > 0]
    o = np.argsort(q[:, 0])
    return np.interp(x, q[o, 0], q[o, 2])


# balustrade along the terrace, open in front of the stair
for sg in (1, -1):
    xs = np.linspace(11.6, 30.2, 17)
    rail(np.array([[sg * x, H0, edge_z(x, 1) - .45] for x in xs]), .72, 1.3, closed=False)
# two stone ramps frame the great stair, a lamp at each foot
for sg in (1, -1):
    pts = []
    for xb, xt in ((13.6, 10.0), (15.0, 11.0)):
        pts.append((np.array([sg * xb, .25, edge_z(xb, 0) + .4]), np.array([sg * xt, H0 + .30, edge_z(xt, 1) + .1])))
    (b0, t0), (b1, t1) = pts
    q = [b0, b1, t1, t0] if sg > 0 else [b1, b0, t0, t1]
    grid(*q, PALE, STONE_, .6)
    for b, t in pts:
        lo = b * [1, 0, 1] - LIFT * .5
        s = [lo, b, t, t * [1, 0, 1]]
        V = np.array(s)
        n = np.cross(V[2] - V[0], V[3] - V[1])
        for w in ([0, 1, 2, 3], [3, 2, 1, 0]):
            add(V, [w], STONE, STONE_)
        boxes(b + LIFT * .05, t + LIFT * .05, .34, .16, PALE, STONE_, 0, .8)
        pipe(np.stack([b, t]) + LIFT * .15, .045, PALEGOLD, GOLD_, 5, glow=.5)
    for y, c in ((0, b0), (0, t0)):
        q = c + [0, -.28, .42]
        lamps.append((np.array([q - [.3, 0, 0], q + [.3, 0, 0], q + [.3, 0, .1], q + [-.3, 0, .1]]), .5))
        boxes(c - LIFT * .3, c + LIFT * 1.1, .5, .5, PALE, STONE_, 0, .4)
        v, f = sphere(c + LIFT * 1.42, .26, 12, 8)
        add(v, f, WINDOW, PANE_, True, 1.3)

# ================================================================ tier 1: gate, galleries, gate towers, corner turrets
cur = 1
Y1 = H0
for sg in (1, -1):
    for zz, front in ((9.5, True), (-9.5, False)):
        p = rect(sg * 19.0, zz, 8.3, 1.9)
        plinth(p, Y1, Y1 + .55, .15)
        bays(grow(p, -.15), Y1 + .55, Y1 + 3.85, 1.65, .14, .95, sill=.18, faces=[0 if front else 2])
        glowline(grow(p, -.5), Y1 + .62, .2, .8, [0])
        roof(grow(p, .95), rect(sg * 19.0, zz, 7.6, .12), Y1 + 3.8, Y1 + 5.6, .35, 1.0)
    p = rect(sg * 25.6, 0, 1.5, 7.4)
    plinth(p, Y1, Y1 + .55, .12)
    bays(p, Y1 + .55, Y1 + 3.6, 1.85, .13, .5, windows=False)
    roof(grow(p, .8), rect(sg * 25.6, 0, .12, 6.8), Y1 + 3.55, Y1 + 5.1, .3, .9)
    for zz in (9.5, -9.5):
        p = rect(sg * 28.6, zz, 1.45, 1.45)
        q = scale(p, .82)
        plinth(grow(p, .05), Y1, Y1 + .6, .1)
        walls(p, Y1, Y1 + 4.9, top=q, c=SHAFT)
        glowline(p, Y1 + .65, .25, 1.2)
        arch_window(sg * 28.6, Y1 + 2.0, zz + 1.36, 0, 1, .85, 1.7)
        k = roof(grow(q, 1.1), scale(p, .08), Y1 + 4.8, Y1 + 7.0, .45, 1.1)
        spire(sg * 28.6, Y1 + 6.9, zz, 1.3, .18)
        hang(k, .95)
    p = rect(sg * 8.9, 12.2, 1.75, 1.75)
    q = scale(p, .80)
    plinth(grow(p, .06), Y1, Y1 + .7, .14)
    walls(p, Y1, Y1 + 6.2, top=q, c=SHAFT)
    glowline(p, Y1 + .75, .28, 1.4)
    arch_window(sg * 8.9, Y1 + 1.5, 12.2 + 1.68, 0, 1, .95, 1.9)
    c, R = np.array([sg * 8.9, Y1 + 4.75, 12.2 + 1.50]), .46
    aa = np.arange(20) / 20 * 2 * np.pi
    C = c + np.stack([np.cos(aa), np.sin(aa), 0 * aa], 1) * R
    add(np.concatenate([c[None], C]), [[0, i + 1, (i + 1) % 20 + 1] for i in range(20)], WINDOW, PANE_, True, np.concatenate([[1.2], np.full(20, .8)]))
    pipe(C + [0, 0, .03], .08, PALE, STONE_, 6, True)
    k = roof(grow(q, 1.25), scale(p, .07), Y1 + 6.1, Y1 + 8.5, .55, 1.25)
    spire(sg * 8.9, Y1 + 8.4, 12.2, 1.4, .20)
    hang(k, 1.1)
for i in range(12):                                        # entrance stair
    y, z = Y1 + 2.9 * (i + 1) / 12, 15.2 - 3.8 * i / 12
    h = 2.9 / 12
    lamps.append((np.array([[-4.9, y - h + .02, z + .10], [4.9, y - h + .02, z + .10], [4.9, y - h + .02, z + .15], [-4.9, y - h + .02, z + .15]]), .22))
    grid([-5, y - h, z], [5, y - h, z], [5, y - .05, z], [-5, y - .05, z], STONE * .85, STONE_, .8)
    grid([-5, y, z + .05], [5, y, z + .05], [5, y, z - .32], [-5, y, z - .32], PALE, STONE_, .8)
    boxes([-5, y - .025, z + .02], [5, y - .025, z + .02], .08, .05, PALE, STONE_, 0, .8)
for sg in (1, -1):
    b, t = np.array([sg * 5.25, Y1 + .2, 15.6]), np.array([sg * 5.25, Y1 + 3.05, 11.4])
    boxes(b, t, .5, .5, PALE, STONE_, 0, .8)
    s = np.linspace(0, 1, 6)[:, None]
    rail(b * (1 - s) + t * s + LIFT * .2, .75, 1.0, closed=False)
    grid([sg * 5.0, Y1, 15.6], [sg * 5.0, Y1, 11.2], [sg * 5.0, Y1 + 3, 11.2], [sg * 5.0, Y1 + .1, 15.6], STONE, STONE_)
p = rect(0, 8.6, 5.4, 2.6)
plinth(p, Y1, Y1 + 2.9, .18)
for sg in (1, -1):
    rail(np.array([[sg * 5.3, Y1 + 2.9, 11.0], [sg * 5.3, Y1 + 2.9, 6.2]]), .7, .9, closed=False)
hall = rect(0, 8.7, 5.0, 2.3)
bays(hall, Y1 + 2.9, Y1 + 7.05, 2.5, .22, 1.9, windows=False)
glowline(rect(0, 8.0, 4.8, 1.0), Y1 + 2.98, .25, 1.2, [0])
z = 9.14                                                   # wall behind the columns of the gate
for sg in (1, -1):
    for q in range(3):
        a, b = np.array([sg * (1.95 + q * 1.0), z]), np.array([sg * (2.87 + q * 1.0), z])
        lattice(*((a, b) if sg > 0 else (b, a)), Y1 + 3.6, Y1 + 6.35, np.array([0, 1.0]))
s = np.linspace(0, np.pi, 15)                              # the great door stands open: light pours out
D = np.array([[1.35, 0], *[[1.35 * np.cos(k), 2.4 + .95 * np.sin(k)] for k in s], [-1.35, 0]])
DP = np.stack([D[:, 0], Y1 + 2.9 + D[:, 1], np.full(len(D), z)], 1)
add(np.concatenate([[[0, Y1 + 4.3, z]], DP]), [[0, i + 1, (i + 1) % len(DP) + 1] for i in range(len(DP))], srgb("ffb852"), PANE_, True, np.concatenate([[1.5], np.full(len(DP), .95)]))
pipe(DP + [0, 0, .06], .16, PALE, STONE_, 8)
pipe(np.stack([D[:, 0] * 1.22, Y1 + 2.9 + D[:, 1] * 1.08, np.full(len(D), z + .06)], 1), .06, PALEGOLD, GOLD_, 6, glow=.7)
for sg in (1, -1):                                         # door leaves
    grid([sg * 1.35, Y1 + 2.92, z + .1], [sg * 1.75, Y1 + 2.92, z + 1.0], [sg * 1.75, Y1 + 5.3, z + 1.0], [sg * 1.35, Y1 + 5.3, z + .1], RED, WOOD_, .4)
    grid([sg * 1.75, Y1 + 2.92, z + 1.0], [sg * 1.35, Y1 + 2.92, z + .1], [sg * 1.35, Y1 + 5.3, z + .1], [sg * 1.75, Y1 + 5.3, z + 1.0], RED, WOOD_, .4)
k = roof(grow(hall, 1.35), rect(0, 8.4, 3.0, .15), Y1 + 7.0, Y1 + 9.0, .55, 1.35)
hang(k, 1.15, (0, 1))
gable(12.35, Y1 + 7.25, 3.0, 1.9, -3.2)

# ================================================================ tier 2: great hall, wings, side pagodas
cur = 2
Y2 = Y1
hall = rect(0, 0, 5.6, 5.4)
p = rect(0, -.6, 11.6, 4.6)
plinth(p, Y2, Y2 + 5.2, .2)
rail(at(grow(p, .10), Y2 + 5.2), .75, 1.2)
q = scale(p, .94)
bays(q, Y2 + 5.2, Y2 + 8.5, 1.95, .17, .6, sill=.15)
glowline(q, Y2 + 5.26, .25, 1.0)
k = roof(grow(q, 2.3), scale(p, .84), Y2 + 8.4, Y2 + 10.4, .7, 2.3)
hang(k, 1.1)
q = scale(p, .82)
bays(q, Y2 + 10.4, Y2 + 12.25, 1.6, .13, .35, sill=.12)
k = roof(grow(q, 1.9), rect(0, -.6, 8.0, .4), Y2 + 12.15, Y2 + 14.6, .7, 1.9)
hang(k, 1.05)
walls(hall, Y2 + 5.2, Y2 + 7.4, c=STONE, trim=False)
bays(grow(hall, .35), Y2 + 7.4, Y2 + 11.5, 2.1, .20, .5, sill=.16)
glowline(grow(hall, .35), Y2 + 7.46, .2, 1.2)
rail(at(grow(hall, .9), Y2 + 7.35), .55, 1.0)
boxes(at(grow(hall, .6), Y2 + 7.25), at(np.roll(grow(hall, .6), -1, 0), Y2 + 7.25), 1.1, .22, PALE, STONE_, 0, .8)
k = roof(grow(hall, 2.5), scale(hall, .86), Y2 + 11.4, Y2 + 13.4, .9, 2.2)
hang(k, 1.25)
for sg in (1, -1):
    p = rect(sg * 20.3, 2.6, 2.7, 2.7)
    plinth(p, Y2, Y2 + 5.6, .2)
    arch_window(sg * 20.3, Y2 + 2.7, 2.6 + 2.72, 0, 1, .9, 1.8)
    rail(at(grow(p, .05), Y2 + 5.6), .62, .9)
    pavilion(scale(p, .92), Y2 + 5.6, Y2 + 8.35, 1.7, (.80, 1.3), col=1.65, lan=1.05)
    k = pavilion(scale(p, .76), Y2 + 9.6, Y2 + 11.65, 1.65, (.06, 2.4), col=1.35, lan=1.05, lift=.55)
    spire(sg * 20.3, Y2 + 13.9, 2.6, 1.7, .22)
    bridge((sg * 17.7, 1.0), (sg * 11.8, .4), Y2 + 6.1, 2.0, .8, arch=2.4)

# ================================================================ tier 3: upper hall with gables, four towers, sky-bridges
cur = 3
u1 = rect(0, 0, 4.7, 4.5)
bays(grow(u1, .2), 17.3, 20.1, 1.75, .17, .5, sill=.12)
glowline(grow(u1, .2), 17.4, .2, 1.0)
k = roof(grow(u1, 2.4), scale(u1, .62), 20.0, 22.3, .95, 2.2)
hang(k, 1.25)
gable(5.7, 20.75, 3.5, 2.7, -3.2)
u2 = scale(u1, .60)
bays(u2, 22.2, 23.6, 1.3, .12, .3, sill=.10)
k = roof(grow(u2, 1.9), rect(0, 0, 1.6, .15), 23.4, 25.4, .75, 1.9)
hang(k, 1.1)
gable(4.3, 23.85, 2.2, 1.9, -2.6)
for sg in (1, -1):
    tower(sg * 16.8, -3.6, 2.45, H0, 20.8, 8, 2.2, 1.35, 2.3, 1.7)
    tower(sg * 8.3, 1.6, 1.75, 16.4, 21.8, 4, 1.6, 1.05, 1.7, 1.2, lan=.95)
    bridge((sg * 14.6, -3.4), (sg * 9.6, -.4), 20.0, 1.7, .9, arch=2.8)

# ================================================================ tier 4: great tower and rear pagodas
cur = 4
CZ = -5.2
o = ngon(0, CZ, 4.25, 8)
n8, n9 = np.arange(8), (np.arange(8) + 1) % 8
walls(o, H0, 27.2, top=scale(o, .90), c=SHAFT, trim=False)
for y in (23.4, 26.9):
    t = scale(o, .91)
    boxes(at(t, y)[n8], at(t, y)[n9], .24, .20, PALE, STONE_, 0, 1.0)
    boxes(at(t, y + .13)[n8], at(t, y + .13)[n9], .28, .05, GOLD, GOLD_, .35, 1.0)
glowline(scale(o, .92), 23.6, .3, 1.5)
for i in range(8):
    m = (scale(o, .90)[i] + scale(o, .90)[(i + 1) % 8]) / 2
    d = m - [0, CZ]
    arch_window(m[0] * 1.012, 24.3, CZ + d[1] * 1.012, d[0], d[1], .95, 1.9)
walls(scale(o, .90), 27.2, 28.3, top=scale(o, 1.02), c=PALE)
walls(scale(o, 1.02), 28.3, 29.3, top=scale(o, 1.10), c=PALE)
for i in range(8):
    for u in (np.arange(5) + .5) / 5:
        a0 = scale(o, .92)[i] * (1 - u) + scale(o, .92)[(i + 1) % 8] * u
        a1 = scale(o, 1.10)[i] * (1 - u) + scale(o, 1.10)[(i + 1) % 8] * u
        if a1[1] > CZ - .3:
            boxes(at(a0, 27.6), at(a1, 29.1), .20, .26, PALE, STONE_)
for sg in (1, -1):
    p = rect(sg * 8.4, -8.4, 2.3, 2.3)
    walls(p, H0, 21.0, top=scale(p, .92), c=SHAFT)
    glowline(scale(p, .94), 17.2, .3, 1.3)
    arch_window(sg * 8.4, 18.2, -8.4 + 2.15, 0, 1, .8, 1.6)
    q = scale(p, .92)
    pavilion(q, 21.0, 23.45, 1.5, (.76, 1.2), col=1.4, lan=1.05)
    pavilion(scale(q, .76), 24.6, 26.45, 1.5, (.06, 2.3), col=1.15, lan=1.0, lift=.55)
    spire(sg * 8.4, 28.6, -8.4, 1.8, .22)
    bridge((sg * 6.3, -7.4), (sg * 3.6, -6.2), 21.6, 1.5, .4, arch=1.6)

# ================================================================ tier 5: crown pavilion
cur = 5
b = scale(o, 1.12)
add(at(np.concatenate([b.mean(0)[None], b]), 29.3), [[0, k + 1, (k + 1) % 8 + 1] for k in range(8)], STONE, STONE_)
rail(at(b, 29.3), .80, .85)
boxes(at(b, 29.28)[n8], at(b, 29.28)[n9], .24, .10, PALEGOLD, GOLD_, .55, 1.0)
bays(scale(o, .96), 29.3, 32.75, 1.6, .17, .5, sill=.10)
glowline(scale(o, .96), 29.4, .2, 1.3)
k = roof(grow(scale(o, .96), 1.95), scale(o, .50), 32.65, 34.5, 1.05, 1.95)
hang(k, 1.4)
m2 = scale(o, .50)
bays(m2, 34.4, 35.2, 1.0, .09, .2, sill=.05, cap=False)
k = roof(grow(m2, 1.0), scale(o, .05), 35.05, 37.0, .60, 1.0)
spire(0, 36.9, CZ, 1.5, .30)

# ================================================================ tier 6: the soft star
cur = 6
SY, SR = 38.95, 1.05
v0 = []
for i in range(8):
    a_ = np.pi / 2 + i * np.pi / 4
    R_ = SR if i % 2 == 0 else SR * .72
    v0.append([R_ * np.cos(a_), SY + R_ * np.sin(a_), CZ])
    a_ += np.pi / 8
    v0.append([SR * .27 * np.cos(a_), SY + SR * .27 * np.sin(a_), CZ])
V = np.concatenate([v0, [[0, SY, CZ + .28], [0, SY, CZ - .28]]])
F = [[16, i, (i + 1) % 16] for i in range(16)] + [[17, (i + 1) % 16, i] for i in range(16)]
add(V, F, srgb("fff0cc"), PANE_, True, np.concatenate([np.full(16, 1.7), [2.6, 2.6]]))


# ---------------------------------------------------------------- light, calculated by Cycles
def join(tier=None):
    out, n = [[], [], [], [], [], []], 0
    for key, items in parts.items():
        if tier is not None and key != tier:
            continue
        for v, nn, c, g, m, f in items:
            for q, x in zip(out, (v, nn, c, g, m, f + n)):
                q.append(x)
            n += len(v)
    return [np.concatenate(q) for q in out]


def bake():
    import bpy
    bpy_ = new_scene()
    V, N, C, G, M, F = join()
    print("castle:", len(V), "vertices,", len(F), "triangles,", len(lamps), "hidden lamps")
    sw = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)

    def mesh(name, v, f):
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(v)); me.vertices.foreach_set("co", np.asarray(v, np.float32).ravel())
        me.loops.add(len(f) * 3); me.loops.foreach_set("vertex_index", np.asarray(f, np.int32).ravel())
        me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(len(f), dtype=np.int32) * 3)
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob, me

    def material(name, emission=None):
        ma = bpy.data.materials.new(name)
        ma.use_nodes = True
        t = ma.node_tree
        t.nodes.clear()
        o = t.nodes.new("ShaderNodeOutputMaterial")
        return ma, t, o

    ob, me = mesh("castle", sw(V), F)
    at_ = me.color_attributes.new("albedo", "FLOAT_COLOR", "POINT")
    at_.data.foreach_set("color", np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    e = me.color_attributes.new("own", "FLOAT_COLOR", "POINT")
    lit = np.where((M == PANE_) | (M == SILK_), G, 0)[:, None]                  # gold lines are too thin to matter
    e.data.foreach_set("color", np.concatenate([C * lit, np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    ma, t, o = material("castle")
    a1, a2 = t.nodes.new("ShaderNodeVertexColor"), t.nodes.new("ShaderNodeVertexColor")
    a1.layer_name, a2.layer_name = "albedo", "own"
    d, em, s = t.nodes.new("ShaderNodeBsdfDiffuse"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeAddShader")
    t.links.new(a1.outputs[0], d.inputs[0]); t.links.new(a2.outputs[0], em.inputs[0])
    t.links.new(d.outputs[0], s.inputs[0]); t.links.new(em.outputs[0], s.inputs[1]); t.links.new(s.outputs[0], o.inputs[0])
    me.materials.append(ma)
    # hidden lamps: narrow strips that shine upwards
    LV = np.concatenate([q for q, _ in lamps])
    LF = np.concatenate([[[i * 4, i * 4 + 1, i * 4 + 2], [i * 4, i * 4 + 2, i * 4 + 3]] for i in range(len(lamps))])
    n = np.cross(LV[LF[:, 1]] - LV[LF[:, 0]], LV[LF[:, 2]] - LV[LF[:, 0]])
    LF[n[:, 1] < 0] = LF[n[:, 1] < 0][:, ::-1]
    lo, lm = mesh("lamps", sw(LV), LF)
    pw = lm.color_attributes.new("power", "FLOAT_COLOR", "POINT")
    p4 = np.repeat([p for _, p in lamps], 4)[:, None] * np.concatenate([np.tile(srgb("ffb465"), (len(lamps) * 4, 1)), np.ones((len(lamps) * 4, 1))], 1)
    pw.data.foreach_set("color", p4.astype(np.float32).ravel())
    ma, t, o = material("lamps")
    a1, em = t.nodes.new("ShaderNodeVertexColor"), t.nodes.new("ShaderNodeEmission")
    a1.layer_name = "power"
    strength = em.inputs[1]
    strength.default_value = 9
    geo, tr, mx = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader")
    t.links.new(a1.outputs[0], em.inputs[0]); t.links.new(geo.outputs["Backfacing"], mx.inputs[0])
    t.links.new(em.outputs[0], mx.inputs[1]); t.links.new(tr.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], o.inputs[0])
    lm.materials.append(ma)
    # one tiny triangle per vertex, a little in front of the surface and towards the middle of its faces; one texel each
    mid = np.zeros_like(V)
    cnt = np.zeros(len(V))
    fc = V[F].mean(1)
    for j in range(3):
        np.add.at(mid, F[:, j], fc); np.add.at(cnt, F[:, j], 1)
    mid /= np.maximum(cnt, 1)[:, None]
    away = mid - V
    L = np.linalg.norm(away, axis=1, keepdims=True)
    X = V + away / np.maximum(L, 1e-9) * np.minimum(L * .5, .10) + N * .015
    u = np.cross(N, np.where(np.abs(N[:, 1:2]) > .9, [[1.0, 0, 0]], [[0, 1.0, 0]]))
    u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
    w = np.cross(N, u)
    TV = np.stack([X - u * .003 - w * .002, X + u * .003 - w * .002, X + w * .004], 1).reshape(-1, 3)
    TF = np.arange(len(TV)).reshape(-1, 3)
    side = int(np.ceil(np.sqrt(len(V))))
    po, pm = mesh("probes", sw(TV), TF)
    uv = pm.uv_layers.new(name="uv")
    k = np.arange(len(V))
    base = np.stack([k % side, k // side], 1)[:, None] + np.array([[.1, .1], [.9, .1], [.5, .95]])[None]
    uv.data.foreach_set("uv", (base / side).astype(np.float32).ravel())
    img = bpy.data.images.new("light", side, side, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    ma, t, o = material("probes")
    d, tx = t.nodes.new("ShaderNodeBsdfDiffuse"), t.nodes.new("ShaderNodeTexImage")
    tx.image = img
    t.links.new(d.outputs[0], o.inputs[0])
    t.nodes.active = tx
    pm.materials.append(ma)
    for flag in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_shadow", "visible_volume_scatter"):
        setattr(po, flag, False)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    pr = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            pr.compute_device_type = kind
            pr.get_devices()
            for q in pr.devices:
                q.use = q.type != "CPU"
            sc.cycles.device = "GPU"
            break
        except Exception as x:
            print(kind, x)
    sc.cycles.samples = 48 if FAST else 1024
    sc.cycles.max_bounces = 4
    sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    sc.render.bake.margin = 0
    sc.render.bake.use_pass_color = False
    bpy.ops.object.select_all(action="DESELECT")
    po.select_set(True)
    bpy.context.view_layer.objects.active = po
    own = em_castle = [x for x in ob.data.materials[0].node_tree.nodes if x.type == "EMISSION"][0].inputs[1]
    out = {}
    for name, a, b, sky in (("glow", 1, 0, 0), ("flood", 0, 9, 0), ("sky", 0, 0, 1)):
        own.default_value, strength.default_value = a, b
        bg.inputs[0].default_value, bg.inputs[1].default_value = (1, 1, 1, 1), sky
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=0)
        px = np.empty(side * side * 4, np.float32)
        img.pixels.foreach_get(px)
        out[name] = px.reshape(-1, 4)[:len(V), :3].copy()
        print("  ", name, "mean %.3f, 99 %% below %.2f" % (out[name].mean(), np.percentile(out[name], 99)))
    # points that share a place and a direction share their light: takes the last noise out
    return out


def r_kind(M, first):
    return M[first]


def seen(V, F, M):
    """Triangles that can be seen from the lake. The film never leaves it, so everything else would only cost loading time."""
    from mathutils.bvhtree import BVHTree
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    n = np.cross(b - a, c - a)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    mid = (a + b + c) / 3
    eyes = np.array([[-7, 1.6, 122], [7, 1.6, 122], [0, 7, 126], [0, -4, 116], [0, 1.6, 112]], float)       # -4: the mirror image in the water
    front = np.stack([np.einsum("ij,ij->i", n, e - mid) > -.02 for e in eyes])
    size = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    keep = (M[F[:, 0]] == PANE_) & front.any(0)            # panes are cut up by their bars: always kept
    tree = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True)
    spots = [(1 / 3, 1 / 3), (.03, .03), (.94, .03), (.03, .94), (.48, .04), (.04, .48), (.48, .48)]
    spots += [(u, v) if u + v < 1 else (1 - u, 1 - v) for u, v in np.random.default_rng(3).random((22, 2))]     # large ones are looked at more closely
    for k, (u, v) in enumerate(spots):
        q = a * (1 - u - v) + b * u + c * v
        for e, fr in zip(eyes, front):
            for i in np.flatnonzero(fr & ~keep & ((k < 7) | (size > .02))):
                p = q[i] + n[i] * .012
                d = e - p
                keep[i] = tree.ray_cast(p, d / np.linalg.norm(d))[0] is None
    # What lies in the same plane beside a visible triangle stays too, or thin slivers would leave black gaps.
    _, corner = np.unique(np.round(V * 200).astype(np.int64), axis=0, return_inverse=True)
    corner = corner.ravel()[F]
    facing = front.any(0)
    for _ in range(2):
        near = {}
        for i in np.flatnonzero(keep):
            for k in corner[i]:
                near.setdefault(k, []).append(i)
        for i in np.flatnonzero(~keep & facing):
            keep[i] = any(n[i] @ n[j] > .985 for k in corner[i] for j in near.get(k, ())[:40])
    print("seen from the lake: %d of %d triangles" % (keep.sum(), len(F)))
    return keep


def finished(tier, V, N, C, G, M, q):
    """The colour every corner shows on the dots: its own light, lanterns and windows around it, hidden lamps, moon."""
    sky = np.clip(q["sky"].mean(1), 0, 1)[:, None]
    steps, stair = np.full(len(V), tier == 0), (tier == 1) & (np.abs(V[:, 0]) < 5.05) & (V[:, 2] > 11.3)
    base = C * np.where((steps & (np.abs(N[:, 1]) < .5))[:, None], [.42, .72, 1.02], 1)
    lamp = np.clip(q["glow"], 0, 1) * 2.6 + np.clip(q["flood"], 0, 1) * 3.2 * np.where(steps, .13, np.where(stair, .4, 1))[:, None]
    moon = np.array([-.45, .55, .70])
    moon = np.maximum(0, N @ (moon / np.linalg.norm(moon)))[:, None] * (.35 + .65 * sky) * (1.9 if tier == 0 else .55)
    out = np.where((M <= GOLD_)[:, None], base * (lamp + np.array([.010, .016, .040]) * sky), 0) + base * np.array([.034, .052, .105]) * moon
    own = G[:, None] * np.where((M == SILK_)[:, None], np.array([.62, .055, .012]) * .52, C)
    pane = np.array([1, .80, .46]) * .9 if tier == 6 else np.array([.88, .49, .11]) * .8 * (.35 + C)
    return out + np.where((M == PANE_)[:, None], G[:, None] * pane, own)


def write(light):
    """A plain GLB with small integers instead of floats."""
    order = {k: i for i, k in enumerate(parts)}
    lo, hi = np.array([-41, -1, -29.0]), np.array([41, 42, 29.0])
    span = (hi - lo).max()
    js = dict(asset=dict(version="2.0", generator="castle_solid.py"), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"],
              scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[{}],
              materials=[dict(name="castle")])
    blob = bytearray()

    def view(a, target, ctype, kind, norm, stride=None, box=None):
        while len(blob) % 4:
            blob.append(0)
        raw = a.tobytes()
        js["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(raw), target=target, **({"byteStride": stride} if stride else {})))
        blob.extend(raw)
        ac = dict(bufferView=len(js["bufferViews"]) - 1, componentType=ctype, count=len(a) if kind != "SCALAR" else a.size, type=kind)
        if norm:
            ac["normalized"] = True
        if box is not None:
            ac["min"], ac["max"] = box
        js["accessors"].append(ac)
        return len(js["accessors"]) - 1

    start, total = 0, 0
    keep, first_f = seen(*[join()[q] for q in (0, 5, 4)]), 0
    for key in parts:
        if not parts[key]:
            continue
        V, N, C, G, M, F = join(key)
        n = len(V)
        F, first_f = F[keep[first_f:first_f + len(F)]], first_f + len(F)
        q = {k: v[start:start + n] for k, v in light.items()}
        start += n
        # weld equal corners
        rec = np.concatenate([np.round(np.clip((V - lo) / span, 0, 1) * 16383) * 4, np.round(N * 31) * 4, np.round(np.sqrt(np.clip(C, 0, 1)) * 85) * 3, np.round(G * 85)[:, None], M[:, None]], 1).astype(np.int64)
        _, first, inv = np.unique(rec, axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        avg = {k: np.stack([np.bincount(inv, v[:, j]) for j in range(3)], 1) / np.bincount(inv)[:, None] for k, v in q.items()}
        F = inv[F]
        F = F[(np.maximum(avg["sky"].mean(1), np.maximum(avg["glow"].max(1), avg["flood"].max(1)))[F] > .0012).any(1) | (r_kind(M, first)[F] >= TILE_).any(1)]      # nothing reaches it: it is inside
        lit = finished(key[0], V, N, C, G, M, q)
        lit = np.stack([np.bincount(inv, lit[:, j]) for j in range(3)], 1) / np.bincount(inv)[:, None]
        # Without directions many corners are the same point now.
        rec = np.concatenate([np.round(np.clip((V[first] - lo) / span, 0, 1) * 8191) * 8, np.round(np.sqrt(np.clip(lit / 3, 0, 1)) * 127) * 2, M[first][:, None] * 32 + 16], 1).astype(np.int64)
        r, inv = np.unique(rec, axis=0, return_inverse=True)
        F = inv.ravel()[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        used, F = np.unique(F, return_inverse=True)
        F, r = F.reshape(-1, 3), r[used]
        pos = np.zeros((len(r), 4), np.uint16)
        pos[:, :3] = r[:, :3]
        A = dict(
            POSITION=view(pos, 34962, 5123, "VEC3", True, 8, ((pos[:, :3].min(0) / 65535).tolist(), (pos[:, :3].max(0) / 65535).tolist())),
            COLOR_0=view(r[:, 3:7].astype(np.uint8), 34962, 5121, "VEC4", True, 4))
        ix = view(F.astype(np.uint32).ravel(), 34963, 5125, "SCALAR", False)
        js["meshes"].append(dict(name=f"tier_{key[0]}{key[1]}", primitives=[dict(attributes=A, indices=ix, material=0)]))
        js["nodes"].append(dict(name=f"tier_{key[0]}{key[1]}", mesh=len(js["meshes"]) - 1, translation=lo.tolist(), scale=[span] * 3))
        js["scenes"][0]["nodes"].append(len(js["nodes"]) - 1)
        total += len(F)
    while len(blob) % 4:
        blob.append(0)
    js["buffers"][0]["byteLength"] = len(blob)
    t = json.dumps(js, separators=(",", ":")).encode()
    t += b" " * (-len(t) % 4)
    path = os.path.join(os.path.dirname(OUT), "..", ".local", "castle-raw.glb")      # then: node tools/pack-model.js
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(t) + 8 + len(blob)))
        fh.write(struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    print("castle-raw.glb: %.2f MB, %d triangles" % (os.path.getsize(path) / 1e6, total))


store = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".local", "castle-light.npz")
if "pack" in sys.argv:                                     # only the file again, with the light of the last run
    write(dict(np.load(store)))
else:
    light = bake()
    os.makedirs(os.path.dirname(store), exist_ok=True)
    np.savez(store, **light)
    write(light)
