"""Turn the finale texts of public/story.json into flat triangles (models/words.npz), so that they can be drawn as particles.
Run: blender -b --factory-startup -P models/words.py -- <MaShanZheng-Regular.ttf> <great-vibes font>
Both fonts are SIL OFL 1.1, see docs/credits.md. The font files are not needed to render the stills.
"""
import json
import os
import sys
import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
hand, latin = [bpy.data.fonts.load(os.path.abspath(p)) for p in sys.argv[sys.argv.index("--") + 1:][:2]]
story = json.load(open(os.path.join(ROOT, "public", "story.json"), encoding="utf8"))
lines = {"title": ("Happy New Year 2027", latin), "closing": (story["closingLine"], hand)}
for side in ("left", "right"):
    for i, s in enumerate(story[side + "Card"]):
        lines[f"{side}{i}"] = (s, hand)

out = {}
for name, (s, font) in lines.items():
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.font, cu.resolution_u = s, font, 6
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    v = np.array([p.co[:2] for p in me.vertices])
    out[name] = v[np.array([t.vertices[:] for t in me.loop_triangles])].astype(np.float32)
    print("  words", name, len(s), "characters", len(out[name]), "triangles", v.min(0).round(2), v.max(0).round(2))
np.savez_compressed(os.path.join(ROOT, "models", "words.npz"), **out)
