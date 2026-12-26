"""Check an exported GLB against docs/assets.md. Usage: python validate.py [horse sheep castle]"""
import os
import re
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from preview import Cloud, Glb, ROOT
from lib import glb

HEIGHT = {"horse": 1.6, "sheep": 1.4, "castle": 40, "lantern": 1.6, "lotus": .4}
CLIPS = {"horse": {"run", "step", "leap", "bow"}, "sheep": {"idle", "scratch", "hop", "open_arms", "cheer"}, "castle": set(), "lantern": set(), "lotus": set()}
LOOPS = {"run", "step", "idle", "cheer"}
bad = 0


def check(ok, text):
    global bad
    bad += not ok
    print("  ok  " if ok else "  FAIL", text)


def run(name):
    print(name)
    g = Glb(glb(name))
    j = g.j
    top = 3e5 if name in ("lantern", "lotus") else 4e6
    check(g.size < top, f"size {g.size / 1e6:.2f} MB < {top / 1e6:g}")
    check(not j.get("images") and not j.get("textures"), "no textures")
    c = Cloud(g, 1000)
    v, f = c.v, c.f
    lo, hi = v.min(0), v.max(0)
    check(abs(hi[1] - HEIGHT[name]) < .02 * HEIGHT[name] and abs(lo[1]) < .01 * HEIGHT[name],
          f"height {hi[1]:.3f} (ground {lo[1]:.4f}), x {lo[0]:.2f}..{hi[0]:.2f}, z {lo[2]:.2f}..{hi[2]:.2f}")
    prims = [p for n in g.nodes if "mesh" in n for p in j["meshes"][n["mesh"]]["primitives"]]
    acc = [j["accessors"][p["attributes"]["COLOR_0"]] for p in prims if "COLOR_0" in p["attributes"]]
    check(len(acc) == len(prims) and all(a["type"] == "VEC4" for a in acc), "COLOR_0 with alpha on every primitive")
    a = np.concatenate([g.acc(p["attributes"]["COLOR_0"])[:, 3] for p in prims])
    check(a.min() >= 0 and a.max() <= 1, f"alpha {a.min():.2f}..{a.max():.2f}, median {np.median(a):.2f}")
    # flipped normals: the stored normal must agree with the winding of the triangle
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    agree = (np.einsum("ij,ij->i", fn, c.n[f].mean(1)) > 0)
    share = (c.area * agree).sum() / c.area.sum()
    check(share > .995, f"normals agree with winding on {share:.2%} of the area")
    print("       vertices", len(v), "triangles", len(f))
    if name in ("lantern", "lotus"):
        check(len(prims) == 1 and "skins" not in j and not j.get("animations"), "one static mesh")
        return
    if name == "castle":
        t = [n["name"] for n in g.nodes if re.fullmatch(r"tier_\d+", n.get("name", ""))]
        check(sorted(t) == [f"tier_{i}" for i in range(len(t))] and len(t) > 3, f"tiers {sorted(t)}")
        tops = []
        for i in range(len(t)):
            k = next(q for q, n in enumerate(g.nodes) if n.get("name") == f"tier_{i}")
            ids = [k] + g.nodes[k].get("children", [])
            y = v[np.isin(c.node, ids), 1]
            tops.append((round(float(y.min()), 1), round(float(y.max()), 1)))
        check(all(p[1] < q[1] for p, q in zip(tops, tops[1:])), f"tier heights {tops}")
        check("skins" not in j and not j.get("animations"), "static")
        return
    check(sum("mesh" in n for n in g.nodes) == 1 and len(prims) == 1, "one skinned mesh, one primitive")
    check(len(j["skins"]) == 1 and len(j["skins"][0]["joints"]) <= 60, f"{len(j['skins'][0]['joints'])} bones <= 60")
    check("JOINTS_1" not in prims[0]["attributes"] and np.allclose(c.w.sum(1), 1, atol=.01), "at most 4 weights, sum 1")
    names = {x["name"] for x in j["animations"]}
    check(names == CLIPS[name], f"clips {sorted(names)}")
    # every clip, 24 moments: stretched triangles, inverted normals, ground, loop seam
    e0 = np.linalg.norm(v[f[:, 1]] - v[f[:, 0]], axis=1)
    big = c.area > np.median(c.area) * .2
    joints = [g.nodes[i]["name"] for i in j["skins"][0]["joints"]]
    for clip in sorted(names):
        D = g.duration(clip)
        worst, flip, ground, step, prev = 0, 0, 9, 0, None
        T = np.linspace(0, D, 24)
        for t in T:
            p, n = c.verts(clip, t)
            e = np.linalg.norm(p[f[:, 1]] - p[f[:, 0]], axis=1)
            worst = max(worst, np.percentile((e / np.maximum(e0, 1e-6))[big], 99.9))
            q = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
            flip = max(flip, (c.area * (np.einsum("ij,ij->i", q, n[f].mean(1)) < 0)).sum() / c.area.sum())
            ground = min(ground, p[:, 1].min())
        txt = f"{clip:9s} {D:.2f} s, stretch {worst:.2f}x, flipped {flip:.2%}, lowest point {ground:+.3f}"
        ok = worst < 4 and flip < .02 and ground > -.03          # 2 %: skin folds hidden in the groin
        if clip in LOOPS:
            seam = np.abs(c.verts(clip, 0)[0] - c.verts(clip, D)[0]).max()
            ok &= seam < .005
            txt += f", loop seam {seam:.4f}"
        check(ok, txt)
    if name == "horse":
        d = np.abs(c.verts("run", 0)[0] - c.verts("step", 0)[0]).max()
        check(d < .003, f"step starts in the start pose of run (max {d:.4f} m)")
    else:
        d = np.abs(c.verts("open_arms", g.duration("open_arms"))[0] - c.verts("cheer", 0)[0]).max()
        check(d < .003, f"cheer starts in the last pose of open_arms (max {d:.4f} m)")


for m in sys.argv[1:] or ["horse", "sheep", "castle", "lantern", "lotus"]:
    run(m)
print("FAILED" if bad else "PASSED", bad)
sys.exit(bool(bad))
