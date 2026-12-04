#!/usr/bin/env python3
"""
Blender 4.0+ V5 Assets:
- tree_pine.glb & tree_oak.glb (single-mesh vertex-colored destructible trees for InstancedMesh forests)
- grass_tuft.glb (single-mesh vertex-colored flammable grass cluster)
- cultivator.glb (Flying Sword Immortal riding a jade-gold flying sword with flowing robes!)
- flamer_tank.glb (Armored Napalm / Flamethrower Assault Tank with pressurized fuel drums!)
"""
import bpy
import bmesh
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj):
    if obj.type == 'MESH':
        for p in obj.data.polygons:
            p.use_smooth = True


def add_bevel(obj, w=0.04):
    m = obj.modifiers.new("Bevel", 'BEVEL')
    m.width = w
    m.segments = 2
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(32)


def add_sculpt(obj, sub=1, disp=0.12, scale=0.6):
    if sub > 0:
        s = obj.modifiers.new("Sub", 'SUBSURF')
        s.levels = sub; s.render_levels = sub
    if disp > 0:
        t = bpy.data.textures.new(f"T_{obj.name}", type='CLOUDS')
        t.noise_scale = scale; t.noise_depth = 2
        d = obj.modifiers.new("Disp", 'DISPLACE')
        d.texture = t; d.strength = disp; d.mid_level = 0.5
    set_smooth(obj)


