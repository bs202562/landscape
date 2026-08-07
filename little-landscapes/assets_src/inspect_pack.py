import bpy, os

bpy.ops.wm.read_factory_settings(use_empty=True)
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lowpoly_desert_props", "glTF", "LowPoly_Arab_Houses.glb")
bpy.ops.import_scene.gltf(filepath=p)

for obj in bpy.data.objects:
    if obj.type == 'MESH':
        d = obj.dimensions
        loc = obj.location
        print(f"OBJ {obj.name} | dims=({d.x:.2f},{d.y:.2f},{d.z:.2f}) | loc=({loc.x:.2f},{loc.y:.2f},{loc.z:.2f}) | verts={len(obj.data.vertices)} | mats={[m.name if m else None for m in obj.data.materials]}")
    else:
        print(f"OBJ({obj.type}) {obj.name}")

for img in bpy.data.images:
    print(f"IMG {img.name} size={img.size[0]}x{img.size[1]}")

for mat in bpy.data.materials:
    has_tex = False
    if mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'TEX_IMAGE':
                has_tex = True
                print(f"MAT {mat.name} -> texture {n.image.name if n.image else None}")
    if not has_tex:
        print(f"MAT {mat.name} (no texture)")
