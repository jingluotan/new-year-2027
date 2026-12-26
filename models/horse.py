"""Foal of design/look-v1/horse-b.png and look-v2/horse-turnaround.png.
Run: blender -b --factory-startup -P models/horse.py
"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *

rng = np.random.default_rng(2026)

# ---------------------------------------------------------------- palette (sRGB, from the approved image)
BODY = srgb("8dabd8")
PEARL = srgb("f2f7ff")
SILVER = srgb("b9d2f2")
ROSE = srgb("f0bfae")
ROSE_HOT = srgb("f0c4a0")
HOOF = srgb("e8b49a")
BLUSH = srgb("f8c6aa")
DARK = srgb("05070f")

# ---------------------------------------------------------------- skeleton
B = {
    "root": (None, (0, .78, 0)),
    "hips": ("root", (0, .84, -.06)),
    "chest": ("root", (0, .84, .02)),
    "neck1": ("chest", (0, .88, .27)),
    "neck2": ("neck1", (0, 1.06, .37)),
    "head": ("neck2", (0, 1.24, .47)),
    "ear_l": ("head", (.095, 1.41, .455)),
    "ear_r": ("head", (-.095, 1.41, .455)),
    "forelock1": ("head", (0, 1.435, .50)),
    "forelock2": ("forelock1", (.02, 1.43, .60)),
}
for s, x in (("l", 1), ("r", -1)):
    B[f"fore1_{s}"] = ("chest", (.115 * x, .76, .27))
    B[f"fore2_{s}"] = (f"fore1_{s}", (.115 * x, .585, .235))
    B[f"fore3_{s}"] = (f"fore2_{s}", (.115 * x, .384, .262))
    B[f"fore4_{s}"] = (f"fore3_{s}", (.115 * x, .125, .266))
    B[f"hind1_{s}"] = ("hips", (.115 * x, .80, -.24))
    B[f"hind2_{s}"] = (f"hind1_{s}", (.122 * x, .60, -.19))
    B[f"hind3_{s}"] = (f"hind2_{s}", (.115 * x, .41, -.395))
    B[f"hind4_{s}"] = (f"hind3_{s}", (.115 * x, .125, -.416))

TAIL = spline([(0, .955, -.425), (0, .965, -.56), (0, .86, -.72), (0, .70, -.86), (0, .58, -1.02), (0, .52, -1.20)], 7)
for i in range(6):
    B[f"tail{i + 1}"] = ("hips" if i == 0 else f"tail{i}", TAIL[i])

# mane locks: parent bone, centre line from the crest backwards
LOCKS = [
    ("head", [(0, 1.445, .44), (.02, 1.50, .27), (.03, 1.44, .06), (.03, 1.45, -.15)], .058),
    ("neck2", [(0, 1.38, .36), (.03, 1.40, .18), (.05, 1.29, -.05), (.05, 1.27, -.32)], .062),
    ("neck2", [(0, 1.27, .285), (.04, 1.25, .13), (.06, 1.14, -.02), (.06, 1.15, -.21)], .055),
    ("neck1", [(0, 1.15, .235), (.04, 1.12, .12), (.055, 1.055, .02), (.05, 1.07, -.08)], .040),
]
LOCKS = [(p, spline(k, 4), k, w) for p, k, w in LOCKS]
for i, (par, J, _, _) in enumerate(LOCKS):
    for j in range(3):
        B[f"mane{i + 1}_{j + 1}"] = (par if j == 0 else f"mane{i + 1}_{j}", J[j])

rig = Rig(B)
names = rig.names

# ---------------------------------------------------------------- body
F = Field()
F.add("chest", ell((0, .765, .20), (.205, .235, .245)))
F.add("chest", ell((0, .80, .31), (.155, .18, .15)), .06)
F.add("root", ell((0, .755, 0), (.205, .215, .26)), .06)
F.add("hips", ell((0, .785, -.23), (.205, .22, .225)), .06)
F.add("neck1", cone((0, .87, .27), (0, 1.06, .375), .185, .150, .80), .10)
F.add("neck2", cone((0, 1.06, .375), (0, 1.26, .48), .150, .128, .85), .05)
# head: round skull, deep cheeks, tapering to a small rounded muzzle
H = [ell((0, 1.285, .545), (.153, .153, .156)),
     ell((.052, 1.205, .530), (.100, .112, .118)), ell((-.052, 1.205, .530), (.100, .112, .118)),
     cone((0, 1.275, .605), (0, 1.108, .750), .118, .082),
     ell((0, 1.105, .665), (.072, .066, .105), 25),
     ell((0, 1.085, .770), (.088, .076, .082), 25),
     ell((0, 1.042, .738), (.052, .034, .054), 25)]
for h, k in zip(H, (.06, .07, .07, .08, .05, .05, .035)):
    F.add("head", h, k)
for s, x in (("l", 1), ("r", -1)):
    P = {k: np.array(B[f"{k}_{s}"][1]) for k in ("fore1", "fore2", "fore3", "fore4", "hind1", "hind2", "hind3", "hind4")}
    F.add(f"fore1_{s}", cone(P["fore1"], P["fore2"], .098, .076), .06)
    F.add(f"fore2_{s}", cone(P["fore2"], P["fore3"], .074, .047), .05)
    F.add(f"fore3_{s}", cone(P["fore3"], P["fore4"], .046, .040), .02)
    F.add(f"fore3_{s}", ell(P["fore3"] + [0, .004, .004], (.050, .052, .052)), .03)
    F.add(f"fore4_{s}", cone(P["fore4"], P["fore4"] + [0, -.055, .022], .047, .044), .03)
    F.add(f"hind1_{s}", cone(P["hind1"], P["hind2"], .145, .108), .07)
    F.add(f"hind1_{s}", ell((.100 * x, .73, -.305), (.100, .165, .145)), .07)
    F.add(f"hind2_{s}", cone(P["hind2"], P["hind3"], .100, .052), .05)
    F.add(f"hind3_{s}", cone(P["hind3"], P["hind4"], .048, .041), .02)
    F.add(f"hind3_{s}", ell(P["hind3"] + [0, .008, -.008], (.047, .055, .054)), .03)
    F.add(f"hind4_{s}", cone(P["hind4"], P["hind4"] + [0, -.055, .022], .048, .045), .03)

mesh = Mesh(names)
v, f = F.mesh((-.30, .02, -.55), (.30, 1.55, .90), .0125)
w = F.weights(v, names, .022)
w = relax(w, f, 14)
soft = smooth(.60, .74, v[:, 1] + .10 * smooth(.05, -.10, v[:, 2])) * (1 - smooth(.30, .42, v[:, 2]))        # long, soft bending of the back
w = w * (1 - soft[:, None]) + relax(w, f, 70) * soft[:, None]


def body_w(p):
    return nearest_weights(p, v, w)


EYE = np.array([.136, 1.262, .622])          # projected onto the head below
BLU = np.array([.150, 1.165, .570])
col = np.tile(BODY, (len(v), 1))
alpha = np.full(len(v), .30)
spark = rng.random(len(v))
col = mix(col, PEARL, .75 * (spark > .86) + .12)
on_head = w[:, names.index("head")]
# white star on the forehead and a soft light down the nose
star = np.exp(-(((v - [0, 1.355, .675]) / [.030, .055, .06]) ** 2).sum(1))
nose = np.exp(-(((v[:, 0]) / .018) ** 2)) * smooth(1.10, 1.32, v[:, 1]) * smooth(.60, .66, v[:, 2]) * .5
lit = np.clip(star + nose, 0, 1) * (on_head > .5)
col = mix(col, PEARL, lit)
alpha = alpha + .7 * lit
# warm muzzle
mz = np.exp(-(((v - [0, 1.10, .80]) / [.08, .05, .05]) ** 2).sum(1)) * .55
col = mix(col, ROSE, mz)
# lower legs a little denser so that they stay readable while they move
alpha = np.maximum(alpha, .30 + .30 * smooth(.62, .35, v[:, 1]))
for x in (1, -1):
    m = np.array([x, 1, 1])
    e = F.project((EYE * m)[None])[0]
    b = F.project((BLU * m)[None])[0]
    de = np.linalg.norm(v - e, axis=1)
    db = np.linalg.norm(v - b, axis=1)
    t = np.exp(-(db / .034) ** 2)
    col = mix(col, BLUSH, np.clip(t * 1.5, 0, 1))
    alpha = np.maximum(alpha, t)
    alpha[de < .054] = 0                      # the eye has its own geometry
    col[de < .054] = DARK
mesh.add(v, f, col, alpha, w)


def head_tube(P, r, c, a=1.0, lift=.002, sides=5, closed=False, times=3):
    P = F.project(np.asarray(P, float), lift=lift)
    tv, tf = tube(P, r, sides, closed)
    mesh.add(tv, tf, c, a, "head", times)


for x in (1, -1):
    m = np.array([x, 1, 1])
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    # iris disc: a few faint blue points, so that the eye reads as dark glass, not as a hole
    pv, pf, rad = patch(F, EYE * m, None, np.stack([.046 * np.cos(a), .053 * np.sin(a)], 1), 6, .003)
    mesh.add(pv, pf, mix(DARK, SILVER * .5, smooth(.026, .046, rad)), .5, "head")
    ring, _, _ = patch(F, EYE * m, None, np.stack([.048 * np.cos(a), .055 * np.sin(a)], 1), 1, .003)
    tv, tf = tube(ring[1:], .0034, 5, True)
    mesh.add(tv, tf, SILVER, 1, "head", 2)
    # catch lights
    n = F.grad(F.project((EYE * m)[None]))[0]
    for off, r in (((.004 * x, .017, .006), .0085),):
        c = F.project((EYE * m + off)[None], lift=.006)[0]
        sv, sf = sphere(c, r, 10, 7)
        mesh.add(sv, sf, np.ones(3), 1, "head", 7)
    # blush: its own soft patch, dense in the middle
    bv, bf, rad = patch(F, BLU * m, None, np.stack([.052 * np.cos(a), .050 * np.sin(a)], 1), 6, .002)
    mesh.add(bv, bf, BLUSH, np.exp(-(rad / .026) ** 2), "head", 3)
    # nostril ring
    c = F.project(np.array([[.044 * x, 1.105, .850]]))[0]
    nv, _, _ = patch(F, c, None, np.stack([.013 * np.cos(a), .018 * np.sin(a)], 1), 1, .002)
    tv, tf = tube(nv[1:], .0032, 4, True)
    mesh.add(tv, tf, ROSE, 1, "head", 3)
    # lash line
    lash = [EYE * m + d * m for d in (np.array([.0, .044, -.040]), np.array([.0, .061, -.012]), np.array([.0, .056, .024]))]
    head_tube(spline(lash, 9), np.array([.002, .003, .0035, .004, .004, .004, .0035, .003, .002]), SILVER, times=1)
# star on the forehead
a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
sv, sf, rad = patch(F, (0, 1.345, .69), None, np.stack([.040 * np.cos(a), .070 * np.sin(a)], 1), 6, .002)
mesh.add(sv, sf, PEARL, np.exp(-(rad / .032) ** 2), "head", 2)
# smile, all the way round the muzzle
sm = [(.082, 1.066, .765), (.066, 1.046, .800), (.036, 1.036, .830), (0, 1.033, .838)]
sm = sm + [(-x, y, z) for x, y, z in sm[-2::-1]]
head_tube(spline(sm, 25), .0028, SILVER, times=2)

# muscle lines from the drawing: jaw, shoulder, haunch, elbow
for x in (1, -1):
    m = np.array([x, 1, 1])
    for keys, r in (
        ([(.12, 1.31, .43), (.14, 1.20, .425), (.13, 1.12, .47), (.09, 1.085, .56)], .0034),
        ([(.17, .93, .30), (.20, .80, .37), (.17, .66, .36), (.12, .58, .30)], .0030),
        ([(.20, .84, -.06), (.22, .72, -.07), (.20, .61, -.10), (.14, .56, -.14)], .0032),
        ([(.18, .66, .13), (.17, .59, .15), (.13, .52, .17)], .0028)):
        P = F.project(spline([np.array(k) * m for k in keys], 18), lift=.001)
        tv, tf = tube(P, r * np.sin(np.linspace(.25, np.pi - .25, 18)) ** .5, 4)
        mesh.add(tv, tf, SILVER, 1, body_w(tv), 2)

# hooves
for s, x in (("l", 1), ("r", -1)):
    for leg in ("fore", "hind"):
        c = np.array(B[f"{leg}4_{s}"][1])
        a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        rows = []
        for y, r, dz in ((.082, .047, .018), (.055, .053, .026), (.028, .058, .034), (.004, .062, .040), (0, .058, .040), (0, .03, .040)):
            rows.append(np.stack([c[0] + r * .92 * np.cos(a), np.full(20, y) + (.010 * np.sin(a) * (y > .05)), c[2] + dz + r * np.sin(a)], 1))
        hv = np.concatenate(rows + [[[c[0], 0, c[2] + .04]]])
        hf = []
        for i in range(len(rows) - 1):
            for j in range(20):
                p, q = i * 20 + j, i * 20 + (j + 1) % 20
                hf += [[p, q, q + 20], [p, q + 20, p + 20]]
        L = (len(rows) - 1) * 20
        hf += [[L + j, L + (j + 1) % 20, len(hv) - 1] for j in range(20)]
        hf = np.array(hf)
        ca, cb, cc = (hv[hf[:, i]] for i in range(3))
        if np.einsum("ij,ij->", np.cross(cb - ca, cc - ca), (ca + cb + cc) / 3 - hv.mean(0)) < 0:
            hf = hf[:, ::-1]
        mesh.add(hv, hf, HOOF, 1, f"{leg}4_{s}")
        for k, cl in ((0, ROSE), (3, ROSE_HOT)):
            tv, tf = tube(rows[k], .0045, 5, True)
            mesh.add(tv, tf, cl, 1, f"{leg}4_{s}")

# ears: cupped leaf, two skins, bright rim
for s, x in (("l", 1), ("r", -1)):
    base = np.array([.092 * x, 1.395, .455])
    tip = np.array([.128 * x, 1.600, .485])
    axis = tip - base
    face = np.array([.45 * x, -.05, .9])                        # the opening looks forward and outward
    side = np.cross(axis, face)
    side /= np.linalg.norm(side)
    face = np.cross(side, axis)
    face /= np.linalg.norm(face)
    nu, nvv = 13, 15
    t = np.linspace(0, 1, nvv)
    half = .050 * np.sin(np.pi * np.clip(t * .80 + .20, 0, 1)) ** .75
    half[-1] = .001
    u = np.linspace(-1, 1, nu)
    front = base + t[:, None, None] * axis + (u[None, :, None] * half[:, None, None]) * side \
        + ((u[None, :] ** 2 - .75) * half[:, None])[..., None] * face * .75
    back = front - face * (.010 * (1 - u[None, :, None] ** 2) + .001) * np.minimum(1, half / .02)[:, None, None]
    grid = []
    for i in range(nvv - 1):
        for j in range(nu - 1):
            p = i * nu + j
            grid += [[p, p + 1, p + nu + 1], [p, p + nu + 1, p + nu]]
    grid = np.array(grid)
    for sheet, sign, cl, al in ((front, 1, mix(BODY, ROSE, np.full(1, .45))[0], .35), (back, -1, SILVER, .35)):
        V = sheet.reshape(-1, 3)
        nn = np.cross(V[grid[:, 1]] - V[grid[:, 0]], V[grid[:, 2]] - V[grid[:, 0]]).sum(0)
        g = grid if (nn @ face) * sign > 0 else grid[:, ::-1]
        mesh.add(V, g, cl, al, f"ear_{s}")
    rim = np.concatenate([front[:, 0], front[::-1, -1][1:]])
    tv, tf = tube(rim, .0045, 5)
    mesh.add(tv, tf, PEARL, 1, f"ear_{s}", 2)


# ---------------------------------------------------------------- mane, forelock, tail: ribbons of fine strands
def strands(keys, bones, parent_w, n, spread, rose, r0=.0024, root=None, wave=.020, steps=22, splay=1.0):
    """keys: centre line; bones: chain bones; root(u) -> start point for strand position u in -1..1."""
    C = spline(keys, steps)
    t = np.linspace(0, 1, steps)
    J = np.array([rig.pos[b] for b in bones])
    # bone coordinate along the lock
    sj = np.array([t[np.argmin(np.linalg.norm(C - j, axis=1))] for j in J])
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    X = np.array([1.0, 0, 0])
    N = np.cross(T, X)                                  # in the side plane, across the lock
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    N = N * np.sign(N[steps // 2] @ [0, 1, 0] or 1)
    env = (.45 + .55 * np.sin(np.pi * np.clip(t * .95 + .08, 0, 1))) * (1 - .35 * t)
    for i in range(n):
        u = -1 + 2 * (i + .5) / n + rng.normal() * .06
        z = rng.normal() * .55
        end = .72 + .28 * rng.random() + .10 * (abs(u) < .4)
        end = min(end, 1.0)
        ph = 1.1 * u + rng.normal() * .25
        amp = wave * (.6 + .6 * rng.random())
        off = (u * spread * env * (1 + .25 * splay * t))[:, None] * N \
            + (z * spread * .75 * env)[:, None] * X \
            + (amp * np.sin(2.2 * np.pi * t + ph) * t)[:, None] * N \
            + (.6 * amp * np.cos(2.0 * np.pi * t + 2 * z) * t)[:, None] * X
        # tips flick outwards
        off += (np.sign(u) * .030 * abs(u) * smooth(.70, 1.0, t) * splay)[:, None] * N
        P = C + off
        if root is not None:
            k = smooth(.20, 0, t)[:, None]
            P = P * (1 - k) + (root(u, z) + (C - C[0])) * k
        P = spline(P[t <= end][::2] if end < 1 else P[::2], steps)
        tt = t * end
        r = r0 * (.55 + .45 * np.sin(np.pi * np.clip(.15 + .8 * t, 0, 1))) * (1 - .75 * t ** 3)
        tv, tf = tube(P, r, 4)
        ts = np.concatenate([np.repeat(tt, 4), tt[:1], tt[-1:]])
        W = np.zeros((len(tv), len(names)))
        x = np.interp(ts, np.append(sj, 1.0), np.arange(len(bones) + 1.0)) - .5     # bone centres at integers
        lo = np.clip(np.floor(x), 0, len(bones) - 1).astype(int)
        hi = np.minimum(lo + 1, len(bones) - 1)
        fr = np.clip(x - lo, 0, 1)
        idx = np.array([names.index(b) for b in bones])
        np.add.at(W, (np.arange(len(tv)), idx[lo]), 1 - fr)
        np.add.at(W, (np.arange(len(tv)), idx[hi]), fr)
        k = smooth(.14, 0, ts)[:, None]
        W = W * (1 - k) + (body_w(tv) if parent_w is None else parent_w) * k
        warm = np.clip(rose(u) * .75 + smooth(.45, 1.0, ts) * .75 + rng.normal() * .10, 0, 1)
        cl = mix(mix(SILVER, PEARL, np.full(1, rng.random() * .6))[0], ROSE if rng.random() < .6 else ROSE_HOT, warm)
        mesh.add(tv, tf, cl, 1, W)


crest = spline([(0, 1.15, .215), (0, 1.27, .275), (0, 1.38, .36), (0, 1.445, .47)], 60)


def crest_root(centre, half):
    i0 = np.argmin(np.linalg.norm(crest - centre, axis=1))

    def g(u, z):
        i = int(np.clip(i0 + u * half, 0, 59))
        p = crest[i] + [z * .018, 0, 0]
        return F.project(p[None], lift=-.002)[0]
    return g


for i, (par, J, keys, wd) in enumerate(LOCKS):
    strands(keys, [f"mane{i + 1}_{j + 1}" for j in range(3)], None, (22, 24, 18, 12)[i], wd,
            lambda u, i=i: (.8, .6, .4, .3)[i] * (.6 + .4 * u) if i else .75, root=crest_root(np.array(keys[0]), 12), wave=.026)
strands([(0, 1.445, .47), (.03, 1.475, .57), (.085, 1.425, .635), (.135, 1.375, .600), (.180, 1.355, .555)],
        ["forelock1", "forelock2"], None, 14, .034, lambda u: .55, wave=.012, splay=1.4)
strands([(0, 1.44, .48), (-.02, 1.475, .575), (-.055, 1.43, .655), (-.085, 1.375, .690)],
        ["forelock1", "forelock2"], None, 8, .026, lambda u: .75, wave=.012, splay=1.4)
strands([(0, .955, -.425), (0, .965, -.56), (0, .86, -.72), (0, .70, -.86), (0, .58, -1.02), (0, .52, -1.20)],
        [f"tail{i + 1}" for i in range(6)], None, 40, .135, lambda u: .8 * smooth(.1, .9, u) + .10, r0=.0027, wave=.045, steps=26,
        root=lambda u, z: np.array([z * .030, .935 + .042 * u, -.415 - .012 * u]))


# ---------------------------------------------------------------- posing
def ang(v2):
    return np.arctan2(v2[..., 1], v2[..., 0])            # vectors are (y, z); positive = +y towards +z


def r2(a, v2):
    c, s = np.cos(a), np.sin(a)
    return np.array([c * v2[0] - s * v2[1], s * v2[0] + c * v2[1]])


def yz(p):
    return np.array([p[1], p[2]])


def ik(a, c, l1, l2, bend):
    """Middle joint of a two-bone chain in the side plane, and the reachable end point."""
    d = c - a
    D = np.linalg.norm(d)
    m = np.clip(D, abs(l1 - l2) + 1e-3, (l1 + l2) * .995)
    d = d / D
    x = (l1 ** 2 - l2 ** 2 + m ** 2) / (2 * m)
    h = np.sqrt(max(l1 ** 2 - x ** 2, 0))
    n = np.array([-d[1], d[0]])
    if n[1] * bend < 0:
        n = -n
    return a + d * x + n * h, a + d * m


# Pose vector: body = dy, dz, pitch, flex, neck, head, yaw, roll ; each leg = foot z, foot y (fetlock), toe, aux
LEGS = ("fore_l", "fore_r", "hind_l", "hind_r")
NB = 8


def stand():
    p = np.zeros(NB + 16)
    for i, l in enumerate(LEGS):
        k, s = l.split("_")
        q = rig.pos[f"{k}4_{s}"]
        p[NB + 4 * i:NB + 4 * i + 4] = (q[2], q[1], 0, 0)
    p[0] = -.006
    return p


def solve(p, yawtail=0):
    dy, dz, pitch, flex, neck, head, yaw, roll = p[:NB]
    P = {"root": {"R": euler(pitch, 0, roll), "t": (0, dy, dz)},
         "hips": {"R": euler(-flex)}, "chest": {"R": euler(.6 * flex)}}
    gch = pitch + .6 * flex
    P["neck1"] = {"R": euler(.55 * neck - .35 * gch, yaw * .3)}
    P["neck2"] = {"R": euler(.45 * neck - .20 * gch, yaw * .3)}
    P["head"] = {"R": euler(head - neck * .6 - .25 * gch, yaw * .4)}
    flat = {**P, "root": {"R": euler(pitch), "t": (0, dy, dz)}}      # legs are solved in the side plane, without roll
    W = rig.world(flat)
    for i, l in enumerate(LEGS):
        z, y, toe, aux = p[NB + 4 * i:NB + 4 * i + 4]
        k, s = l.split("_")
        b = [f"{k}{j}_{s}" for j in range(1, 5)]
        r = [yz(rig.pos[n]) for n in b]
        par = "chest" if k == "fore" else "hips"
        A, o = W[par]
        base = np.radians(pitch + (.6 * flex if k == "fore" else -flex))
        j0 = yz(o + A @ (rig.pos[b[0]] - rig.pos[par]))
        foot = np.array([y, z])
        aux = np.radians(aux)
        if k == "fore":
            a1 = aux + .5 * base
            e = j0 + r2(a1, r[1] - r[0])
            kn, ft = ik(e, foot, np.linalg.norm(r[2] - r[1]), np.linalg.norm(r[3] - r[2]), 1)
            g = [a1, ang(kn - e) - ang(r[2] - r[1]), ang(ft - kn) - ang(r[3] - r[2])]
        else:
            hk = foot + r2(aux, r[2] - r[3])
            st, hk = ik(j0, hk, np.linalg.norm(r[1] - r[0]), np.linalg.norm(r[2] - r[1]), 1)
            g = [ang(st - j0) - ang(r[1] - r[0]), ang(hk - st) - ang(r[2] - r[1]), aux]
        g.append(np.radians(toe))
        prev = base
        for n, a in zip(b, g):
            P[n] = {"R": rot_x(a - prev)}
            prev = a
    return P


# ---------------------------------------------------------------- gallop
RUN_T = .60
STANCE, STRIDE = .27, .50
OFFSET = {"hind_l": 0.0, "hind_r": .13, "fore_l": .46, "fore_r": .60}
START = .17                                              # clip time 0: hind feet under the body, forelegs lifted
FORE = [  # leg phase, foot z, foot y, toe (+ = folded back), shoulder
    (0, .50, .125, -4, -26), (.09, .333, .125, 0, -10), (.18, .167, .125, 6, 6), (.27, .00, .130, 26, 20),
    (.37, -.06, .27, 75, 18), (.50, .13, .39, 105, 0), (.64, .36, .43, 85, -22), (.78, .64, .44, 34, -42), (.90, .68, .28, -6, -42)]
HIND = [  # leg phase, foot z, foot y, toe, cannon
    (0, -.08, .125, -6, -22), (.09, -.247, .125, 0, -4), (.18, -.413, .125, 5, 16), (.27, -.58, .130, 26, 40),
    (.38, -.82, .25, 66, 60), (.52, -.62, .40, 95, 80), (.68, -.27, .33, 50, 42), (.82, -.02, .24, 5, 2), (.92, .00, .16, -10, -20)]
BODY_K = [  # cycle phase: dy, dz, pitch (+ nose down), flex, neck, head
    (.00, .010, .0, 2, 10, -4, 2), (.13, -.045, .0, -5, 6, -8, 3), (.28, -.020, .0, -10, -4, -4, 4),
    (.42, .045, .0, -5, -11, 6, -2), (.56, -.005, .0, 4, -7, 12, -5), (.70, -.045, .0, 8, 2, 8, -4), (.86, .055, .0, 7, 10, 0, 0)]


def run_pose(ph):
    p = np.zeros(NB + 16)
    p[:6] = curve(BODY_K, ph, 1.0)
    p[6] = 1.5 * np.sin(2 * np.pi * ph)
    p[7] = 1.5 * np.sin(2 * np.pi * ph + 1)
    for i, l in enumerate(LEGS):
        q = (ph - OFFSET[l]) % 1.0
        p[NB + 4 * i:NB + 4 * i + 4] = curve(FORE if l[0] == "f" else HIND, q, 1.0)
        if q <= STANCE:                                   # planted: exactly on the ground, constant speed
            p[NB + 4 * i] = (.50 if l[0] == "f" else -.08) - STRIDE * q / STANCE
            p[NB + 4 * i + 1] = .125
    return p


# ---------------------------------------------------------------- stepping on the spot
def step_pose(ph):
    """Light diagonal trot on the spot, ph = strides."""
    p = stand()
    s2 = np.cos(4 * np.pi * ph)
    p[0] = .002 - .008 * s2
    p[2] = 1.2 * np.sin(4 * np.pi * ph)
    p[3] = 1.5 * s2
    p[4] = -3 + 4 * np.sin(4 * np.pi * ph + .8)
    p[5] = 2 + 3 * np.sin(4 * np.pi * ph)
    p[6] = 5 * np.sin(2 * np.pi * ph)
    p[7] = 1.6 * np.sin(2 * np.pi * ph)
    for i, l in enumerate(LEGS):
        q = (ph + (0 if l in ("fore_l", "hind_r") else .5)) % 1
        up = np.sin(np.pi * np.clip(q / .5, 0, 1)) ** 2
        z0, y0 = stand()[NB + 4 * i:NB + 4 * i + 2]
        if l[0] == "f":
            p[NB + 4 * i:NB + 4 * i + 4] = (z0 + .06 * up, y0 + .20 * up, 70 * up, -26 * up)
        else:
            p[NB + 4 * i:NB + 4 * i + 4] = (z0 + .05 * up, y0 + .15 * up, 38 * up, 26 * up)
    return p


# ---------------------------------------------------------------- secondary motion
def make_chains():
    ch = [Chain(rig, [f"tail{i + 1}" for i in range(6)], TAIL[6], 420, 13)]
    for i, (_, J, _, _) in enumerate(LOCKS):
        ch.append(Chain(rig, [f"mane{i + 1}_{j + 1}" for j in range(3)], J[3], 520, 15))
    ch.append(Chain(rig, ["forelock1", "forelock2"], (.075, 1.36, .65), 900, 22))
    for s, x in (("l", 1), ("r", -1)):
        ch.append(Chain(rig, [f"ear_{s}"], (.128 * x, 1.60, .485), 1500, 34))
    return ch


def bent(rest, deg, base=0):
    """Rest shape curled by deg per joint in the side plane (+ lifts something that points backwards)."""
    d = np.diff(rest, axis=0)
    out = [rest[0]]
    for i, s in enumerate(d):
        out.append(out[-1] + rot_x(np.radians(base + deg * (i + 1))) @ s)
    return np.array(out)


def simulate(params, lift, push=None, loop=False, warm=4, start=None):
    """params: pose vectors per frame; lift(t01) -> (tail, mane) curl. Returns full poses, chain state."""
    chains = make_chains()
    rests = [c.rest.copy() for c in chains]
    if start:
        for c, (x, vv) in zip(chains, start):
            c.x, c.v = x.copy(), vv.copy()
    base = [solve(p) for p in params]
    Ws = [rig.world(b) for b in base]
    n = len(params)
    out = [None] * n
    rounds = warm if loop else 1
    states = None
    for r in range(rounds):
        for i in range(n):
            tl, mn = lift(i / max(n - 1, 1))
            for j, c in enumerate(chains):
                c.rest = bent(rests[j], tl if j == 0 else mn if j <= 4 else 0, 2.4 * tl if j == 0 else 0)
            prev = Ws[i - 1] if (i > 0 or loop) else Ws[0]
            for c in chains:
                c.step(prev, Ws[i], 1 / FPS, push=(0, 0, 0) if push is None else push(i / max(n - 1, 1)))
            pose = dict(base[i])
            for j, c in enumerate(chains):
                keep, c.rest = c.rest, rests[j]
                c.write(Ws[i], pose)
                c.rest = keep
            out[i] = pose
            if i == 0:
                states = [(c.x.copy(), c.v.copy()) for c in chains]
    return out, states


CHAIN_BONES = [n for n in names if n.startswith(("tail", "mane", "forelock", "ear"))]


def blend(A, C, k):
    """Blend the chain bones of pose A towards pose C."""
    out = dict(A)
    for b in CHAIN_BONES:
        qa, qc = quat(A[b]["R"]), quat(C[b]["R"])
        if qa @ qc < 0:
            qc = -qc
        q = qa * (1 - k) + qc * k
        w_, x, y, z = q / np.linalg.norm(q)
        out[b] = {"R": np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w_), 2 * (x * z + y * w_)],
                                 [2 * (x * y + z * w_), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w_)],
                                 [2 * (x * z - y * w_), 2 * (y * z + x * w_), 1 - 2 * (x * x + y * y)]])}
    return out


def clips():
    out = {}
    n = round(RUN_T * FPS)
    RUN_LIFT = (9, 1)
    run, st = simulate([run_pose(START + i / n) for i in range(n)], lambda t: RUN_LIFT, loop=True, warm=8)
    out["run"] = run + [run[0]]
    P0 = run_pose(START)

    # step: four strides; the first and last moments pass through the start pose of run
    T = 2.4
    n = round(T * FPS)
    par = []
    for i in range(n):
        t = i / FPS
        k = max(1 - smooth(0, .34, t), smooth(T - .34, T, t))
        par.append(step_pose(4 * t / T) * (1 - k) + P0 * k)
    ease = lambda t: max(1 - smooth(0, .2, t), smooth(.8, 1, t))
    stp, _ = simulate(par, lambda t: (9 * ease(t) - 9 * (1 - ease(t)), 1 * ease(t) - 5 * (1 - ease(t))), loop=True, warm=3)
    stp = stp + [stp[0]]
    for i in range(n + 1):
        t = i / FPS
        stp[i] = blend(stp[i], run[0], max(1 - smooth(0, .25, t), smooth(T - .25, T, t)))
    out["step"] = stp

    # leap: gather, drive off the hind legs, long stretched flight that is held
    def key(t, body, fl, fr, hl, hr):
        return (t, *body, *fl, *fr, *hl, *hr)
    K = [
        (0.0, *P0),
        key(.24, (-.12, -.05, 4, 15, 4, 4, 0, 0), (.36, .125, 0, -16), (.28, .125, 0, -8), (-.16, .125, 0, 2), (-.22, .125, 0, 8)),
        key(.44, (.03, .02, -20, 3, -8, 8, 0, 0), (.44, .42, 95, -26), (.38, .46, 105, -20), (-.34, .125, 6, 24), (-.42, .125, 10, 30)),
        key(.62, (.26, .10, -19, -10, 6, 2, 0, 0), (.66, .74, 60, -42), (.62, .66, 75, -38), (-.62, .22, 35, 46), (-.68, .20, 40, 50)),
        key(.86, (.46, .16, -9, -13, 14, -6, 0, 0), (.80, .80, 12, -46), (.76, .70, 20, -44), (-.86, .54, 78, 70), (-.88, .46, 80, 70)),
        key(1.15, (.52, .18, -4, -12, 15, -8, 0, 0), (.80, .74, 14, -46), (.76, .64, 22, -44), (-.88, .60, 82, 74), (-.89, .52, 84, 74)),
        key(1.40, (.53, .18, -3, -12, 15, -8, 0, 0), (.80, .73, 14, -46), (.76, .63, 22, -44), (-.88, .61, 82, 74), (-.89, .53, 84, 74)),
    ]
    n = round(1.40 * FPS)
    par = [curve(K, i / FPS) for i in range(n + 1)]
    out["leap"], _ = simulate(par, lambda t: (9 - 3 * smooth(.3, .8, t), 1 + 1 * smooth(.3, .8, t)), start=st)
    out["leap"][0] = run[0]

    # bow: settle, one foreleg reaches forward, the other folds, the chest sinks and the head goes down; then rise
    S = stand()
    bw = S.copy()
    bw[:NB] = (-.12, -.05, 17, -2, 34, 22, 0, 0)
    bw[NB:NB + 4] = (.66, .125, -14, -46)                 # left foreleg stretched out
    bw[NB + 4:NB + 8] = (.02, .13, 82, 2)                 # right foreleg folded under
    bw[NB + 8:NB + 12] = (-.42, .125, 0, 6)
    bw[NB + 12:NB + 16] = (-.36, .125, 0, 0)
    mid = S * .5 + bw * .5
    mid[NB + 1] += .10
    mid[NB + 5] += .06
    low = bw.copy()
    low[0] -= .012
    low[4] += 3
    K = [(0.0, *P0), (.45, *S), (.62, *S), (1.0, *mid), (1.45, *bw), (1.85, *low), (2.2, *bw), (2.65, *mid), (3.1, *S), (3.3, *S)]
    n = round(3.3 * FPS)
    par = [curve(K, i / FPS) for i in range(n + 1)]
    dn = lambda t: smooth(0, .2, t)
    out["bow"], _ = simulate(par, lambda t: (9 - 20 * dn(t), 1 - 6 * dn(t)), start=st)
    out["bow"][0] = run[0]
    return out


if __name__ == "__main__":
    bpy = new_scene()
    arm = make_armature(bpy, rig, "horse_rig")
    ob = make_object(bpy, "horse", mesh)
    ob.parent = arm
    ob.modifiers.new("Armature", "ARMATURE").object = arm
    for name, poses in clips().items():
        bake(bpy, arm, rig, name, poses)
    print("horse:", mesh.n, "verts,", len(names), "bones")
    export(bpy, "horse.glb", True)
