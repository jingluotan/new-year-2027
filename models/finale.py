"""Last frame of the finale (shots 6 and 7 with the lake), drawn only with particles from the exported models.
Run with Blender's own Python: python.exe models/finale.py final|detail
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import preview
from preview import Glb, Cloud, save, ROOT
from lib import glb

W, H = 2560, 1440
F = H * 130 / 73                                          # focal length in px: 73 m of height at the castle, 130 m away
CAM = 130.0
NIGHT = np.array([.0022, .0030, .0085])
preview.DST = os.path.join(ROOT, "design", "finale-v2")


def srgb(h):
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


GOLD, PALE, AMBER = srgb("ffc45e"), srgb("fff0cc"), srgb("ff8f2a")
RED, ROSE, JADE = srgb("ff4a26"), srgb("ff7f96"), srgb("5fe0a8")
WARM = srgb("ffa64a")
SILVER, BLUE = srgb("e6f0ff"), srgb("7fa8ff")


def blur(im, s):
    """Gaussian blur with dark outside; wide ones run at reduced size."""
    if s > 12:
        k = int(s // 5)
        h, w = -(-im.shape[0] // k) * k, -(-im.shape[1] // k) * k
        a = np.pad(im, ((0, h - im.shape[0]), (0, w - im.shape[1]), (0, 0)), mode="edge")
        a = blur(a.reshape(h // k, k, w // k, k, -1).mean((1, 3)), s / k)
        for ax, n in ((0, im.shape[0]), (1, im.shape[1])):
            q = np.clip((np.arange(n) + .5) / k - .5, 0, a.shape[ax] - 1.001)
            i = q.astype(int)
            f = (q - i).reshape([-1 if d == ax else 1 for d in range(3)])
            a = np.take(a, i, ax) * (1 - f) + np.take(a, i + 1, ax) * f
        return a
    r = int(np.ceil(3 * s))
    g = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2)
    g /= g.sum()
    for ax in (0, 1):
        n = im.shape[ax]
        a = np.zeros_like(im)
        for j, w in zip(range(-r, r + 1), g):
            if abs(j) >= n:
                continue
            to, fr_ = [slice(None)] * 3, [slice(None)] * 3
            to[ax], fr_[ax] = slice(max(0, j), n + min(0, j)), slice(max(0, -j), n + min(0, -j))
            a[tuple(to)] += w * im[tuple(fr_)]
        im = a
    return im


class Frame:
    """Linear light. Things are added from back to front; `cover` darkens what lies behind a solid thing."""

    def __init__(self, h, base, zoom=1.0, centre=(W / 2, H / 2)):
        self.h, self.hy = h, base * H - F * h / CAM       # camera height, horizon in px; base: castle foot on screen
        self.im = np.zeros((H, W, 3))
        self.k, self.c = zoom, centre                     # closer view: same picture, enlarged around `centre`
        self.foot = base * H
        self.base = self.px(0, base * H)[1]

    def px(self, x, y):
        """Position in the full frame -> position in this view."""
        return (x - self.c[0]) * self.k + W / 2, (y - self.c[1]) * self.k + H / 2

    def project(self, P):
        z = CAM - P[:, 2]
        x, y = self.px(W / 2 + F * P[:, 0] / z, self.hy - F * (P[:, 1] - self.h) / z)
        return x, y, z

    def at(self, x, y, d):
        """World point seen at (x, y) of the full frame, d metres from the camera."""
        return np.array([(x - W / 2) * d / F, self.h + (self.hy - y) * d / F, CAM - d])

    def lake(self, x, d):
        """Point on the water, x metres from the middle, d metres from the camera."""
        return np.array([x, 0, CAM - d], float)

    def splat(self, x, y, col, s):
        """Dots of radius s (px). The light of a dot does not depend on its size."""
        s, col = s * self.k ** .75, col * self.k ** 2
        r = max(1, int(np.ceil(2.4 * s)))
        ok = (x > -r) & (x < W + r) & (y > -r) & (y < H + r) & (col.max(1) > 1e-5)
        x, y, col = x[ok], y[ok], col[ok]
        ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
        if not len(x):
            return
        x0, y0 = max(0, ix.min() - r), max(0, iy.min() - r)            # work only where there are dots
        w, h = min(W, ix.max() + r + 1) - x0, min(H, iy.max() + r + 1) - y0
        out = np.zeros((h * w, 3))
        n = 1 / (2 * np.pi * s * s)
        for oy in range(-r, r + 1):
            for ox in range(-r, r + 1):
                px, py = ix + ox, iy + oy
                k = (px >= x0) & (px < x0 + w) & (py >= y0) & (py < y0 + h)
                g = n * np.exp(-((px + .5 - x) ** 2 + (py + .5 - y) ** 2) / (2 * s * s))[k]
                at = ((py - y0) * w + px - x0)[k]
                for c in range(3):
                    out[:, c] += np.bincount(at, g * col[k, c], h * w)
        self.im[y0:y0 + h, x0:x0 + w] += out.reshape(h, w, 3)

    def add(self, P, col, s=1.0, mirror=0.0, rng=np.random.default_rng(1)):
        """World points; mirror: strength of their reflection in the water."""
        x, y, _ = self.project(P)
        above = y < self.base + 1
        self.splat(x[above], y[above], col[above], s)
        if mirror:                                        # far things: only a short, calm strip of light at the far shore
            y2 = self.base + (self.base - y) * .30
            fade = np.exp(-(y2 - self.base) / (30 * self.k))
            k = above & (fade > .02)
            wob = rng.normal(size=k.sum()) * 5 * self.k
            self.splat(x[k] + wob, y2[k], col[k] * (mirror * fade[k])[:, None], s)

    def reflect(self, P, col, strength, depth, s=1.0, seed=2):
        """Near things: mirrored in the water, broken by small waves, gone after `depth` metres."""
        rng = np.random.default_rng(seed)
        x, y, z = self.project(P * [1, -1, 1])
        wave = np.sin(P[:, 1] * 46 + P[:, 2] * 9) * .018 + rng.normal(size=len(P)) * .012
        self.splat(x + wave * (1 + 3 * P[:, 1]) * F * self.k / z, y, col * (strength * np.exp(-P[:, 1] / depth))[:, None], s)

    def cover(self, x, y, amount, grow=3, soft=2.0):
        """Darken the light so far behind the silhouette made by these screen points."""
        grow, soft = grow * self.k ** .5, soft * self.k ** .5
        b = int(3 * (grow + soft)) + 2
        x0, y0 = int(max(0, x.min() - b)), int(max(0, y.min() - b))
        w, h = int(min(W, x.max() + b)) - x0, int(min(H, y.max() + b)) - y0
        if w <= 0 or h <= 0:
            return
        m = np.zeros((h, w, 1))
        i = (y >= y0) & (y < y0 + h) & (x >= x0) & (x < x0 + w)
        m[y[i].astype(int) - y0, x[i].astype(int) - x0] = 1
        m = np.clip(blur(m, grow) * 6, 0, 1)
        self.im[y0:y0 + h, x0:x0 + w] *= 1 - amount * np.clip(blur(m, soft), 0, 1)

    def develop(self):
        im = self.im
        im = im * .86 + blur(im, 5) * .20 + blur(im, 22) * .10 + blur(im, 80) * .05
        y = np.arange(H)[:, None, None] / H
        im = im + NIGHT * (.7 + .7 * np.exp(-((y - self.base / H) / .16) ** 2))
        L = im.max(-1, keepdims=True)
        im = im * (1 - np.exp(-1.25 * L)) / np.maximum(L, 1e-9)
        self.white = (im.min(-1) > .80).mean()
        return np.where(im <= .0031308, im * 12.92, 1.055 * np.maximum(im, 1e-9) ** (1 / 2.4) - .055)


# ---------------------------------------------------------------- models
REF = dict(sheep=(120000, 2.3, 797), castle=(200000, .95, 897), lantern=(16000, 3.2, 817), lotus=(16000, 3.2, 343))     # approved previews
HEIGHT = dict(sheep=1.4, castle=40, lantern=1.6, lotus=.4)
_clouds = {}


def model(fr, name, count, pos, scale=1, yaw=0, tilt=0, clip=None, t=0, boost=1.0, s=.8, rim=1.6, bias=.04, mirror=0, dark=.93, reflect=None, free=0):
    """One model, exposed as in its approved preview whatever its size on screen."""
    if (name, count) not in _clouds:
        _clouds[name, count] = Cloud(Glb(glb(name)), count, vary=.18)
    cl = _clouds[name, count]
    if clip:
        t = t * cl.g.duration(clip)
    a, b = np.radians(yaw), np.radians(tilt)
    R = np.array([[np.cos(b), -np.sin(b), 0], [np.sin(b), np.cos(b), 0], [0, 0, 1]]) @ np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    P, N = cl.points(clip, t)
    Q = cl.solid(clip, t)
    P, N, Q = P @ R.T * scale + pos, N @ R.T, Q @ R.T * scale + pos
    x, y, z = fr.project(P)
    qx, qy, qz = fr.project(Q)
    c = 3 if name == "castle" else 2
    w, h = W // c, H // c
    key = lambda x, y: np.clip((x / c).astype(int), 0, w - 1) + w * np.clip((y / c).astype(int), 0, h - 1)
    D = np.full(w * h, 1e9)
    np.minimum.at(D, key(qx, qy), qz)
    d = P - [0, fr.h, CAM]
    face = -np.einsum("ij,ij->i", N, d) / np.linalg.norm(d, axis=1)
    vis = np.clip(face / .25 + .6, 0, 1) * (z <= D[key(x, y)] + bias * scale) * (.8 + rim * (1 - np.abs(face)) ** 3)
    n0, gain, px = REF[name]
    size = F * HEIGHT[name] * scale / (CAM - pos[2])
    col = cl.col * (cl.gain * vis * gain * boost * n0 / count * (size / px) ** 2 * 2.4)[:, None]
    if free:                                              # dark air around the outline
        fr.cover(qx, qy, free, 26, 20)
    fr.cover(qx, qy, dark)
    if reflect:
        fr.reflect(P, col, *reflect, s)
    fr.add(P, col, s, mirror) if mirror else fr.splat(x, y, col, s)
    return x, y


# ---------------------------------------------------------------- fireworks
def trails(p0, v, age, tail, m, k, g, rng, wind=0):
    """Positions along the last `tail` seconds of stars with drag k and gravity g; u = 0 at the tail, 1 at the head."""
    n = len(v)
    u = (np.arange(m) + rng.random((n, m))) / m
    t = np.maximum(age - tail * (1 - u), 0)
    e = (1 - np.exp(-k * t)) / k
    P = p0 + v[:, None] * e[..., None]
    P[..., 1] -= g / k * (t - e)
    P[..., 0] += wind * t
    return P, u


def sphere(n, rng, jitter=.35):
    i = np.arange(n) + .5
    y = 1 - 2 * i / n
    a = i * 2.399963
    d = np.stack([np.sqrt(1 - y * y) * np.cos(a), y, np.sqrt(1 - y * y) * np.sin(a)], 1)
    d += rng.normal(size=(n, 3)) * jitter / np.sqrt(n)
    return d / np.linalg.norm(d, axis=1, keepdims=True)


def shell(fr, c, R, n, age, tail, head, body, end, light, seed, k=1.5, g=2.4, m=70, mirror=.25, s=.95, mirror_x=False, power=1.7):
    """One burst: separate trails with dark gaps, bright heads, colour deepening towards the tail. R: radius in m."""
    rng = np.random.default_rng(seed)
    v = sphere(n, rng) * R * k * rng.uniform(.90, 1.06, n)[:, None]
    P, u = trails(np.array(c, float), v, age, tail, m, k, g, rng)
    P += rng.normal(size=P.shape) * (.05 + .22 * (1 - u))[..., None] * R / 26           # the tail crumbles
    f = u[..., None]
    col = np.where(f > .6, body + (head - body) * (f - .6) / .4, end + (body - end) * f / .6)
    w = (u ** power + .015) * np.exp(rng.normal(size=u.shape) * .55) * rng.uniform(.6, 1.3, n)[:, None]
    col = col * (w * light)[..., None]
    H_ = P[:, -1:] + 0
    for sx in ((1, -1) if mirror_x else (1,)):
        q = np.array([sx, 1, 1])
        fr.add(P.reshape(-1, 3) * q, col.reshape(-1, 3), s, mirror)
        fr.add(H_.reshape(-1, 3) * q, np.repeat(head[None], n, 0) * light * 9, s * 2.0, 0)


def fan(fr, foot, angles, speed, age, light, seed, body=GOLD):
    """Comets from one point at the water, mirrored on the other side of the castle."""
    rng = np.random.default_rng(seed)
    a = np.radians(angles)
    v = np.stack([-np.sin(a), np.cos(a), 0 * a], 1) * speed
    P, u = trails(np.array(foot, float), v, age, age, 520, .55, 5.0, rng)
    P += rng.normal(size=P.shape) * (.10 + .75 * (1 - u) * u)[..., None]
    f = u[..., None]
    col = AMBER * .7 + (body - AMBER * .7) * np.clip(f * 1.4, 0, 1)
    col = col + (PALE - col) * np.clip(f * 5 - 4, 0, 1)
    col = col * ((.012 + u ** 4.5) * np.exp(rng.normal(size=u.shape) * .6) * light)[..., None]
    for sx in (1, -1):
        fr.add(P.reshape(-1, 3) * [sx, 1, 1], col.reshape(-1, 3), 1.0, .3)
        fr.add(P[:, -1] * [sx, 1, 1], np.repeat(PALE[None], len(a), 0) * light * 14, 2.4, .3)
    return P[:, -1]


def stars(fr, n=900, seed=3):
    rng = np.random.default_rng(seed)
    x, y = fr.px(rng.uniform(0, W, n), rng.uniform(0, 1, n) ** 1.2 * fr.foot)
    c = np.where(rng.random(n)[:, None] < .3, PALE, SILVER)
    fr.splat(x, y, c * (rng.exponential(size=n) * .35)[:, None], .8)


def water(fr, seed=4):
    """A dark, calm lake: a few long glints that lie flat, denser far away, none behind the title."""
    rng = np.random.default_rng(seed)
    n = 420
    d = 9 + 100 * rng.random(n) ** 1.5
    x = rng.normal(size=n) * (4 + d * .33)
    keep = ~((np.abs(x) < d * .24) & (d < 19))
    for a, b in zip(x[keep], d[keep]):
        m = 26
        P = np.stack([a + (rng.random(m) - .5) * (.25 + b * .035), np.zeros(m), CAM - b + rng.normal(size=m) * .02], 1)
        X, Y, _ = fr.project(P)
        fr.splat(X, Y, np.repeat((GOLD * .5 + BLUE * .35)[None], m, 0) * rng.exponential() * .06, .8)


def rings(fr, feet):
    for i, r in enumerate((1.0, 1.8)):
        a = np.linspace(0, 2 * np.pi, 560 + 300 * i, endpoint=False)
        X, Y, _ = fr.project(np.stack([r * np.cos(a), 0 * a, feet + r * np.sin(a)], 1))
        fr.splat(X, Y, np.repeat(GOLD[None], len(a), 0) * (1.5, .6)[i], .9)


def flame(fr, p, r, light, seed, n=3000):
    """Warm light around a small flame: a soft cloud of dots and a pool on the water."""
    rng = np.random.default_rng(seed)
    d = CAM - p[2]
    k = (F * r / d) ** 2 / n * light                      # same brightness whatever the distance
    q = rng.normal(size=(n, 3))
    X, Y, _ = fr.project(p + q * np.abs(q) ** .5 * [r * .24, r * .32, .01])
    fr.splat(X, Y, np.repeat((WARM * 1.0)[None], n, 0) * k, 1.0)
    X, Y, _ = fr.project(p * [1, 0, 1] + q * [r * 1.3, 0, r * 1.3])
    fr.splat(X, Y, np.repeat((WARM * .8 + ROSE * .2)[None], n, 0) * k * .30, .9)


def shore(fr, side, spots, seed):
    """The bank under the lanterns: a low, dim line of dust that leads into the depth."""
    rng = np.random.default_rng(seed)
    n = 5200
    D = np.array([q[2] for q in spots])
    X_ = np.array([abs(q[0] - W / 2) * q[2] / F for q in spots])
    o = np.argsort(D)
    d = np.exp(rng.uniform(np.log(D.min() * .8), np.log(95), n))
    out = rng.normal(size=n) * (.5 + d * .045)
    x = np.interp(d, D[o], X_[o]) + out
    y = rng.random(n) ** 3 * (.10 + d * .004)
    P = np.stack([side * x, y, CAM - d], 1)
    X, Y, z = fr.project(P)
    fr.splat(X, Y, (AMBER * .5 + JADE * .25) * (rng.exponential(size=n) * .10)[:, None], .9)


def words(fr, name, cx, y, size, colour, light, s=.8, align=0, seed=5, dark=.80, spread=26):
    """Handwritten words as dots; only a soft, shapeless dimming behind them, no card."""
    assert fr.k == 1
    T = np.load(os.path.join(ROOT, "models", "words.npz"))[name].astype(float) * size
    lo, hi = T.reshape(-1, 2).min(0), T.reshape(-1, 2).max(0)
    a, b = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    A = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2
    n = int(A.sum() * 1.6)                                # dense, so that the edges of the strokes stay clean
    t = np.minimum(np.searchsorted(np.cumsum(A) / A.sum(), (np.arange(n) + .5) / n), len(A) - 1)
    r1, r2 = np.sqrt((np.arange(n) * .7548776662) % 1), (np.arange(n) * .5698402910) % 1
    p = T[t, 0] * (1 - r1)[:, None] + T[t, 1] * (r1 * (1 - r2))[:, None] + T[t, 2] * (r1 * r2)[:, None]
    X = cx - (lo[0] + hi[0]) / 2 + p[:, 0]
    Y = y - p[:, 1]
    fr.cover(X, Y, dark, spread, spread * .6)
    fr.cover(X, Y, .75, 4, 2)
    rng = np.random.default_rng(seed)
    fr.splat(X, Y, colour * (light * .62 * np.exp(rng.normal(size=n) * .30))[:, None], s)
    m = n // 170                                          # a few sparks still settling
    j = rng.integers(0, n, m)
    fr.splat(X[j] + rng.normal(size=m) * size * .10, Y[j] + rng.normal(size=m) * size * .12, np.repeat(GOLD[None], m, 0) * light * 1.2, .8)
    return (X.min(), X.max(), Y.min(), Y.max())


# ---------------------------------------------------------------- shots 6 and 7 with the lake
# lotus lamps: metres from the middle, metres from the camera, turn, tilt; two lines into the depth
LOTUS = [(3.52, 8.6, 10, 2), (3.75, 11.2, 50, -3), (4.15, 15, 25, 3), (4.75, 21, 70, -2), (5.7, 30, 5, 2), (7.1, 43, 40, 0), (8.0, 53, 15, 0),
         (6.7, 18.5, 33, 3), (9.2, 27, 60, -2), (13.0, 41, 20, 0), (19.0, 60, 45, 0)]
# lanterns: x and y of the tassel tip in the full frame, metres from the camera
LANTERNS = [(122, 872, 14), (306, 800, 21), (412, 876, 32), (474, 806, 48), (527, 856, 74)]


def final(zoom=1.0, centre=(W / 2, H / 2), text=True):
    fr = Frame(1.6, .640, zoom, centre)
    more = 1 if zoom == 1 else 2
    stars(fr)
    fan(fr, (-33, 0, -14), [2, 11, 20, 28], 51, 2.0, 3.6, 31)
    fan(fr, (-33, 0, -14), [6.5, 15.5, 24], 49, 1.9, 3.6, 32, RED)
    # crown: gold willows far behind and high above the castle, falling on both sides of it
    shell(fr, (0, 76, -90), 30, 150, 3.0, 2.75, PALE, GOLD, AMBER * .7, 3.9, 41, k=1.35, g=5.0, m=190, power=.9, s=.85)
    shell(fr, (-33, 71, -90), 18, 100, 2.9, 2.6, PALE, GOLD, AMBER * .7, 3.6, 42, k=1.35, g=4.8, m=170, mirror_x=True, power=.9, s=.85)
    for x, y, R, c, sd in ((-86, 57, 3.6, ROSE, 51),):
        shell(fr, (x, y, -60), R, 36, 1.1, .8, PALE, c, c * .4, 1.6, sd, mirror_x=True)
    water(fr)
    model(fr, "castle", 420000 * more, np.zeros(3), bias=.24, boost=2.0, s=.75, mirror=.16, dark=.97, free=.80)
    for side in (1, -1):
        shore(fr, side, LANTERNS, 70 + side)
        for i, (x, y, d) in sorted(enumerate(LANTERNS), key=lambda q: -q[1][2]):
            y = y + (0, 14, -12, 10, -6)[i] * (side > 0)                  # each floats in its own rhythm
            x = x if side < 0 else W - x
            model(fr, "lantern", int(16000 * more * min(1, (30 / d) ** 1.2)) + 1500, fr.at(x, y, d), yaw=17 * i + 40 * side, tilt=(2, -3, 2, -2, 1)[i] * side,
                  boost=1.9, s=.85, bias=.03, dark=.95, reflect=(.07, 3.0))
        for i, (x, d, yaw, tilt) in sorted(enumerate(LOTUS), key=lambda q: -q[1][1]):
            x, d = x + .06 * d * .1 * np.sin(i * 2.1 + side), d * (1 + .025 * np.sin(i * 3.7 + side * 1.3))
            model(fr, "lotus", int(26000 * more * min(1, (12 / d) ** 1.2)) + 1200, fr.lake(side * x, d), yaw=yaw * side, tilt=tilt * side,
                  boost=2.5, s=.85, bias=.012, dark=.95, reflect=(.30, .20))
            flame(fr, fr.lake(side * x, d) + [0, .30, 0], .20, .50, 300 + i)
    d = 19.5
    rings(fr, CAM - d)
    model(fr, "sheep", 160000 * more, fr.lake(0, d), clip="cheer", t=.0, boost=1.9, s=.85, rim=.15, bias=.03, dark=.97, reflect=(.20, .10))
    if not text:
        return fr
    box = {}
    for side, x, k in (("left", 384, 3), ("right", W - 384, 4)):
        for i in range(k):                                # both columns: same size, same top, same bottom
            box[side, i] = words(fr, f"{side}{i}", x, 248 + 264 * i / (k - 1), 74, PALE, 2.0, s=.75, seed=60 + i, dark=.985, spread=30)
    box["title"] = words(fr, "title", W / 2, 1232, 196, GOLD * .7 + PALE * .3, 1.7, s=.9, dark=.92)
    box["closing"] = words(fr, "closing", W / 2, 1364, 80, PALE, 2.0, s=.75, dark=.92)
    for k, b in box.items():
        print("  ", k, "x %.0f..%.0f y %.0f..%.0f" % b)
        assert b[0] > 70 and b[1] < W - 70 and b[2] > 0 and b[3] < H - 30, k
    return fr


if __name__ == "__main__":
    for name in sys.argv[1:] or ["final", "detail"]:
        fr = final() if name == "final" else final(1.72, (762, 985), text=False)
        im = fr.develop()
        save(dict(final="castle-final.png", detail="lake-detail.png")[name], im)
        print("   near white: %.2f %% of the frame, darker than 12 %% grey: %.0f %%" % (fr.white * 100, (im.max(-1) < .12).mean() * 100))
