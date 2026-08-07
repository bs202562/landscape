# CS2 Desert (Dust2/Anubis style) WFC tile set generator for Blender 4/5 headless.
# Composes tiles from the CC0 "LowPoly Desert Props" pack (iPoly3D, opengameart.org)
# plus procedural streets / canals / water.
#
# Run:  blender --background --factory-startup --python gen_cs2_tiles.py
#
# Outputs (next to this script):
#   CS2Tiles.glb           - tile models named "<TileName>_Tile", 2x2 units, origin-centered
#   Textures/CS2-Atlas.png - color swatch atlas (16x16 grid); every face is UV-mapped
#                            to a swatch, incl. colors harvested from the asset pack
#
# Axis convention: Blender +Y = three.js North(-Z), +X = East, +Z = up.
# Edge order in TILE_DEFS: [N, E, S, W] - matches TileDefs.js base rotation.

import bpy
import math
import os
import zlib
from mathutils import Matrix, Vector

try:
    OUT_DIR = os.path.dirname(os.path.abspath(__file__))
except NameError:
    OUT_DIR = os.getcwd()

ASSET_GLB = os.path.join(OUT_DIR, "assets_src", "lowpoly_desert_props", "glTF", "LowPoly_Arab_Houses.glb")

# ---------------------------------------------------------------- palette ----
# Base named colors are authored in sRGB; imported material colors arrive linear.

BASE_PALETTE = [
    ("sand",       (0.910, 0.816, 0.624)),
    ("sandDark",   (0.792, 0.678, 0.478)),
    ("street",     (0.588, 0.545, 0.478)),
    ("streetDark", (0.431, 0.384, 0.318)),
    ("stone",      (0.745, 0.671, 0.545)),
    ("water",      (0.125, 0.827, 0.933)),
    ("plaza",      (0.796, 0.722, 0.592)),
    ("awning",     (0.702, 0.271, 0.184)),
    ("wood",       (0.639, 0.467, 0.278)),
    ("woodDark",   (0.450, 0.300, 0.170)),
    ("wallSand",   (0.847, 0.776, 0.616)),
    ("white",      (0.960, 0.940, 0.900)),
]

ATLAS_GRID = 16
ATLAS_SIZE = 256


def srgb_to_linear(c):
    return tuple((v / 12.92) if v <= 0.04045 else (((v + 0.055) / 1.055) ** 2.4) for v in c)


class Palette:
    """Swatch registry; stores linear RGB, dedupes by rounded value."""

    def __init__(self):
        self.colors = []          # linear rgb tuples
        self.by_name = {}
        self.by_key = {}
        for name, srgb in BASE_PALETTE:
            lin = srgb_to_linear(srgb)
            idx = len(self.colors)
            self.colors.append(lin)
            self.by_name[name] = idx
            self.by_key[self._key(lin)] = idx

    @staticmethod
    def _key(lin):
        return tuple(round(v, 3) for v in lin)

    def index_for_linear(self, lin):
        k = self._key(lin)
        if k not in self.by_key:
            if len(self.colors) >= ATLAS_GRID * ATLAS_GRID:
                return 0
            self.by_key[k] = len(self.colors)
            self.colors.append(tuple(lin))
        return self.by_key[k]

    def uv(self, idx):
        col = idx % ATLAS_GRID
        row = idx // ATLAS_GRID
        return ((col + 0.5) / ATLAS_GRID, (row + 0.5) / ATLAS_GRID)

    def uv_name(self, name):
        # Water gets a dedicated large uniform region (see save_png): the liquid
        # shader scrolls UVs, so a tiny swatch would bleed into neighbours.
        if name == 'water':
            return (0.875, 0.875)
        return self.uv(self.by_name[name])

    def save_png(self, path):
        img = bpy.data.images.new("CS2-Atlas", width=ATLAS_SIZE, height=ATLAS_SIZE, alpha=False)
        px = [0.0] * (ATLAS_SIZE * ATLAS_SIZE * 4)
        cell = ATLAS_SIZE // ATLAS_GRID
        fallback = self.colors[0]
        for i in range(ATLAS_GRID * ATLAS_GRID):
            rgb = self.colors[i] if i < len(self.colors) else fallback
            colc = i % ATLAS_GRID
            row = i // ATLAS_GRID
            for y in range(row * cell, (row + 1) * cell):
                base = (y * ATLAS_SIZE + colc * cell) * 4
                for x in range(cell):
                    o = base + x * 4
                    px[o] = rgb[0]
                    px[o + 1] = rgb[1]
                    px[o + 2] = rgb[2]
                    px[o + 3] = 1.0
        # dedicated 4x4-cell water region (top-right quadrant corner), so the
        # scrolling liquid shader always samples a uniform color. Near-white:
        # the liquid material multiplies the map by its own teal base color
        # (matching how the original atlas works).
        wrgb = srgb_to_linear((0.42, 0.68, 0.90))
        for y in range(12 * cell, 16 * cell):
            base = (y * ATLAS_SIZE + 12 * cell) * 4
            for x in range(4 * cell):
                o = base + x * 4
                px[o] = wrgb[0]
                px[o + 1] = wrgb[1]
                px[o + 2] = wrgb[2]
                px[o + 3] = 1.0
        img.pixels = px
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
        return img


