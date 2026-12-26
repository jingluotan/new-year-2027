"""Two small lights for the lake: lantern.glb (floats in the air) and lotus.glb (floats on the water).
Run: blender -b --factory-startup -P models/lamps.py
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *

RED, DEEP = srgb("ff4a22"), srgb("d92a16")
GOLD, LIGHT = srgb("f8c56a"), srgb("ffe9bd")
WARM, CORE = srgb("ffb04a"), srgb("fff0c4")
ROSE, PINK, CREAM = srgb("f8607a"), srgb("ffa8a8"), srgb("ffeed6")
JADE = srgb("4f9a78")


def lathe(m, y, r, n, color, alpha, lobes=0, depth=0.0):
    """Surface of revolution; y and r per ring. lobes: soft folds between ribs."""
    a = np.arange(n) / n * 2 * np.pi
    k = 1 - depth * (1 - np.abs(np.sin(a * lobes / 2))) if lobes else np.ones(n)
    V = np.stack([np.outer(r, np.sin(a) * k), np.repeat(np.asarray(y)[:, None], n, 1), np.outer(r, np.cos(a) * k)], -1).reshape(-1, 3)
    F = []
    for i in range(len(y) - 1):
        for j in range(n):
            p, q = i * n + j, i * n + (j + 1) % n
            F += [[p, q, q + n], [p, q + n, p + n]]
    c = np.repeat(np.broadcast_to(color, (len(y), 3)), n, 0) if np.ndim(color) == 2 else color
    m.add(V, F, c, alpha)


def ring(m, y, r, t, color, alpha=1.0, n=28):
    a = np.arange(n) / n * 2 * np.pi
    v, f = tube(np.stack([r * np.sin(a), np.full(n, y), r * np.cos(a)], 1), t, 4, True)
    m.add(v, f, color, alpha)


def lantern():
    """1.6 m from the tip of the tassel to the ring on top; the body is a flattened ball, 1 m wide."""
    m = Mesh()
    c, h, R = 1.00, .36, .50
    s = np.linspace(-1, 1, 15)
    prof = lambda s: R * (1 - .80 * np.abs(s) ** 2.6) ** .5 * .985
    # the light sits inside: brightest around the lower middle, deep red at the shoulders
    glow = np.exp(-((s + .15) / .55) ** 2)[:, None]
    col = DEEP * .75 + (RED - DEEP * .75) * np.clip(glow * 1.8, 0, 1)
    col = col + (WARM - col) * np.clip(glow * 1.8 - .75, 0, 1)
    col = col + (CORE - col) * np.clip(glow * 2.2 - 1.45, 0, 1) * .30
    lathe(m, c + h * s, prof(s), 48, col, .60, 12, .055)
    for i in range(12):                                   # gold ribs in the folds
        a = (i + .5) / 12 * 2 * np.pi + np.pi / 12
        P = np.stack([prof(s) * np.sin(a) * .985, c + h * s, prof(s) * np.cos(a) * .985], 1)
        v, f = tube(P, .0085, 4)
        m.add(v, f, mix(GOLD, LIGHT, .35), 1)
    for sg in (1, -1):                                    # caps: two rims and a short collar
        y = c + sg * h
        r0 = prof(np.array(1.0))
        lathe(m, np.sort([y, y + sg * .075]), np.array([r0, r0]) * .92, 28, GOLD * .8, .5)
        ring(m, y, r0 * 1.02, .017, LIGHT)
        ring(m, y + sg * .075, r0 * .96, .014, LIGHT)
    top = c + h + .075
    P = np.array([[.235 * np.cos(a), top + .10 * np.sin(a), 0] for a in np.linspace(np.pi, 0, 13)])
    v, f = tube(P * [.55, 1, 1], .010, 4)
    m.add(v, f, GOLD, .9)
    ring_y = 1.6 - .035
    a = np.linspace(0, 2 * np.pi, 13)[:-1]
    v, f = tube(np.stack([.030 * np.cos(a), ring_y + .030 * np.sin(a) - .004, 0 * a], 1), .008, 4, True)
    m.add(v, f, LIGHT, 1)
    # tassel: cord, bead, threads
    low = c - h - .075
    v, f = tube([[0, low, 0], [0, low - .10, 0]], .010, 4)
    m.add(v, f, GOLD, .9)
    v, f = sphere((0, low - .13, 0), (.042, .036, .042), 12, 8)
    m.add(v, f, LIGHT, 1)
    y0 = low - .165
    for i in range(14):
        a = i / 14 * 2 * np.pi
        w = .016 + .036 * (i % 2)
        P = np.array([[w * .5 * np.sin(a), y0, w * .5 * np.cos(a)], [w * np.sin(a), y0 * .55, w * np.cos(a)], [w * 1.25 * np.sin(a), 0, w * 1.25 * np.cos(a)]])
        v, f = tube(P, .0055, 3)
        m.add(v, f, mix(RED, GOLD, .15), .9)
    return m


def petal(m, a, r0, length, width, rise, curl, tip, base, dens):
    """One cupped petal, both faces. a: direction, r0: where it starts; rise: height it reaches; curl: how far it leans out."""
    nt, nu = 8, 7
    t, u = np.linspace(0, 1, nt), np.linspace(-1, 1, nu)
    half = width * np.sin(np.pi * np.clip(.10 + .90 * t, 0, 1) ** .82) ** .75
    half[-1] = .003
    rad = r0 + length * (t ** (1.05 - .25 * curl))
    hgt = .03 + rise * t ** (1.0 + .9 * curl)
    U, Tt = np.meshgrid(u, t)
    side = U * half[:, None]
    cup = U ** 2 * half[:, None] * .55
    x = rad[:, None] - cup * (1 - curl) * .7
    y = hgt[:, None] + cup * .75
    d, e = np.array([np.sin(a), 0, np.cos(a)]), np.array([np.cos(a), 0, -np.sin(a)])
    V = (x[..., None] * d + side[..., None] * e + y[..., None] * [0, 1, 0]).reshape(-1, 3)
    F = []
    for i in range(nt - 1):
        for j in range(nu - 1):
            p = i * nu + j
            F += [[p, p + 1, p + nu + 1], [p, p + nu + 1, p + nu]]
    F = np.array(F)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]).sum(0)
    F = F if n[1] > 0 else F[:, ::-1]                     # upper face
    k = np.clip(Tt.ravel() ** 1.3 + .25 * np.abs(U.ravel()) ** 3, 0, 1)[:, None]
    col = base + (tip - base) * k                         # cream at the heart, rose at the tip
    m.add(V, F, col, dens)
    m.add(V - [0, .004, 0], F[:, ::-1], col * .8, dens)
    G = V.reshape(nt, nu, 3)
    rim = np.concatenate([G[:, 0], G[::-1, -1]])          # a bright edge keeps the petals apart
    v, f = tube(rim[1:-1], .0042, 3)
    m.add(v, f, mix(tip, CREAM, .55), 1)


def lotus():
    """1 m across, origin on the water line."""
    m = Mesh()
    for i in range(9):                                    # outer, middle, inner layer
        petal(m, i / 9 * 2 * np.pi, .10, .385, .140, .175, .75, ROSE, PINK, .45)
    for i in range(8):
        petal(m, (i + .5) / 8 * 2 * np.pi, .08, .270, .125, .29, .42, PINK, mix(PINK, CREAM, .6), .55)
    for i in range(6):
        petal(m, (i + .2) / 6 * 2 * np.pi, .06, .150, .085, .30, .30, mix(PINK, CREAM, .5), CORE, .70)
    lathe(m, np.array([.02, .10, .135]), np.array([.055, .085, .075]), 16, GOLD, .7)          # seed cup
    lathe(m, np.array([.135, .1351]), np.array([.075, .001]), 16, LIGHT, .8)
    t = np.linspace(0, 1, 10)                             # flame
    r = .050 * np.sin(np.pi * t ** .62) ** .9 + .001
    col = CORE + (WARM - CORE) * np.clip(t * 1.5 - .5, 0, 1)[:, None]
    lathe(m, .15 + .235 * t, r, 14, col, 1)
    lathe(m, .15 + .235 * t, r * .98, 14, col, 1)
    ring(m, .012, .22, .008, JADE * .7, .6, 36)                # the leaf it rests on
    return m


if __name__ == "__main__":
    for name, m, size in (("lantern", lantern(), 1.6), ("lotus", lotus(), None)):
        v = m.arrays()[0]
        lo, hi = v.min(0), v.max(0)
        k = size / (hi[1] - lo[1]) if size else 1.0 / max(hi[0] - lo[0], hi[2] - lo[2])
        m.v = [(q - [0, lo[1], 0]) * k for q in m.v]
        bpy = new_scene()
        make_object(bpy, name, m)
        print(name + ":", m.n, "verts, scaled by", round(k, 3))
        export(bpy, name + ".glb", False)
