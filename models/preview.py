"""Particle previews, made only from the exported GLB, the way the web app sees it:
points sampled on the triangles (area x COLOR_0 alpha), skinned, drawn as soft additive dots.

python preview.py horse|sheep|castle [stills|sheets|compare ...]
Dots that are hidden by the body or face away are dimmed, and grazing dots are brighter (rim), using the
exported normals. "-raw" stills have neither: that is what plain additive points look like.
"""
import json
import os
import struct
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import OpenImageIO as oiio
from lib import glb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, "design", "models-round-1")
BG = np.array([.0020, .0026, .0075])


class Glb:
    TYPES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    COMP = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}

    def __init__(self, path):
        d = open(path, "rb").read()
        self.size = len(d)
        n = struct.unpack_from("<I", d, 12)[0]
        self.j = json.loads(d[20:20 + n])
        self.bin = d[28 + n:]
        self.nodes = self.j["nodes"]
        self.parent = {c: i for i, x in enumerate(self.nodes) for c in x.get("children", [])}

    def acc(self, i):
        a = self.j["accessors"][i]
        bv = self.j["bufferViews"][a["bufferView"]]
        k, t = self.TYPES[a["type"]], np.dtype(self.COMP[a["componentType"]])
        st = bv.get("byteStride", k * t.itemsize)
        o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        raw = np.lib.stride_tricks.as_strided(np.frombuffer(self.bin, "u1", offset=o)[:], (a["count"], k * t.itemsize), (st, 1))
        x = np.ascontiguousarray(raw).view(t).reshape(a["count"], k)
        if a.get("normalized"):
            x = x.astype(float) / np.iinfo(t).max
        return x

    def local(self, i, anim=None):
        n = self.nodes[i]
        a = (anim or {}).get(i, {})
        T = np.array(a.get("translation", n.get("translation", (0, 0, 0))), float)
        x, y, z, w = np.array(a.get("rotation", n.get("rotation", (0, 0, 0, 1))), float)
        S = np.array(a.get("scale", n.get("scale", (1, 1, 1))), float)
        M = np.eye(4)
        M[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                              [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * S
        M[:3, 3] = T
        return M

    def world(self, i, anim=None):
        M = self.local(i, anim)
        while i in self.parent:
            i = self.parent[i]
            M = self.local(i, anim) @ M
        return M

    def clip(self, name):
        return next(a for a in self.j["animations"] if a["name"] == name)

    def duration(self, name):
        return max(self.j["accessors"][s["input"]]["max"][0] for s in self.clip(name)["samplers"])

    def pose(self, name, t):
        c, out = self.clip(name), {}
        for ch in c["channels"]:
            s = c["samplers"][ch["sampler"]]
            T, V = self.acc(s["input"])[:, 0], self.acc(s["output"]).astype(float)
            i = int(np.clip(np.searchsorted(T, t, side="right") - 1, 0, max(len(T) - 2, 0)))
            if len(T) == 1:
                v = V[0]
            else:
                u = np.clip((t - T[i]) / (T[i + 1] - T[i]), 0, 1)
                if s.get("interpolation") == "STEP":
                    u = 0
                a, b = V[i], V[i + 1]
                if ch["target"]["path"] == "rotation" and a @ b < 0:
                    b = -b
                v = a * (1 - u) + b * u
            if ch["target"]["path"] == "rotation":
                v = v / np.linalg.norm(v)
            out.setdefault(ch["target"]["node"], {})[ch["target"]["path"]] = v
        return out

    def geometry(self):
        """All primitives merged: v, n, c, f, joints, weights, node index per vertex."""
        V, N, C, F, J, W, K, o = [], [], [], [], [], [], [], 0
        for i, nd in enumerate(self.nodes):
            if "mesh" not in nd:
                continue
            for p in self.j["meshes"][nd["mesh"]]["primitives"]:
                a = p["attributes"]
                v = self.acc(a["POSITION"]).astype(float)
                n = self.acc(a["NORMAL"]).astype(float)
                if "skin" not in nd:
                    M = self.world(i)
                    v, n = v @ M[:3, :3].T + M[:3, 3], n @ np.linalg.inv(M[:3, :3])
                V.append(v), N.append(n), C.append(self.acc(a["COLOR_0"]))
                F.append(self.acc(p["indices"]).reshape(-1, 3).astype(int) + o)
                J.append(self.acc(a["JOINTS_0"]).astype(int) if "JOINTS_0" in a else np.zeros((len(v), 4), int))
                W.append(self.acc(a["WEIGHTS_0"]).astype(float) if "WEIGHTS_0" in a else np.zeros((len(v), 4)))
                K.append(np.full(len(v), i))
                o += len(v)
        return [np.concatenate(x) for x in (V, N, C, F, J, W, K)]


class Cloud:
    def __init__(self, g, count, seed=7, vary=.55):
        self.g = g
        v, n, c, f, j, w, k = g.geometry()
        rng = np.random.default_rng(seed)
        self.skin = g.j["skins"][0] if "skins" in g.j else None
        if self.skin:
            self.ibm = g.acc(self.skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        self.area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) / 2
        p = self.area * c[f, 3].mean(1)
        # even sampling: one point per equal slice of (area x alpha) in file order, with an R2 low-discrepancy
        # position inside the triangle. Lines become evenly dotted lines instead of random clumps.
        k_ = np.arange(count)
        t = np.minimum(np.searchsorted(np.cumsum(p) / p.sum(), (k_ + .5) / count), len(f) - 1)
        r = np.stack([(k_ * .7548776662466927) % 1, (k_ * .5698402909980532) % 1], 1)
        s = np.sqrt(r[:, 0])
        self.b = np.stack([1 - s, s * (1 - r[:, 1]), s * r[:, 1]], 1)
        self.t = f[t]
        self.col = np.einsum("ij,ijk->ik", self.b, c[self.t, :3])
        self.gain = np.exp(rng.normal(size=count) * vary) * .85
        self.v, self.n, self.f, self.j, self.w, self.node = v, n, f, j, w, k

        p = self.area / self.area.sum()                     # even samples, only for the depth test
        t = rng.choice(len(f), 500000, p=p)
        s = np.sqrt(rng.random(500000))
        r = rng.random(500000)
        self.sb, self.st = np.stack([1 - s, s * (1 - r), s * r], 1), f[t]
        self.key = None

    def solid(self, clip, t):
        return np.einsum("ij,ijk->ik", self.sb, self.verts(clip, t)[0][self.st])

    def verts(self, clip=None, t=0):
        if not self.skin:
            return self.v, self.n
        an = self.g.pose(clip, t) if clip else None
        cache = {}

        def wm(i):
            if i not in cache:
                L = self.g.local(i, an)
                cache[i] = wm(self.g.parent[i]) @ L if i in self.g.parent else L
            return cache[i]
        M = np.stack([wm(i) for i in self.skin["joints"]]) @ self.ibm
        S = np.einsum("ij,ijkl->ikl", self.w, M[self.j])
        v = np.einsum("ikl,il->ik", S[:, :3, :3], self.v) + S[:, :3, 3]
        n = np.einsum("ikl,il->ik", S[:, :3, :3], self.n)
        return v, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    def points(self, clip=None, t=0):
        v, n = self.verts(clip, t)
        return np.einsum("ij,ijk->ik", self.b, v[self.t]), np.einsum("ij,ijk->ik", self.b, n[self.t])


def camera(target, yaw, pitch, dist, fov):
    y, p = np.radians(yaw), np.radians(pitch)
    d = np.array([np.sin(y) * np.cos(p), np.sin(p), np.cos(y) * np.cos(p)])
    r = np.cross([0, 1, 0], d)
    r /= np.linalg.norm(r)
    return np.array(target) + d * dist, np.stack([r, np.cross(d, r), d]), 1 / np.tan(np.radians(fov) / 2)


def blur(im, s):
    r = int(3 * s)
    k = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        n = im.shape[ax] + 2 * r
        K = np.fft.rfft(k, n)
        sh = [1, 1, 1]
        sh[ax] = -1
        a = np.fft.irfft(np.fft.rfft(im, n, axis=ax) * K.reshape(sh), n, axis=ax)
        im = np.take(a, np.arange(r, r + im.shape[ax]), axis=ax)
    return im


def hidden(cloud, eye, R, foc, W, H, clip, t, x, y, z, bias):
    """Depth test against the skinned surface itself (what an invisible depth-only mesh does in WebGL)."""
    q = (cloud.solid(clip, t) - eye) @ R.T
    w, h = W // 4, H // 4
    k = foc * h / 2 / -q[:, 2]
    i = np.clip((w / 2 + q[:, 0] * k).astype(int), 0, w - 1) + w * np.clip((h / 2 - q[:, 1] * k).astype(int), 0, h - 1)
    D = np.full(w * h, 1e9)
    np.minimum.at(D, i, -q[:, 2])
    j = np.clip((x / 4).astype(int), 0, w - 1) + w * np.clip((y / 4).astype(int), 0, h - 1)
    return z > D[j] + bias


def draw(cloud, cam, W, H, clip=None, t=0, size=1.0, gain=1.0, back=.10, bias=.04, rim=1.6, raw=False, glow=1.0, skirt=0.0):
    eye, R, foc = cam
    P, N = cloud.points(clip, t)
    d = P - eye
    q = d @ R.T
    z = -q[:, 2]
    x = W / 2 + foc * q[:, 0] / z * H / 2
    y = H / 2 - foc * q[:, 1] / z * H / 2
    facing = -np.einsum("ij,ij->i", N, d) / np.linalg.norm(d, axis=1)
    if raw:
        vis = np.ones(len(P))
    else:
        vis = back + (1 - back) * np.clip(facing / .25 + .6, 0, 1)
        vis = vis * np.where(hidden(cloud, eye, R, foc, W, H, clip, t, x, y, z, bias), back, 1)
        vis = vis * (.80 + rim * (1 - np.abs(facing)) ** 3)
    val = cloud.col * (cloud.gain * vis * gain)[:, None]
    im = np.zeros((H * W, 3))
    s = size * H / 1080
    r = max(1, int(np.ceil(2.2 * s)))
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    for oy in range(-r, r + 1):
        for ox in range(-r, r + 1):
            px, py = ix + ox, iy + oy
            ok = (px >= 0) & (px < W) & (py >= 0) & (py < H) & (z > .01)
            g = np.exp(-((px + .5 - x) ** 2 + (py + .5 - y) ** 2) / (2 * (s * .62) ** 2))[ok] / max(s * s, .3)
            for c in range(3):
                im[:, c] += np.bincount((py * W + px)[ok], g * val[ok, c], H * W)
    im = im.reshape(H, W, 3)
    if skirt:                                             # wide, faint foot of each dot: light between the dots, no halo
        im = im + blur(im, 3.2 * H / 1080) * skirt
    im = im * .75 + blur(im, 7 * H / 1080) * .35 * glow + blur(im, 26 * H / 1080) * .10 * glow
    im = BG + im
    L = im.max(-1, keepdims=True)
    im = im * (1 - np.exp(-1.35 * L)) / np.maximum(L, 1e-9)            # keeps the hue, never clips
    return np.where(im <= .0031308, im * 12.92, 1.055 * np.maximum(im, 1e-9) ** (1 / 2.4) - .055)


def save(name, im):
    os.makedirs(DST, exist_ok=True)
    b = oiio.ImageBuf(np.ascontiguousarray(np.clip(im, 0, 1), dtype=np.float32))
    out = oiio.ImageBuf(oiio.ImageSpec(im.shape[1], im.shape[0], 3, "uint8"))
    oiio.ImageBufAlgo.paste(out, 0, 0, 0, 0, b)
    out.write(os.path.join(DST, name))
    print("  ", name)


def load(path, W, H):
    b = oiio.ImageBuf(path)
    b = oiio.ImageBufAlgo.resize(b, roi=oiio.ROI(0, W, 0, H, 0, 1, 0, 3))
    return b.get_pixels(oiio.FLOAT)[..., :3]


CFG = {
    "horse": dict(count=26000, size=1.25, gain=.95, crop=210, target=(0, .80, -.08), dist=6.2, fov=20.5, back=.03,
                  views=dict(side=(-90, 4), front=(0, 4), threequarter=(-38, 8), back=(180, 6)), bias=.04,
                  sheet=(-72, 5), clips=("run", "step", "leap", "bow"), pad=1.30,
                  ref="design/look-v1/horse-b.png"),
    "sheep": dict(crop=320, still="idle", vary=.18, rim=.15, glow=.25, sheet_gain=.42, count=120000, size=1.5, gain=2.3, skirt=1.1, target=(0, .72, 0), dist=6.2, fov=18, back=.02,
                  views=dict(front=(0, 3), side=(90, 3), threequarter=(35, 6), back=(180, 6)), bias=.03,
                  sheet=(12, 4), clips=("idle", "scratch", "hop", "open_arms", "cheer"), pad=1.15,
                  ref="design/look-v1/sheep-a.png"),
    "lantern": dict(count=16000, vary=.2, size=1.7, gain=3.2, skirt=.8, glow=.8, target=(0, .8, 0), dist=6, fov=20, back=.03,
                    views=dict(front=(0, 0), threequarter=(35, 12)), bias=.03, clips=(), pad=1),
    "lotus": dict(count=16000, vary=.2, size=1.7, gain=3.2, skirt=.8, glow=.7, target=(0, .17, 0), dist=6, fov=12, back=.03,
                  views=dict(front=(0, 10), threequarter=(20, 38)), bias=.012, clips=(), pad=1),
    "castle": dict(count=300000, vary=.15, size=.80, gain=.80, target=(0, 18.9, 0), dist=165, fov=16.6, back=.02,
                   views=dict(front=(0, -3.2), side=(90, 1), threequarter=(35, 4)), bias=.24, clips=(), pad=1,
                   ref="design/look-v1/castle-a.png"),
}


def main(name, what):
    only = [w for w in what if w not in ("stills", "sheets", "compare")]      # e.g. "stills front", "sheets run"
    global DST
    c = CFG[name]
    if name in ("lantern", "lotus"):
        DST = DST.replace("round-1", "round-2")
    g = Glb(glb(name))
    cl = Cloud(g, c["count"], vary=c.get("vary", .55))
    kw = dict(size=c["size"], gain=c["gain"], back=c["back"], bias=c["bias"], rim=c.get("rim", 1.6), glow=c.get("glow", 1), skirt=c.get("skirt", 0))
    first = c["clips"][0] if c["clips"] else None
    if "stills" in what:
        for v, (yaw, pitch) in c["views"].items():
            if only and v not in only:
                continue
            save(f"{name}-{v}.png", draw(cl, camera(c["target"], yaw, pitch, c["dist"], c["fov"]), 1920, 1080, c.get("still"), **kw))
        yaw, pitch = c["views"]["threequarter"]
        if not only or "raw" in only:
            save(f"{name}-threequarter-raw.png", draw(cl, camera(c["target"], yaw, pitch, c["dist"], c["fov"]), 1920, 1080, c.get("still"), raw=True, **kw))
    if "sheets" in what:
        for clip in c["clips"]:
            if only and clip not in only:
                continue
            D = g.duration(clip)
            loop = clip in ("run", "step", "idle", "cheer")
            W, H = 640, 720
            rows = []
            tg = np.array(c["target"]) + [0, .12 if clip in ("leap", "hop") else 0, 0]
            for i in range(8):
                t = D * i / (8 if loop else 7) if clip != "step" else D * (.07 + .135 * i)     # step: avoid whole strides
                yaw = c["sheet"][0]
                im = draw(cl, camera(tg, yaw, c["sheet"][1], c["dist"], c["fov"] * c["pad"]), W, H, clip, t,
                          size=c["size"] * 1.15, gain=c["gain"] * c.get("sheet_gain", .75), back=c["back"], bias=c["bias"],
                          rim=c.get("rim", 1.6), glow=c.get("glow", 1), skirt=c.get("skirt", 0))
                rows.append(im)
            save(f"{name}-{clip}-sheet.png", sheet(rows))
    if "compare" in what:
        ref = load(os.path.join(ROOT, c["ref"]), 1920, 1080)
        if name == "horse":
            im = draw(cl, camera((0, .74, -.02), -90, 4, 6.2, 21), 1920, 1080, "run", .20 * g.duration("run"), **kw)
        elif name == "sheep":
            im = draw(cl, camera((0, .73, 0), 0, 3, 6.2, 17.4), 1920, 1080, "open_arms", g.duration("open_arms"), **kw)
        else:
            im = draw(cl, camera(c["target"], 0, -3.2, c["dist"], c["fov"]), 1920, 1080, **kw)
        x0 = c.get("crop", 0)                              # left: approved image, right: the model
        if x0:
            ref, im = ref[:, x0:x0 + 1280], im[:, x0:x0 + 1280]
        a = np.concatenate([ref, im], 1)
        pad = np.full(((a.shape[1] * 9 // 16 - 1080) // 2, a.shape[1], 3), BG * 3)
        a = np.concatenate([pad, a, pad])
        save(f"{name}-compare.png", a)


def sheet(rows):
    """8 frames in reading order, 4 x 2, on a 16:9 page."""
    return np.concatenate([np.concatenate(rows[:4], 1), np.concatenate(rows[4:], 1)])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:] or ["stills", "sheets", "compare"])