PAL = Palette()

# --------------------------------------------------------------- tile defs ---

G, R, W, C, F, RV = 'GRASS', 'ROAD', 'WATER', 'CITY', 'FOREST', 'RIVER'

TILE_DEFS = [
    ('Grass',             [G, G, G, G]),
    ('Water',             [W, W, W, W]),
    ('City',              [C, C, C, C]),
    ('RoadStraight',      [G, R, G, R]),
    ('RoadCorner',        [G, R, R, G]),
    ('RoadT',             [G, R, R, R]),
    ('RoadCross',         [R, R, R, R]),
    ('RoadEnd',           [G, G, G, R]),
    ('RoadCityEnd',       [C, R, G, R]),
    ('RoadCitySide',      [C, C, R, G]),
    ('RoadCityCross',     [C, R, R, R]),
    ('GrassWaterEdge',    [W, G, G, G]),
    ('GrassWaterSide',    [W, W, G, G]),
    ('GrassWaterStraight',[W, G, W, G]),
    ('GrassWaterT',       [W, W, W, G]),
    ('CitySide',          [C, G, G, G]),
    ('CityCorner',        [C, C, G, G]),
    ('CityStraight',      [C, G, C, G]),
    ('CityT',             [C, C, C, G]),
    ('RoadCity',          [C, G, R, G]),
    ('Bridge',            [W, R, W, R]),
    ('Forest',            [F, F, F, F]),
    ('ForestEdge',        [F, G, G, G]),
    ('ForestCorner',      [F, F, G, G]),
    ('ForestStraight',    [F, G, F, G]),
    ('ForestT',           [F, F, F, G]),
    ('RiverStraight',     [G, RV, G, RV]),
    ('RiverCorner',       [G, RV, RV, G]),
    ('RiverT',             [G, RV, RV, RV]),
    ('RiverCross',        [RV, RV, RV, RV]),
    ('RiverEnd',          [G, G, G, RV]),
    ('RiverLake',         [W, RV, W, RV]),
    ('RiverBridge',       [RV, R, RV, R]),
    ('ForestWaterEdge',   [W, F, F, F]),
    ('ForestWaterCorner', [W, W, F, F]),
    ('ForestCity',        [F, C, F, C]),
    ('ForestCityEdge',    [C, F, F, F]),
    ('ForestCityGrassE',  [C, G, F, F]),
    ('ForestCityGrassS',  [C, F, G, F]),
    ('ForestCityGrassW',  [C, F, F, G]),
    ('RiverWaterEdge',    [W, RV, W, W]),
    ('RiverForest',       [F, RV, F, RV]),
    ('RoadWaterEdge',     [W, R, G, G]),
    ('SiteA',             [R, R, R, R]),
    ('SiteB',             [R, R, R, R]),
]

DIRS = [(0, 1), (1, 0), (0, -1), (-1, 0)]  # N, E, S, W (Blender axes, N=+Y)

Z_TOP = 0.15
Z_PATCH = Z_TOP + 0.005
Z_WATER = Z_TOP + 0.010
Z_CANAL = Z_TOP + 0.020
Z_STREET = Z_TOP + 0.030


def det_rand(seed_str, lo, hi):
    h = zlib.crc32(seed_str.encode()) & 0xffffffff
    return lo + (h / 0xffffffff) * (hi - lo)


