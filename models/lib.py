"""Shared helpers for the New Year 2027 models (run inside Blender's Python).

Model space is the glTF space of docs/assets.md: x = left, y = up, z = forward, metres.
Blender space is derived only when the scene is built: (x, y, z) -> (x, -z, y).

Every bone keeps an identity rest rotation, so a clip is a plain table of
"rotate / move / scale this bone about its joint, in model axes".
"""
import os
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "models")
POINTS = os.path.join(ROOT, "models", "points")      # drawn with points in the stills only; the page does not load these


def glb(name):
    kept = os.path.join(POINTS, name + ".glb")
    return kept if name in ("castle", "lantern", "lotus") else os.path.join(OUT, name + ".glb")

FPS = 60


# ---------------------------------------------------------------- colour
def srgb(hex_or_rgb):
    """sRGB hex string or 0..1 triple -> linear rgb."""
    if isinstance(hex_or_rgb, str):
        h = hex_or_rgb.lstrip("#")
        c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    else:
        c = np.asarray(hex_or_rgb, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def mix(a, b, t):
    t = np.asarray(t)[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def smooth(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- signed distance shapes
def cone(a, b, ra, rb, sx=1.0):
    """Capsule with two radii. sx < 1 makes it narrower in x (around a.x)."""
    a, b = np.array(a, float), np.array(b, float)

    def f(p):
        q = p.copy()
        if sx != 1:
            q[:, 0] = a[0] + (q[:, 0] - a[0]) / sx
        d = b - a
        t = np.clip(((q - a) @ d) / (d @ d), 0, 1)
        return (np.linalg.norm(q - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)) * min(sx, 1)
    return f


def ell(c, r, pitch=0.0):
    """Ellipsoid, optionally pitched about x (degrees, positive = nose down)."""
    c, r = np.array(c, float), np.array(r, float)
    R = rot_x(np.radians(pitch))

    def f(p):
        q = (p - c) @ R          # = R^T (p - c)
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    return f


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Field:
    """Smooth union of shapes, each owned by a bone."""

    def __init__(self):
        self.items = []

    def add(self, bone, shape, k=0.05):
        self.items.append((bone, shape, k))

    def __call__(self, p):
        d = None
        for _, s, k in self.items:
            v = s(p)
            d = v if d is None else smin(d, v, k)
        return d

    def grad(self, p, e=1e-3):
        g = np.stack([self(p + e * np.eye(3)[i]) - self(p - e * np.eye(3)[i]) for i in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def project(self, p, steps=6, lift=0.0):
        p = np.array(p, float)
        for _ in range(steps):
            p = p - self.grad(p) * (self(p) - lift)[:, None]
        return p

    def mesh(self, lo, hi, vox):
        import openvdb
        lo = np.array(lo, float)
        n = np.ceil((np.array(hi) - lo) / vox).astype(int)
        ax = [lo[i] + vox * np.arange(n[i]) for i in range(3)]
        X = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
        d = np.concatenate([self(c) for c in np.array_split(X, max(1, len(X) // 400000))])
        g = openvdb.FloatGrid(float(4 * vox))
        g.copyFromArray(d.reshape(n).astype(np.float32))
        v, q = g.convertToQuads(0.0)
        v = np.array(v, float) * vox + lo
        q = np.array(q, int)
        for _ in range(2):
            v = v - self.grad(v) * np.clip(self(v), -vox, vox)[:, None]
        f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        return v, orient(v, f)

    def weights(self, p, bones, tau):
        """Soft bone ownership from the distance to each bone's own shapes."""
        d = np.full((len(p), len(bones)), 1e3)
        for b, s, _ in self.items:
            i = bones.index(b)
            d[:, i] = np.minimum(d[:, i], s(p))
        w = np.exp(-(d - d.min(1, keepdims=True)) / tau)
        return w / w.sum(1, keepdims=True)


def orient(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    return f if np.einsum("ij,ij->", a, np.cross(b, c)) > 0 else f[:, ::-1]


def relax(w, f, n):
    """Laplacian smoothing of weights over the mesh."""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    deg = np.bincount(e[:, 0], minlength=len(w))[:, None]
    for _ in range(n):
        s = np.stack([np.bincount(e[:, 0], w[e[:, 1], j], len(w)) for j in range(w.shape[1])], 1)
        w = 0.5 * w + 0.5 * s / np.maximum(deg, 1)
    return w


# ---------------------------------------------------------------- mesh container
class Mesh:
    def __init__(self, bones=()):
        self.bones = list(bones)
        self.v, self.f, self.c, self.w, self.n = [], [], [], [], 0

    def add(self, v, f, color, alpha, w=None, times=1):
        """color: linear rgb (3,) or (n,3); alpha: scalar or (n,); w: bone name or (n, bones).
        times > 1 stacks copies: small parts (eyes, smile) then receive that many times more particles."""
        for _ in range(times - 1):
            self.add(v, f, color, alpha, w)
        n = len(v)
        c = np.empty((n, 4))
        c[:, :3] = color
        c[:, 3] = alpha
        self.v.append(np.asarray(v, float))
        self.f.append(np.asarray(f, int) + self.n)
        self.c.append(c)
        if self.bones:
            if isinstance(w, str):
                ww = np.zeros((n, len(self.bones)))
                ww[:, self.bones.index(w)] = 1
                w = ww
            self.w.append(w)
        self.n += n

    def arrays(self):
        v, f, c = np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.c)
        w = np.concatenate(self.w) if self.bones else None
        return v, f, np.clip(c, 0, 1), w


def nearest_weights(p, v, w):
    out = np.empty((len(p), w.shape[1]))
    for s in range(0, len(p), 500):
        d = ((p[s:s + 500, None] - v[None]) ** 2).sum(-1)
        out[s:s + 500] = w[d.argmin(1)]
    return out


# ---------------------------------------------------------------- geometry builders (return v, f)
def tube(path, r, sides=5, closed=False, up=(1.0, 0.0, 0.0)):
    """Tube along a polyline; r scalar or per point. Ends are closed with a cap point."""
    P = np.asarray(path, float)
    n = len(P)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T = T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    N = np.empty_like(P)
    u = np.asarray(up, float)
    if abs(u @ T[0]) > 0.9:
        u = np.array([0.0, 1.0, 0.0]) if abs(T[0][1]) < 0.9 else np.array([0.0, 0.0, 1.0])
    for i in range(n):                                   # parallel transport
        u = u - (u @ T[i]) * T[i]
        u = u / np.linalg.norm(u)
        N[i] = u
    B = np.cross(T, N)
    a = np.arange(sides) / sides * 2 * np.pi + np.pi / sides
    ring = np.cos(a)[None, :, None] * N[:, None] + np.sin(a)[None, :, None] * B[:, None]
    V = (P[:, None] + ring * r[:, None, None]).reshape(-1, 3)
    m = n if closed else n - 1
    i = np.repeat(np.arange(m), sides)
    j = np.tile(np.arange(sides), m)
    i2, j2 = (i + 1) % n, (j + 1) % sides
    A, Bb, C, D = i * sides + j, i * sides + j2, i2 * sides + j2, i2 * sides + j
    F = np.concatenate([np.stack([A, Bb, C], 1), np.stack([A, C, D], 1)])
    if not closed:
        V = np.concatenate([V, P[:1], P[-1:]])
        k = np.arange(sides)
        k2 = (k + 1) % sides
        s0, s1, L = n * sides, n * sides + 1, (n - 1) * sides
        F = np.concatenate([F, np.stack([np.full(sides, s0), k2, k], 1),
                            np.stack([np.full(sides, s1), L + k, L + k2], 1)])
    return V, F


def spline(keys, n):
    """Catmull-Rom through keys, n points, roughly even in arc length."""
    K = np.asarray(keys, float)
    K = np.concatenate([[2 * K[0] - K[1]], K, [2 * K[-1] - K[-2]]])
    t = np.linspace(0, len(K) - 3, 40 * len(K))
    i = np.minimum(t.astype(int), len(K) - 4)
    u = (t - i)[:, None]
    p0, p1, p2, p3 = K[i], K[i + 1], K[i + 2], K[i + 3]
    P = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, P[:, k]) for k in range(P.shape[1])], 1)


def sphere(c, r, nu=16, nv=10):
    c, r = np.asarray(c, float), np.broadcast_to(np.asarray(r, float), (3,))
    th = np.linspace(0, np.pi, nv + 1)[1:-1]
    ph = np.arange(nu) / nu * 2 * np.pi
    V = np.stack([np.outer(np.sin(th), np.cos(ph)), np.outer(np.cos(th), np.ones(nu)),
                  np.outer(np.sin(th), np.sin(ph))], -1).reshape(-1, 3)
    V = np.concatenate([V, [[0, 1, 0], [0, -1, 0]]])
    F = []
    for i in range(nv - 2):
        for j in range(nu):
            a, b = i * nu + j, i * nu + (j + 1) % nu
            F += [[a, b, b + nu], [a, b + nu, a + nu]]
    t, bt, L = len(V) - 2, len(V) - 1, (nv - 2) * nu
    for j in range(nu):
        F += [[t, (j + 1) % nu, j], [bt, L + j, L + (j + 1) % nu]]
    F = np.array(F)
    return V * r + c, orient(V, F)


def patch(field, centre, normal_hint, outline, rings=6, lift=0.002):
    """Disc-like patch lying on a field's surface. outline: (n,2) in the tangent plane."""
    c = field.project(np.asarray(centre, float)[None])
    n = field.grad(c)[0]
    c = c[0]
    u = np.cross([0, 1, 0], n)
    u /= np.linalg.norm(u)
    w = np.cross(n, u)                                    # "up" along the surface
    O = np.asarray(outline, float)
    m = len(O)
    V2 = np.concatenate([[[0, 0]]] + [O * (k + 1) / rings for k in range(rings)])
    P = c + V2[:, :1] * u + V2[:, 1:] * w
    P = field.project(P, lift=lift)
    F = [[0, 1 + j, 1 + (j + 1) % m] for j in range(m)]
    for k in range(rings - 1):
        for j in range(m):
            a, b = 1 + k * m + j, 1 + k * m + (j + 1) % m
            F += [[a, a + m, b + m], [a, b + m, b]]
    return P, np.array(F), np.linalg.norm(V2, axis=1)


# ---------------------------------------------------------------- maths for poses
def rot_x(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_z(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def euler(x=0, y=0, z=0):
    """Degrees. Applied z, then x, then y."""
    return rot_y(np.radians(y)) @ rot_x(np.radians(x)) @ rot_z(np.radians(z))


def swing(a, b):
    """Shortest rotation taking direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    if c < -0.9999:
        return -np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def quat(R):
    """Rotation matrix -> (w, x, y, z)."""
    K = np.array([
        [R[0, 0] - R[1, 1] - R[2, 2], 0, 0, 0],
        [R[1, 0] + R[0, 1], R[1, 1] - R[0, 0] - R[2, 2], 0, 0],
        [R[2, 0] + R[0, 2], R[2, 1] + R[1, 2], R[2, 2] - R[0, 0] - R[1, 1], 0],
        [R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1], R[0, 0] + R[1, 1] + R[2, 2]]]) / 3
    w, V = np.linalg.eigh(K)
    q = V[[3, 0, 1, 2], np.argmax(w)]
    return q if q[0] >= 0 else -q


def curve(keys, t, period=None):
    """Smooth curve through (time, value...) keys (Catmull-Rom tangents, monotone-safe enough)."""
    K = sorted(keys, key=lambda k: k[0])
    T = np.array([k[0] for k in K], float)
    V = np.array([k[1:] for k in K], float)
    if period:
        t = t % period
        T = np.concatenate([T[-2:] - period, T, T[:2] + period])
        V = np.concatenate([V[-2:], V, V[:2]])
    M = np.zeros_like(V)
    M[1:-1] = (V[2:] - V[:-2]) / (T[2:] - T[:-2])[:, None]
    t = min(max(t, T[0]), T[-1])
    i = min(max(np.searchsorted(T, t, side="right") - 1, 0), len(T) - 2)
    h = T[i + 1] - T[i]
    u = (t - T[i]) / h
    r = ((2 * u ** 3 - 3 * u ** 2 + 1) * V[i] + (u ** 3 - 2 * u ** 2 + u) * h * M[i]
         + (-2 * u ** 3 + 3 * u ** 2) * V[i + 1] + (u ** 3 - u ** 2) * h * M[i + 1])
    return r if len(r) > 1 else float(r[0])


# ---------------------------------------------------------------- skeleton
class Rig:
    """bones: {name: (parent or None, joint position)} in parent-first order."""

    def __init__(self, bones):
        self.names = list(bones)
        self.parent = {n: bones[n][0] for n in bones}
        self.pos = {n: np.array(bones[n][1], float) for n in bones}

    def world(self, pose):
        """pose: {bone: dict(R=3x3, t=vec, s=vec)} -> {bone: (3x3, origin)} in model space."""
        W = {}
        for n in self.names:
            p = pose.get(n, {})
            L = p.get("R", np.eye(3)) * np.asarray(p.get("s", (1, 1, 1)), float)[None]
            t = np.asarray(p.get("t", (0, 0, 0)), float)
            par = self.parent[n]
            if par is None:
                W[n] = (L, self.pos[n] + t)
            else:
                A, o = W[par]
                W[n] = (A @ L, o + A @ (self.pos[n] - self.pos[par] + t))
        return W


class Chain:
    """Spring chain (mane, tail, ears): follows its parent bone with lag, then bakes to rotations."""

    def __init__(self, rig, bones, tip, stiff, damp, gravity=0.0):
        self.rig, self.bones = rig, bones
        self.parent = rig.parent[bones[0]]
        self.rest = np.array([rig.pos[b] for b in bones] + [tip], float)
        n = len(bones)
        self.k = np.array([stiff * (1 - 0.75 * (i / max(n - 1, 1))) for i in range(n)])
        self.damp, self.g = damp, gravity
        self.x = None

    def goal(self, W):
        A, o = W[self.parent]
        return o + (self.rest - self.rig.pos[self.parent]) @ A.T

    def step(self, W0, W1, dt, sub=8, push=(0, 0, 0)):
        g0, g1 = self.goal(W0), self.goal(W1)
        if self.x is None:
            self.x, self.v = g0.copy(), np.zeros_like(g0)
        L = np.linalg.norm(np.diff(self.rest, axis=0), axis=1)
        h = dt / sub
        for s in range(sub):
            g = g0 + (g1 - g0) * (s + 1) / sub
            old = self.x.copy()
            a = self.k[:, None] * (g[1:] - self.x[1:]) - self.damp * self.v[1:] + np.asarray(push) - [0, self.g, 0]
            self.v[1:] += a * h
            self.x[1:] += self.v[1:] * h
            self.x[0] = g[0]
            for i in range(len(L)):
                d = self.x[i + 1] - self.x[i]
                self.x[i + 1] = self.x[i] + d * L[i] / np.linalg.norm(d)
            self.v = (self.x - old) / h

    def write(self, W, pose):
        """Turn the simulated points into local rotations, added to pose."""
        G = W[self.parent][0]
        U, _, Vt = np.linalg.svd(G)
        G = U @ Vt
        for i, b in enumerate(self.bones):
            d0 = G @ (self.rest[i + 1] - self.rest[i])
            S = swing(d0, self.x[i + 1] - self.x[i])
            pose[b] = {"R": G.T @ S @ G}
            G = S @ G


# ---------------------------------------------------------------- Blender scene and export
def to_b(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def new_scene():
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = FPS
    s.unit_settings.system = "METRIC"
    return bpy


def make_object(bpy, name, mesh, smooth_shade=True):
    v, f, c, w = mesh.arrays()
    a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    f = f[a > 1e-12]
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_b(v).tolist(), [], f.tolist())
    me.polygons.foreach_set("use_smooth", np.full(len(me.polygons), smooth_shade))
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    col.data.foreach_set("color", c.astype(np.float32).ravel())
    me.color_attributes.active_color = col
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.get("particles") or bpy.data.materials.new("particles")
    me.materials.append(mat)
    if mesh.bones:
        order = np.argsort(-w, 1)[:, :4]
        top = np.take_along_axis(w, order, 1)
        top[top < 0.01] = 0
        top /= top.sum(1, keepdims=True)
        groups = [ob.vertex_groups.new(name=b) for b in mesh.bones]
        for i in range(len(v)):
            for j, x in zip(order[i], top[i]):
                if x > 0:
                    groups[j].add([i], float(x), "REPLACE")
    return ob


def make_armature(bpy, rig, name):
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n in rig.names:
        b = arm.edit_bones.new(n)
        b.head = to_b(rig.pos[n]).tolist()
        b.tail = (np.array(b.head) + [0, 0.06, 0]).tolist()   # +Y, roll 0 = identity rest rotation
        b.roll = 0
        if rig.parent[n]:
            b.parent = arm.edit_bones[rig.parent[n]]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in ob.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return ob


def bake(bpy, arm, rig, name, poses):
    """One action per clip, one key per frame."""
    if arm.animation_data is None:
        arm.animation_data_create()
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    last = {}
    for fr, pose in enumerate(poses):
        for n in rig.names:
            p = pose.get(n, {})
            pb = arm.pose.bones[n]
            q = quat(p.get("R", np.eye(3)))
            q = np.array([q[0], q[1], -q[3], q[2]])
            if n in last and last[n] @ q < 0:
                q = -q
            last[n] = q
            s = p.get("s", (1, 1, 1))
            pb.rotation_quaternion = q.tolist()
            pb.location = to_b(p.get("t", (0, 0, 0))).tolist()
            pb.scale = (s[0], s[2], s[1])
            pb.keyframe_insert("rotation_quaternion", frame=fr)
            if any("t" in q_.get(n, {}) for q_ in poses):
                pb.keyframe_insert("location", frame=fr)
            if any("s" in q_.get(n, {}) for q_ in poses):
                pb.keyframe_insert("scale", frame=fr)
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    st = track.strips.new(name, 0, act)
    st.name = name
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()


def export(bpy, filename, animated):
    os.makedirs(OUT, exist_ok=True)
    path = glb(filename[:-4])
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_yup=True, export_normals=True, export_texcoords=False,
        export_materials="PLACEHOLDER", export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True, export_all_vertex_colors=False,
        export_skins=animated, export_animations=animated, export_influence_nb=4,
        **(dict(export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
                export_optimize_animation_size=True, export_rest_position_armature=True) if animated else {}))
    print("wrote", path, round(os.path.getsize(path) / 1e6, 2), "MB")
