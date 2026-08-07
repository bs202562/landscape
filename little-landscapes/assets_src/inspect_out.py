import bpy, os

bpy.ops.wm.read_factory_settings(use_empty=True)
p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "little-landscapes", "CS2Tiles.glb")
if not os.path.exists(p):
    p = r"D:\work_open\aistudy\landscape\little-landscapes\CS2Tiles.glb"
bpy.ops.import_scene.gltf(filepath=p)

roots = [o for o in bpy.data.objects if o.parent is None]
print("TOTAL_OBJECTS:", len(bpy.data.objects), "ROOTS:", len(roots))
for r in sorted(roots, key=lambda o: o.name)[:60]:
    kids = [c.name for c in r.children]
    print(f"ROOT {r.name} ({r.type}) children={kids}")