def det_pick(seed_str, options):
    h = zlib.crc32(seed_str.encode()) & 0xffffffff
    return options[h % len(options)]


# ------------------------------------------------------- asset pack import ---

TEMPLATES = {}  # key -> {mesh, dims (x,y,z)}

KEEP = {
    'house1.002': 'houseWide',
    'house1.003': 'houseRow',
    'house6.002': 'houseTower',
    'house9.002': 'houseSmall',
    'Palm_tree_1.007': 'palmA',
    'Palm_tree_2.002': 'palmB',
    'cactus_2.001': 'cactusSmall',
    'cactus_3.005': 'cactusTall',
    'cactus_6.003': 'cactusPaddle',
    'cactus_7.004': 'cactusBig',
    'rock_1.001': 'rockA',
    'rock_2.007': 'rockB',
}


def mat_base_color(mat):
    c = None
    if mat and mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                v = n.inputs['Base Color'].default_value
                c = (v[0], v[1], v[2])
                break
    if c is None and mat:
        c = tuple(mat.diffuse_color[:3])
    if c is None:
        return (1.0, 0.0, 1.0)
    # warm down near-white plaster so it doesn't glare against the sand
    if min(c) > 0.6:
        c = (c[0] * 0.93, c[1] * 0.87, c[2] * 0.76)
    return c