def make_mat(name, color, metallic=0.1, roughness=0.65, emission=None, emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def paint_vcol(obj, rgb):
    obj["vcol_r"], obj["vcol_g"], obj["vcol_b"] = float(rgb[0]), float(rgb[1]), float(rgb[2])


def create_box(name, loc, scale, rot=(0, 0, 0), col=None, mat=None, bevel=0.0, smooth=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0: add_bevel(o, bevel)
    if smooth: set_smooth(o)
    if col: paint_vcol(o, col)
    if mat: o.data.materials.append(mat)
    return o


def create_cyl(name, loc, r, depth, segs=14, rot=(0, 0, 0), col=None, mat=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; set_smooth(o)
    if col: paint_vcol(o, col)
    if mat: o.data.materials.append(mat)
    return o


def create_cone(name, loc, r1, r2, depth, segs=12, rot=(0, 0, 0), col=None, mat=None):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; set_smooth(o)
    if col: paint_vcol(o, col)
    if mat: o.data.materials.append(mat)
    return o


def create_sphere(name, loc, r, scale=(1, 1, 1), segs=14, rings=10, col=None, mat=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=r, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    set_smooth(o)
    if col: paint_vcol(o, col)
    if mat: o.data.materials.append(mat)
    return o


def create_torus(name, loc, major_r, minor_r, rot=(0, 0, 0), col=None, mat=None, major_s=18, minor_s=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=major_r, minor_radius=minor_r, major_segments=major_s, minor_segments=minor_s, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; set_smooth(o)
    if col: paint_vcol(o, col)
    if mat: o.data.materials.append(mat)
    return o


def apply_uv_vcol(obj, uv_scale=0.5, bake_vcol=True):
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    cl = bm.loops.layers.color.verify() if bake_vcol else None
    r, g, b = obj.get("vcol_r", 0.5), obj.get("vcol_g", 0.5), obj.get("vcol_b", 0.5)
    mw = obj.matrix_world
    for f in bm.faces:
        n = f.normal; ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = mw @ loop.vert.co
            u, v = (co.x, co.y) if az >= ax and az >= ay else ((co.y, co.z) if ax >= ay else (co.x, co.z))
            loop[uv].uv = (u * uv_scale, v * uv_scale)
            if bake_vcol:
                ao = min(1.0, max(0.55, 0.65 + co.z * 0.05))
                loop[cl] = (r * ao, g * ao, b * ao, 1.0)
    bm.to_mesh(me); bm.free()


def export_instanced(filename, uv_scale=0.5):
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try: bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception: pass
        apply_uv_vcol(o, uv_scale, True)
        o.data.materials.clear()
    if len(objs) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.data.materials.append(make_mat("Env_Instanced", (1, 1, 1), 0.04, 0.85))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT_DIR, filename), export_format='GLB', export_apply=True, export_normals=True, export_texcoords=True, export_attributes=True)
    print(f"[V5 INST] {filename:20s} -> {len(merged.data.vertices):5d} verts")


def export_hero(filename, uv_scale=0.5):
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try: bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception: pass
        apply_uv_vcol(o, uv_scale, False)
    if len(objs) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT_DIR, filename), export_format='GLB', export_apply=True, export_normals=True, export_texcoords=True)
    print(f"[V5 HERO] {filename:20s} -> {len(merged.data.vertices):5d} verts")


def build_tree_pine():
    clear_scene()
    bark = (0.24, 0.16, 0.10)
    pine1 = (0.12, 0.25, 0.13)
    pine2 = (0.15, 0.30, 0.15)
    create_cone("Trunk", (0, 0, 5.5), 0.65, 0.18, 11.0, 10, col=bark)
    for idx, (z, r1, h, c) in enumerate([(4.2, 4.2, 4.8, pine1), (7.0, 3.4, 4.4, pine2), (9.6, 2.5, 4.0, pine1), (11.8, 1.6, 3.2, pine2)]):
        cn = create_cone(f"Tier_{idx}", (0, 0, z), r1, 0.15, h, 12, col=c)
        add_sculpt(cn, 0, 0.35, 0.9)
    export_instanced("tree_pine.glb", 0.25)


def build_tree_oak():
    clear_scene()
    bark = (0.26, 0.18, 0.12)
    leaf1 = (0.18, 0.29, 0.12)
    leaf2 = (0.25, 0.31, 0.13)
    create_cone("Trunk", (0, 0, 3.6), 0.78, 0.42, 7.2, 10, col=bark)
    for i, (bx, by, bz, rx, ry) in enumerate([(1.2, 0.4, 5.8, 0.4, -0.5), (-1.1, -0.5, 5.6, -0.4, 0.5)]):
        create_cyl(f"Br_{i}", (bx, by, bz), 0.26, 3.4, 8, (rx, ry, 0), col=bark)
    for i, (lx, ly, lz, rad, col) in enumerate([(0, 0, 8.8, 4.0, leaf1), (2.4, 1.2, 7.6, 2.8, leaf2), (-2.3, -1.0, 7.8, 3.0, leaf1), (0.8, -2.1, 8.0, 2.7, leaf2), (-1.2, 2.0, 8.2, 2.6, leaf1)]):
        sp = create_sphere(f"Crown_{i}", (lx, ly, lz), rad, (1.1, 1.0, 0.78), 12, 8, col=col)
        add_sculpt(sp, 0, 0.55, 1.2)
    export_instanced("tree_oak.glb", 0.25)


def build_grass_tuft():
    clear_scene()
    g1 = (0.22, 0.34, 0.14)
    g2 = (0.30, 0.38, 0.16)
    for i in range(7):
        a = (i / 7.0) * math.tau
        create_cone(f"Bl_{i}", (math.cos(a) * 0.65, math.sin(a) * 0.65, 0.85), 0.32, 0.02, 1.8 + (i % 2) * 0.5, 4, (math.sin(a) * 0.35, -math.cos(a) * 0.35, 0), col=g1 if i % 2 == 0 else g2)
    export_instanced("grass_tuft.glb", 1.0)


def build_cultivator():
    """Levitating Taoist Sword Immortal (修仙剑仙) riding a giant jade-gold flying sword + circling spirit blades!"""
    clear_scene()
    robe = make_mat("Cloth_ImmortalRobe", (0.84, 0.88, 0.92), 0.10, 0.62)
    trim = make_mat("Steel_JadeGold", (0.78, 0.62, 0.22), 0.85, 0.26)
    skin = make_mat("Flesh_Immortal", (0.86, 0.72, 0.60), 0.04, 0.55)
    hair = make_mat("Cloth_Hair", (0.08, 0.08, 0.10), 0.10, 0.45)
    blade = make_mat("Emit_JadeSword", (0.35, 0.92, 0.78), 0.75, 0.15, emission=(0.25, 0.85, 0.70), emission_strength=1.4)

    # Giant flying sword underfoot (facing +Y -> -Z forward!)
    create_box("FlySwordBlade", (0, 0.8, 0.22), (0.68, 5.6, 0.12), mat=blade, bevel=0.04)
    create_box("FlySwordGuard", (0, -2.0, 0.24), (1.75, 0.35, 0.24), mat=trim, bevel=0.04)
    create_cyl("FlySwordHilt", (0, -2.75, 0.24), 0.14, 1.2, 10, (math.radians(90), 0, 0), mat=trim)

    # Flowing white-gold Taoist immortal figure standing atop the sword!
    create_cone("LowerRobe", (0, -0.1, 1.45), 0.85, 0.38, 2.3, 14, mat=robe)
    create_box("Sash", (0, 0.18, 1.75), (0.78, 0.45, 0.25), mat=trim, bevel=0.03)
    create_cyl("Torso", (0, 0.0, 2.85), 0.40, 1.15, 12, mat=robe)
    for side in (-1, 1):
        create_cone(f"Sleeve_{side}", (side * 0.72, 0.28, 2.65), 0.32, 0.16, 1.25, 10, (math.radians(55), 0, math.radians(-24 * side)), mat=robe)
    create_sphere("Head", (0, 0.05, 3.72), 0.30, (0.95, 1.0, 1.05), 14, 10, mat=skin)
    create_sphere("HairBun", (0, -0.05, 4.02), 0.16, (1, 1, 1.1), 10, 8, mat=hair)
    create_torus("Crown", (0, -0.05, 4.02), 0.18, 0.03, mat=trim, major_s=14, minor_s=6)

    # Halo of 6 floating spirit swords arrayed behind the immortal's back!
    for k in range(6):
        ang = (k / 5.0) * math.pi - math.pi * 0.5
        sx = math.sin(ang) * 2.1
        sz = 3.2 + math.cos(ang) * 1.6
        create_box(f"HaloSword_{k}", (sx, -0.95, sz), (0.14, 0.08, 2.2), (0, ang * 0.6, 0), mat=blade)
        create_box(f"HaloGuard_{k}", (sx, -0.95, sz - 0.75), (0.48, 0.10, 0.10), (0, ang * 0.6, 0), mat=trim)

    export_hero("cultivator.glb", 0.6)


def build_flamer_tank():
    """Heavy Armored Napalm / Flamethrower Tank with giant pressurized fuel drums & twin flamethrower nozzles!"""
    clear_scene()
    hull = make_mat("Steel_FlamerHull", (0.28, 0.20, 0.16), 0.65, 0.45)
    drum = make_mat("Steel_NapalmRed", (0.64, 0.14, 0.08), 0.62, 0.38)
    dark = make_mat("Steel_FlamerDark", (0.14, 0.15, 0.17), 0.82, 0.36)
    pilot = make_mat("Emit_PilotFlame", (1.0, 0.48, 0.10), 0.0, 0.1, emission=(1.0, 0.45, 0.08), emission_strength=2.2)

    create_box("Chassis", (0, 0, 1.05), (3.1, 5.6, 1.08), mat=hull, bevel=0.12, smooth=True)
    create_box("DozerBlade", (0, 3.25, 0.68), (3.6, 0.32, 1.25), (math.radians(-22), 0, 0), mat=dark, bevel=0.06)
    for side in (-1, 1):
        create_box(f"Track_{side}", (side * 1.55, 0, 0.58), (0.68, 5.8, 1.05), mat=dark, bevel=0.06)
        # Giant pressurized red napalm drums mounted on rear flanks!
        create_cyl(f"FuelDrum_{side}", (side * 1.12, -1.65, 2.05), 0.64, 2.6, 16, (math.radians(90), 0, 0), mat=drum)
    create_box("Turret", (0, 0.65, 1.98), (2.2, 2.4, 0.95), mat=hull, bevel=0.14, smooth=True)
    for side in (-1, 1):
        create_cyl(f"FlamerNozzle_{side}", (side * 0.65, 3.45, 2.0), 0.18, 3.6, 14, (math.radians(90), 0, 0), mat=dark)
        create_sphere(f"Ignite_{side}", (side * 0.65, 5.32, 2.0), 0.20, (1, 1.3, 1), 10, 8, mat=pilot)
    export_hero("flamer_tank.glb", 0.5)


if __name__ == "__main__":
    build_tree_pine()
    build_tree_oak()
    build_grass_tuft()
    build_cultivator()
    build_flamer_tank()
    print("=== V5 PROPS (TREES, GRASS, SWORD CULTIVATOR, FLAMER TANK) EXPORTED ===")