def import_asset_templates(shared_mat):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ASSET_GLB)
    imported = [o for o in set(bpy.data.objects) - before]

    for obj in imported:
        key = KEEP.get(obj.name)
        if key is None or obj.type != 'MESH':
            continue
        me = obj.data.copy()
        me.name = "tpl_" + key
        me.transform(obj.matrix_world)

        # original materials -> per-face swatch UVs, then single shared material
        orig_mats = list(me.materials)
        face_uvs = []
        for poly in me.polygons:
            mi = poly.material_index
            mat = orig_mats[mi] if mi < len(orig_mats) else None
            lin = mat_base_color(mat)
            face_uvs.append(PAL.uv(PAL.index_for_linear(lin)))
        while len(me.uv_layers) > 0:
            me.uv_layers.remove(me.uv_layers[0])
        uv = me.uv_layers.new(name="UVMap")
        for poly, (u, v) in zip(me.polygons, face_uvs):
            for li in poly.loop_indices:
                uv.data[li].uv = (u, v)
        me.materials.clear()
        me.materials.append(shared_mat)

        # normalize: bbox center xy -> 0, bottom z -> 0
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        cx = (min(xs) + max(xs)) / 2.0
        cy = (min(ys) + max(ys)) / 2.0
        bz = min(zs)
        me.transform(Matrix.Translation(Vector((-cx, -cy, -bz))))
        dims = (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
        TEMPLATES[key] = {'mesh': me, 'dims': dims}

    # remove every imported object from the scene (originals are not exported)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)

    missing = [k for k in set(KEEP.values()) if k not in TEMPLATES]
    if missing:
        raise RuntimeError("Asset templates missing: %s" % missing)


_placed_counter = [0]


def place(parent, key, x, y, rot_z=0.0, scale=1.0, z=Z_TOP):
    tpl = TEMPLATES[key]
    _placed_counter[0] += 1
    obj = bpy.data.objects.new("geo_%s_%d" % (key, _placed_counter[0]), tpl['mesh'])
    obj.location = (x, y, z)
    obj.rotation_euler = (0, 0, rot_z)
    obj.scale = (scale, scale, scale)
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ------------------------------------------------------------ mesh builder ---

class TileBuilder:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.face_colors = []

    def _add_face(self, idxs, color):
        self.faces.append(idxs)
        self.face_colors.append(color)

    def quad(self, p0, p1, p2, p3, color):
        base = len(self.verts)
        self.verts.extend([p0, p1, p2, p3])
        self._add_face((base, base + 1, base + 2, base + 3), color)

    def top_quad(self, cx, cy, sx, sy, z, color):
        hx, hy = sx / 2.0, sy / 2.0
        self.quad(
            (cx - hx, cy - hy, z), (cx + hx, cy - hy, z),
            (cx + hx, cy + hy, z), (cx - hx, cy + hy, z), color)

    def box(self, cx, cy, cz, sx, sy, sz, color, top_color=None):
        hx, hy, hz = sx / 2.0, sy / 2.0, sz / 2.0
        b = len(self.verts)
        self.verts.extend([
            (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
            (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
            (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
            (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
        ])
        tc = top_color or color
        self._add_face((b + 0, b + 3, b + 2, b + 1), color)
        self._add_face((b + 4, b + 5, b + 6, b + 7), tc)
        self._add_face((b + 0, b + 1, b + 5, b + 4), color)
        self._add_face((b + 2, b + 3, b + 7, b + 6), color)
        self._add_face((b + 1, b + 2, b + 6, b + 5), color)
        self._add_face((b + 3, b + 0, b + 4, b + 7), color)

    def rot_box(self, cx, cy, cz, sx, sy, sz, angle_z, color, top_color=None):
        before = len(self.verts)
        self.box(0, 0, 0, sx, sy, sz, color, top_color)
        ca, sa = math.cos(angle_z), math.sin(angle_z)
        for i in range(before, len(self.verts)):
            x, y, z = self.verts[i]
            self.verts[i] = (x * ca - y * sa + cx, x * sa + y * ca + cy, z + cz)

    def trapezoid_patch(self, direction, color):
        dx, dy = DIRS[direction]
        pts = [(-1.0, 1.0), (1.0, 1.0), (0.35, 0.2), (-0.35, 0.2)]
        world = []
        for across, toward in pts:
            if dy != 0:
                world.append((across, toward * dy, Z_PATCH))
            else:
                world.append((toward * dx, across, Z_PATCH))
        self.quad(world[0], world[1], world[2], world[3], color)
        f = self.faces[-1]
        a, b2, c2 = self.verts[f[0]], self.verts[f[1]], self.verts[f[2]]
        ux, uy = b2[0] - a[0], b2[1] - a[1]
        vx, vy = c2[0] - a[0], c2[1] - a[1]
        if ux * vy - uy * vx < 0:
            self.faces[-1] = tuple(reversed(f))

    def realize(self, name, material, parent=None, location=(0, 0, 0)):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(v) for v in self.verts], [], [list(f) for f in self.faces])
        mesh.update()
        uv = mesh.uv_layers.new(name="UVMap")
        for poly, color in zip(mesh.polygons, self.face_colors):
            u, v = PAL.uv_name(color)
            for li in poly.loop_indices:
                uv.data[li].uv = (u, v)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        obj.location = location
        if parent is not None:
            obj.parent = parent
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ---------------------------------------------------------- tile features ----

def water_subcells(edges):
    cells = set()
    centers = [-0.75, -0.25, 0.25, 0.75]
    for i, e in enumerate(edges):
        if e != W:
            continue
        dx, dy = DIRS[i]
        for xi, x in enumerate(centers):
            for yi, y in enumerate(centers):
                if dx * x + dy * y > 0.26:
                    cells.add((xi, yi))
    return cells, centers


def add_street(tb, direction):
    dx, dy = DIRS[direction]
    if dy != 0:
        tb.top_quad(0, dy * 0.5, 0.7, 1.0, Z_STREET, "street")
    else:
        tb.top_quad(dx * 0.5, 0, 1.0, 0.7, Z_STREET, "street")


def add_canal(tb, lb, direction):
    dx, dy = DIRS[direction]
    if dy != 0:
        lb.top_quad(0, dy * 0.5, 0.55, 1.0, Z_CANAL, "water")
        for side in (-1, 1):
            tb.box(side * 0.36, dy * 0.5, Z_TOP + 0.05, 0.11, 1.0, 0.11, "stone")
    else:
        lb.top_quad(dx * 0.5, 0, 1.0, 0.55, Z_CANAL, "water")
        for side in (-1, 1):
            tb.box(dx * 0.5, side * 0.36, Z_TOP + 0.05, 1.0, 0.11, 0.11, "stone")


def add_bridge_deck(tb, direction):
    dx, dy = DIRS[direction]
    if dx != 0:
        tb.box(0, 0, Z_TOP + 0.10, 2.0, 0.8, 0.12, "street")
        for side in (-1, 1):
            tb.box(0, side * 0.42, Z_TOP + 0.24, 2.0, 0.08, 0.18, "stone")
    else:
        tb.box(0, 0, Z_TOP + 0.10, 0.8, 2.0, 0.12, "street")
        for side in (-1, 1):
            tb.box(side * 0.42, 0, Z_TOP + 0.24, 0.08, 2.0, 0.18, "stone")


HOUSES = ['houseWide', 'houseRow', 'houseTower', 'houseSmall']


def add_edge_house(parent, name, direction, crowded):
    """Arab house against edge `direction`, long side along the edge, facing tile center."""
    dx, dy = DIRS[direction]
    key = det_pick(name + str(direction) + "house", HOUSES)
    dims = TEMPLATES[key]['dims']
    long_side, short_side = max(dims[0], dims[1]), min(dims[0], dims[1])
    max_long = 1.6 if crowded else 1.98
    s = min(max_long / long_side, 1.15 / short_side, 1.7 / dims[2])
    # rotate so mesh long axis lies along the edge
    long_is_x = dims[0] >= dims[1]
    if dy != 0:
        rot = 0.0 if long_is_x else math.pi / 2
        depth = short_side * s
        off = 1.0 - depth / 2.0 - 0.02
        place(parent, key, 0, dy * off, rot, s)
    else:
        rot = math.pi / 2 if long_is_x else 0.0
        depth = short_side * s
        off = 1.0 - depth / 2.0 - 0.02
        place(parent, key, dx * off, 0, rot, s)


def add_city_block(parent, name):
    key = det_pick(name + "big", ['houseTower', 'houseWide', 'houseSmall'])
    dims = TEMPLATES[key]['dims']
    s = min(1.95 / dims[0], 1.95 / dims[1], 1.9 / dims[2])
    place(parent, key, 0, 0.05, det_pick(name + "rot", [0, math.pi / 2, math.pi, -math.pi / 2]), s)
    key2 = 'houseSmall' if key != 'houseSmall' else 'houseTower'
    d2 = TEMPLATES[key2]['dims']
    s2 = min(0.9 / d2[0], 0.9 / d2[1])
    place(parent, key2, 0.6, -0.6, det_rand(name + "r2", 0, math.pi), s2)


def add_crate(tb, x, y, seed, size=0.24, z=None):
    a = det_rand(seed, 0, math.pi / 2)
    tb.rot_box(x, y, (Z_TOP if z is None else z) + size / 2, size, size, size, a,
               "wood", top_color="woodDark")


def add_crate_cluster(tb, x, y, seed):
    add_crate(tb, x, y, seed + "a", 0.27)
    add_crate(tb, x + 0.24, y + det_rand(seed + "o", -0.1, 0.1), seed + "b", 0.18)
    if det_rand(seed + "s", 0, 1) > 0.45:
        add_crate(tb, x, y, seed + "c", 0.18, z=Z_TOP + 0.27)


def add_archway(tb, street_along_x, offset, seed):
    """Dust2-style stone gate spanning the street."""
    h = 1.05
    if street_along_x:
        for side in (-1, 1):
            tb.box(offset, side * 0.55, Z_TOP + h / 2, 0.24, 0.24, h, "wallSand")
        tb.box(offset, 0, Z_TOP + h + 0.11, 0.3, 1.42, 0.24, "wallSand")
        tb.box(offset, 0, Z_TOP + h + 0.28, 0.36, 0.6, 0.1, "stone")
    else:
        for side in (-1, 1):
            tb.box(side * 0.55, offset, Z_TOP + h / 2, 0.24, 0.24, h, "wallSand")
        tb.box(0, offset, Z_TOP + h + 0.11, 1.42, 0.3, 0.24, "wallSand")
        tb.box(0, offset, Z_TOP + h + 0.28, 0.6, 0.36, 0.1, "stone")


def add_wall_stubs(tb, direction):
    """Low courtyard walls flanking a building edge."""
    dx, dy = DIRS[direction]
    for side in (-1, 1):
        if dy != 0:
            tb.box(side * 0.9, dy * 0.68, Z_TOP + 0.21, 0.13, 0.6, 0.42, "wallSand", top_color="stone")
        else:
            tb.box(dx * 0.68, side * 0.9, Z_TOP + 0.21, 0.6, 0.13, 0.42, "wallSand", top_color="stone")


def add_ruined_walls(tb, parent, seed):
    """Crumbling L-shaped wall remnant with rubble."""
    cx = det_rand(seed + "x", -0.3, 0.3)
    cy = det_rand(seed + "y", -0.3, 0.3)
    tb.box(cx, cy + 0.35, Z_TOP + 0.19, 0.9, 0.13, 0.38, "wallSand", top_color="stone")
    tb.box(cx + 0.55, cy + 0.35, Z_TOP + 0.11, 0.2, 0.13, 0.22, "wallSand", top_color="stone")
    tb.box(cx - 0.45, cy, Z_TOP + 0.16, 0.13, 0.75, 0.32, "wallSand", top_color="stone")
    place(parent, 'rockB', cx + 0.35, cy - 0.15, det_rand(seed + "r", 0, 6.28), 0.07)
    add_crate(tb, cx + 0.05, cy - 0.35, seed + "c", 0.2)


# off-street diagonal corners: streets run along the axes (half-width 0.35),
# so the four diagonal corners of a road tile are always clear sand
ROAD_CRATE_CORNERS = [(-0.62, -0.62), (0.62, -0.62), (-0.62, 0.62), (0.62, 0.62)]

# Painted bombsite letters: flat segments (cx, cy, sx, sy) in letter-local coords
LETTER_SEGS = {
    'A': [(-0.27, 0, 0.17, 1.0), (0.27, 0, 0.17, 1.0), (0, 0.44, 0.70, 0.16), (0, -0.02, 0.42, 0.14)],
    'B': [(-0.30, 0, 0.17, 1.0), (0, 0.44, 0.72, 0.15), (0, 0.0, 0.62, 0.14),
          (0, -0.44, 0.72, 0.15), (0.30, 0.23, 0.16, 0.34), (0.32, -0.23, 0.16, 0.34)],
}


def add_site_plaza(tb, letter, name):
    """Full-tile paved bombsite plaza with a painted letter and crate cover."""
    tb.top_quad(0, 0, 1.96, 1.96, Z_STREET, "street")
    s = 1.15
    for (cx, cy, sx, sy) in LETTER_SEGS[letter]:
        tb.top_quad(cx * s, cy * s, sx * s, sy * s, Z_STREET + 0.012, "awning")
    add_crate_cluster(tb, -0.66, -0.66, name + "sc1")
    add_crate_cluster(tb, 0.66, 0.62, name + "sc2")
    add_crate(tb, 0.7, -0.62, name + "sc3", 0.22)
    for sx_ in (-1, 1):
        for sy_ in (-1, 1):
            tb.box(sx_ * 0.9, sy_ * 0.9, Z_STREET + 0.09, 0.12, 0.12, 0.18, "stone")


def add_oasis_edge(tb, parent, name, direction):
    dx, dy = DIRS[direction]
    tb.trapezoid_patch(direction, "sandDark")

    def at(toward, across):
        return (dx * toward - dy * across, dy * toward + dx * across)

    seed = name + str(direction)
    px, py = at(0.6, -0.3)
    palm = det_pick(seed + "palm", ['palmA', 'palmB'])
    ps = det_rand(seed + "ps", 0.24, 0.3)
    place(parent, palm, px, py, det_rand(seed + "pr", 0, 6.28), ps)

    cx2, cy2 = at(0.55, 0.35)
    cactus = det_pick(seed + "cac", ['cactusTall', 'cactusPaddle', 'cactusSmall'])
    cs = {'cactusTall': 0.3, 'cactusPaddle': 0.35, 'cactusSmall': 0.6}[cactus]
    place(parent, cactus, cx2, cy2, det_rand(seed + "cr", 0, 6.28), cs)

    rx, ry = at(0.82, 0.1)
    rock = det_pick(seed + "rock", ['rockA', 'rockB'])
    place(parent, rock, rx, ry, det_rand(seed + "rr", 0, 6.28), det_rand(seed + "rs", 0.08, 0.13))


def add_oasis_full(tb, parent, name):
    tb.top_quad(0, 0, 1.9, 1.9, Z_PATCH, "sandDark")
    place(parent, 'palmA', -0.5, 0.45, det_rand(name + "p1", 0, 6.28), 0.3)
    place(parent, 'palmB', 0.55, -0.4, det_rand(name + "p2", 0, 6.28), 0.27)
    place(parent, 'palmB', 0.5, 0.6, det_rand(name + "p3", 0, 6.28), 0.22)
    place(parent, 'cactusBig', -0.55, -0.5, det_rand(name + "c1", 0, 6.28), 0.22)
    place(parent, 'cactusSmall', -0.1, -0.65, det_rand(name + "c2", 0, 6.28), 0.55)
    place(parent, 'rockA', 0.05, 0.1, det_rand(name + "r1", 0, 6.28), 0.12)
    place(parent, 'rockB', -0.7, 0.05, det_rand(name + "r2", 0, 6.28), 0.1)
    # small market awning stand
    for sx in (-1, 1):
        tb.box(0.55 + sx * 0.28, -0.62, Z_TOP + 0.25, 0.05, 0.05, 0.5, "woodDark")
    tb.rot_box(0.55, -0.68, Z_TOP + 0.52, 0.7, 0.45, 0.03, 0.0, "awning")


# ---------------------------------------------------------------- assembly ---

def build_tile(name, edges, material, location, variant_seed=""):
    suffix = "_Tile" if not variant_seed else "_Tile_" + variant_seed
    root = bpy.data.objects.new(name + suffix, None)
    root.location = location
    bpy.context.scene.collection.objects.link(root)

    tb = TileBuilder()   # solid geometry
    lb = TileBuilder()   # liquid geometry -> separate "_Liquid" mesh (animated water shader)
    all_city = all(e == C for e in edges)
    all_water = all(e == W for e in edges)
    all_forest = all(e == F for e in edges)
    is_bridge = name in ('Bridge', 'RiverBridge')
    is_site = name in ('SiteA', 'SiteB')

    ground_color = "plaza" if all_city or name.startswith('RoadCity') or is_site else "sand"
    cells, centers = water_subcells(edges)

    # Water is INSET below ground level: underwater floor at Z_FLOOR, water
    # surface at Z_LAKE, land capped at Z_TOP - the cap sides form the banks.
    Z_FLOOR = 0.09
    Z_LAKE = 0.115
    if all_water:
        tb.box(0, 0, Z_FLOOR - 0.22, 2.0, 2.0, 0.44, "sandDark", top_color="sandDark")
        lb.top_quad(0, 0, 2.0, 2.0, Z_LAKE, "water")
    elif cells:
        tb.box(0, 0, Z_FLOOR - 0.22, 2.0, 2.0, 0.44, "sandDark", top_color="sandDark")
        for xi, x in enumerate(centers):
            for yi, y in enumerate(centers):
                if (xi, yi) in cells:
                    lb.top_quad(x, y, 0.5, 0.5, Z_LAKE, "water")
                else:
                    tb.box(x, y, (Z_FLOOR + Z_TOP) / 2, 0.5, 0.5, Z_TOP - Z_FLOOR,
                           "sandDark", top_color=ground_color)
    else:
        tb.box(0, 0, Z_TOP - 0.25, 2.0, 2.0, 0.5, "sandDark", top_color=ground_color)

    road_dirs = [i for i, e in enumerate(edges) if e == R]
    river_dirs = [i for i, e in enumerate(edges) if e == RV]
    city_dirs = [i for i, e in enumerate(edges) if e == C]

    for i in river_dirs:
        add_canal(tb, lb, i)
    if river_dirs and not is_bridge:
        lb.top_quad(0, 0, 0.55, 0.55, Z_CANAL, "water")

    if is_bridge:
        add_bridge_deck(tb, road_dirs[0])
    elif is_site:
        add_site_plaza(tb, name[-1], name)
    else:
        for i in road_dirs:
            add_street(tb, i)
        if road_dirs:
            tb.top_quad(0, 0, 0.7, 0.7, Z_STREET, "street")

    if all_city:
        add_city_block(root, name)
    else:
        crowded = len(city_dirs) > 1
        for i in city_dirs:
            add_edge_house(root, name, i, crowded)

    if all_forest:
        add_oasis_full(tb, root, name)
    else:
        for i, e in enumerate(edges):
            if e == F:
                add_oasis_edge(tb, root, name, i)

    # ---- Dust2 street dressing ----
    # crates at off-street diagonal corners of pure road tiles
    if road_dirs and not is_bridge and not is_site and not city_dirs and F not in edges and W not in edges and RV not in edges:
        n_spots = 1 if det_rand(name + "ncrate", 0, 1) < 0.6 else 2
        first = int(det_rand(name + "pick", 0, 3.999))
        for k in range(n_spots):
            cx0, cy0 = ROAD_CRATE_CORNERS[(first + k * 2) % 4]
            add_crate_cluster(tb, cx0 + det_rand(name + "jx" + str(k), -0.12, 0.12),
                              cy0 + det_rand(name + "jy" + str(k), -0.12, 0.12), name + "cr" + str(k))

    # courtyard wall stubs flanking buildings, crates on mixed city/road plazas
    if city_dirs and not all_city:
        if len(city_dirs) <= 2:
            for i in city_dirs:
                add_wall_stubs(tb, i)
        if road_dirs:
            add_crate_cluster(tb, 0.62 * (1 if 1 not in city_dirs else -1), -0.62 if 2 not in road_dirs else 0.62,
                              name + "plazacrate")
    if all_city:
        add_crate_cluster(tb, -0.68, -0.68, name + "cityyard")

    if name == 'Grass' and variant_seed:
        if variant_seed == 'v1':
            cac = det_pick(name + 'vc', ['cactusTall', 'cactusBig'])
            place(root, cac, det_rand(name + 'cx', -0.4, 0.4), det_rand(name + 'cy', -0.4, 0.4),
                  det_rand(name + 'cr', 0, 6.28), 0.25)
        elif variant_seed == 'v2':
            place(root, 'rockA', det_rand(name + 'rx', -0.4, 0.4), det_rand(name + 'ry', -0.4, 0.4),
                  det_rand(name + 'rr', 0, 6.28), 0.11)
            place(root, 'cactusSmall', det_rand(name + 'sx', -0.6, 0.6), det_rand(name + 'sy', -0.6, 0.6),
                  det_rand(name + 'sr', 0, 6.28), 0.5)
        elif variant_seed == 'v3':
            add_ruined_walls(tb, root, name + 'ruin')

    if name == 'RoadStraight' and variant_seed:
        street_along_x = True  # base edges [G,R,G,R]: road E-W
        if variant_seed == 'v1':
            add_archway(tb, street_along_x, det_rand(name + 'aoff', -0.35, 0.35), name + 'arch')
        elif variant_seed == 'v2':
            add_crate_cluster(tb, -0.55, 0.62, name + 'v2a')
            add_crate_cluster(tb, 0.4, -0.62, name + 'v2b')
            place(root, 'rockB', -0.5, -0.6, det_rand(name + 'v2r', 0, 6.28), 0.08)

    tb.realize("geo_" + name + (variant_seed or "base"), material, parent=root)
    if lb.faces:
        lb.realize("geo_" + name + (variant_seed or "") + "_Liquid", material, parent=root)
    return root


# --------------------------------------------------------------------- main --

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    mat = bpy.data.materials.new("CS2_Atlas")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")

    import_asset_templates(mat)

    # atlas can only be finalized after harvesting asset colors
    tex_dir = os.path.join(OUT_DIR, "Textures")
    os.makedirs(tex_dir, exist_ok=True)
    atlas_path = os.path.join(tex_dir, "CS2-Atlas.png")
    atlas_img = PAL.save_png(atlas_path)

    tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex_node.image = atlas_img
    tex_node.interpolation = 'Closest'
    mat.node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = 1.0

    # IMPORTANT: every tile root must stay at the origin - the renderer clones
    # models with applyPosition=false and any baked offset displaces the tile.
    for name, edges in TILE_DEFS:
        build_tile(name, edges, mat, (0, 0, 0))

    build_tile('Grass', [G, G, G, G], mat, (0, 0, 0), variant_seed='v1')
    build_tile('Grass', [G, G, G, G], mat, (0, 0, 0), variant_seed='v2')
    build_tile('Grass', [G, G, G, G], mat, (0, 0, 0), variant_seed='v3')
    build_tile('RoadStraight', [G, R, G, R], mat, (0, 0, 0), variant_seed='v1')
    build_tile('RoadStraight', [G, R, G, R], mat, (0, 0, 0), variant_seed='v2')

    tb = TileBuilder()
    tb.top_quad(0, 0, 1.0, 1.0, 0.0, "white")
    tb.realize("Wave_Quad", mat, location=(0, 0, 0))

    glb_path = os.path.join(OUT_DIR, "CS2Tiles.glb")
    bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB')
    print("EXPORTED:", glb_path)
    print("ATLAS:", atlas_path, "swatches:", len(PAL.colors))


main()
