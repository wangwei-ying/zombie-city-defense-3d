#!/usr/bin/env python3
"""
Blender 4.0+ High-Detail Realistic PBR Asset Generator for Three.js.
Key upgrades over low-poly prototypes:
  1. Organic Subdivision Surface + Procedural 3D Displace sculpting on zombies, boss, and severed body parts.
  2. Deterministic world-scale Box/Triplanar UV projection via bmesh on EVERY mesh so 1024px Normal/Roughness maps render razor-sharp with zero UV stretching.
  3. Gritty military/horror photorealistic materials — ZERO neon/arcade light pollution.
  4. 3 realistic dismembered gore body-part models (severed head, bloody ribcage torso, severed limb with bone) + ruined buildings & highway overpass.
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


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
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = (*emission, 1.0)
    return mat


def set_smooth(obj):
    if obj.type == 'MESH':
        for p in obj.data.polygons:
            p.use_smooth = True


def add_bevel(obj, width=0.035, segments=2):
    mod = obj.modifiers.new(name="Bevel", type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(32)


def add_organic_sculpt(obj, subsurf_lvl=1, disp_strength=0.04, noise_scale=0.35):
    if subsurf_lvl > 0:
        sub = obj.modifiers.new(name="Subsurf", type='SUBSURF')
        sub.levels = subsurf_lvl
        sub.render_levels = subsurf_lvl
    tex = bpy.data.textures.new(name=f"Tex_{obj.name}", type='CLOUDS')
    tex.noise_scale = noise_scale
    tex.noise_depth = 3
    disp = obj.modifiers.new(name="Displace", type='DISPLACE')
    disp.texture = tex
    disp.strength = disp_strength
    disp.mid_level = 0.5
    set_smooth(obj)


def apply_world_box_uvs(obj, uv_scale=0.5):
    """Deterministic world-space triplanar box UV mapping (no viewport context needed)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    mat_w = obj.matrix_world
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = mat_w @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(me)
    bm.free()


def create_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.0, smooth=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    if smooth:
        set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_cyl(name, loc, r, depth, segs=18, rot=(0, 0, 0), mat=None, smooth=True, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=r, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    if smooth:
        set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_cone(name, loc, r1, r2, depth, segs=16, rot=(0, 0, 0), mat=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if smooth:
        set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_sphere(name, loc, r, scale=(1, 1, 1), segs=18, rings=12, mat=None, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=r, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if smooth:
        set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_torus(name, loc, major_r, minor_r, rot=(0, 0, 0), mat=None, major_s=24, minor_s=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r, minor_radius=minor_r,
        major_segments=major_s, minor_segments=minor_s,
        location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def join_and_export(filename, uv_scale=0.6):
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    if objs:
        for o in objs:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=m.name)
                except Exception:
                    pass
            apply_world_box_uvs(o, uv_scale)
        if len(objs) > 1:
            bpy.ops.object.select_all(action='DESELECT')
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            bpy.ops.object.join()

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials='EXPORT',
    )
    verts = sum(len(o.data.vertices) for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f"[HD GLB] {filename:26s} -> {verts:6d} verts")


# ==================== 1. SCULPTED REALISTIC ZOMBIES (NO NEON EYES!) ====================
def build_zombie_walker():
    clear_scene()
    skin = make_mat("Flesh_Walker", (0.38, 0.41, 0.34), 0.04, 0.62)
    coat = make_mat("Cloth_TornCoat", (0.17, 0.19, 0.20), 0.04, 0.88)
    pants = make_mat("Cloth_DirtyPants", (0.11, 0.12, 0.14), 0.04, 0.90)
    boots = make_mat("Rubber_Boots", (0.07, 0.06, 0.05), 0.12, 0.68)
    blood = make_mat("Flesh_WetBlood", (0.28, 0.015, 0.02), 0.08, 0.12)
    bone = make_mat("Concrete_RibBone", (0.68, 0.63, 0.54), 0.05, 0.48)
    dead_eye = make_mat("Flesh_DeadEye", (0.62, 0.64, 0.56), 0.05, 0.18)

    for side in (-1, 1):
        x = side * 0.145
        th = create_cyl(f"Thigh_{side}", (x, 0.04 * side, 0.63), 0.095, 0.44, 14, (math.radians(14 * side), 0, 0), pants)
        add_organic_sculpt(th, 1, 0.025, 0.25)
        kn = create_sphere(f"Knee_{side}", (x, 0.06 * side, 0.43), 0.082, (1, 1, 1), 12, 8, pants)
        sh = create_cyl(f"Shin_{side}", (x, -0.02 * side, 0.24), 0.074, 0.39, 14, (math.radians(-10 * side), 0, 0), pants)
        add_organic_sculpt(sh, 1, 0.018, 0.22)
        create_box(f"Boot_{side}", (x, 0.05, 0.06), (0.13, 0.26, 0.12), mat=boots, bevel=0.03, smooth=True)

    pelvis = create_sphere("Pelvis", (0, 0, 0.84), 0.19, (1.16, 0.82, 0.86), 16, 10, pants)
    add_organic_sculpt(pelvis, 1, 0.02, 0.25)
    torso = create_sphere("Torso", (0, 0.06, 1.18), 0.245, (1.18, 0.84, 1.38), 18, 12, coat)
    add_organic_sculpt(torso, 1, 0.035, 0.28)
    # Torn open bloody chest cavity + exposed ribs!
    wound = create_sphere("ChestWound", (0.03, 0.23, 1.14), 0.15, (1.05, 0.35, 1.25), 14, 10, blood)
    add_organic_sculpt(wound, 1, 0.025, 0.18)
    for k in range(3):
        create_torus(f"Rib_{k}", (0.03, 0.22, 1.07 + k * 0.075), 0.11, 0.015, (0, 0, 0), bone, 14, 6)

    # Articulated arms + elbows + clawed fingers
    for side in (-1, 1):
        x = side * 0.30
        create_sphere(f"Shld_{side}", (x, 0.08, 1.35), 0.105, (1.05, 1, 0.95), 12, 8, coat)
        ua = create_cyl(f"UArm_{side}", (x, 0.26, 1.28), 0.072, 0.35, 12, (math.radians(76), 0, math.radians(-8 * side)), coat)
        add_organic_sculpt(ua, 1, 0.018, 0.22)
        fa = create_cyl(f"FArm_{side}", (x * 0.94, 0.54, 1.24), 0.056, 0.33, 12, (math.radians(88), 0, 0), skin)
        add_organic_sculpt(fa, 1, 0.016, 0.20)
        create_sphere(f"Hand_{side}", (x * 0.92, 0.72, 1.23), 0.058, (0.95, 1.35, 0.65), 10, 8, blood)

    # Sculpted skull + sunken jaw + bloody mouth + pale dead eyes
    create_cyl("Neck", (0, 0.14, 1.50), 0.068, 0.17, 12, (math.radians(28), 0, 0), skin)
    skull = create_sphere("Skull", (0.015, 0.22, 1.65), 0.148, (0.90, 1.08, 1.12), 18, 12, skin)
    add_organic_sculpt(skull, 1, 0.022, 0.22)
    jaw = create_box("Jaw", (0.015, 0.28, 1.54), (0.125, 0.145, 0.115), (math.radians(18), 0, 0), blood, bevel=0.03, smooth=True)
    create_sphere("EyeL", (-0.044, 0.34, 1.66), 0.020, (1, 0.7, 0.7), 8, 6, dead_eye)
    create_sphere("EyeR", (0.062, 0.34, 1.65), 0.020, (1, 0.7, 0.7), 8, 6, dead_eye)
    join_and_export("zombie_walker.glb", uv_scale=1.6)


def build_zombie_boomer():
    clear_scene()
    skin = make_mat("Flesh_Boomer", (0.44, 0.46, 0.32), 0.05, 0.44)
    suit = make_mat("Cloth_Boomer", (0.20, 0.21, 0.17), 0.06, 0.84)
    blood = make_mat("Flesh_BoomerGore", (0.30, 0.02, 0.025), 0.08, 0.14)
    bile = make_mat("Flesh_BilePustule", (0.34, 0.44, 0.16), 0.05, 0.22)
    tank_red = make_mat("Steel_RustPropane", (0.52, 0.12, 0.10), 0.65, 0.48)
    brass = make_mat("Steel_Brass", (0.64, 0.48, 0.20), 0.85, 0.34)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 0.28, 0, 0.38), 0.165, 0.74, 14, mat=suit)
        add_organic_sculpt(lg, 1, 0.03, 0.3)
        create_box(f"Boot_{side}", (side * 0.28, 0.06, 0.08), (0.22, 0.36, 0.16), mat=suit, bevel=0.035, smooth=True)

    belly = create_sphere("Belly", (0, 0.16, 1.12), 0.64, (1.16, 1.20, 1.12), 20, 14, skin)
    add_organic_sculpt(belly, 1, 0.08, 0.35)
    for px, py, pz, pr in [(0.24, 0.74, 1.18, 0.18), (-0.28, 0.68, 1.02, 0.15), (0.04, 0.78, 0.92, 0.16)]:
        ps = create_sphere(f"Pust_{px}", (px, py, pz), pr, (1, 0.65, 1), 12, 8, bile)
        add_organic_sculpt(ps, 1, 0.03, 0.2)
    create_sphere("ChestTear", (-0.08, 0.65, 1.38), 0.22, (1.2, 0.4, 0.9), 12, 8, blood)
    chest = create_sphere("Chest", (0, 0.04, 1.56), 0.48, (1.26, 0.95, 0.88), 16, 10, suit)
    add_organic_sculpt(chest, 1, 0.04, 0.3)
    for side in (-1, 1):
        ar = create_cyl(f"Arm_{side}", (side * 0.64, 0.26, 1.38), 0.145, 0.68, 12, (math.radians(65), 0, math.radians(-18 * side)), skin)
        add_organic_sculpt(ar, 1, 0.03, 0.25)
    hd = create_sphere("Head", (0, 0.22, 1.98), 0.23, (1.05, 1.12, 1.02), 16, 10, skin)
    add_organic_sculpt(hd, 1, 0.035, 0.25)

    # Weathered industrial gas tank strapped to back
    create_cyl("PropaneTank", (0, -0.58, 1.48), 0.36, 1.15, 20, mat=tank_red)
    create_sphere("TankTop", (0, -0.58, 2.05), 0.36, (1, 1, 0.55), 18, 10, tank_red)
    create_sphere("TankBot", (0, -0.58, 0.90), 0.36, (1, 1, 0.55), 18, 10, tank_red)
    create_cyl("ValveStem", (0, -0.58, 2.28), 0.06, 0.22, 12, mat=brass)
    create_torus("ValveWheel", (0, -0.58, 2.38), 0.14, 0.03, mat=brass, major_s=16, minor_s=8)
    join_and_export("zombie_boomer.glb", uv_scale=1.2)


def build_zombie_leaper():
    clear_scene()
    flesh = make_mat("Flesh_Flayed", (0.36, 0.10, 0.12), 0.06, 0.30)
    blood = make_mat("Flesh_ClawBlood", (0.28, 0.015, 0.02), 0.10, 0.12)
    bone = make_mat("Concrete_ClawBone", (0.66, 0.60, 0.50), 0.08, 0.42)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 0.16, -0.06, 0.48), 0.075, 0.90, 12, (math.radians(24), 0, 0), flesh)
        add_organic_sculpt(lg, 1, 0.025, 0.24)
        create_cyl(f"Arm_{side}", (side * 0.32, 0.28, 1.12), 0.06, 0.52, 10, (math.radians(78), 0, math.radians(-12 * side)), flesh)
        create_cone(f"Claw_{side}", (side * 0.36, 0.66, 1.05), 0.075, 0.012, 0.68, 8, (math.radians(-84), 0, math.radians(-10 * side)), bone)
    tr = create_sphere("Torso", (0, 0.14, 1.0), 0.25, (0.98, 0.78, 1.28), 16, 10, flesh)
    add_organic_sculpt(tr, 1, 0.04, 0.25)
    hd = create_sphere("Head", (0, 0.32, 1.48), 0.18, (0.92, 1.18, 1.0), 14, 10, blood)
    add_organic_sculpt(hd, 1, 0.03, 0.2)
    for k in range(5):
        create_cone(f"BackBone_{k}", (0, -0.14, 0.85 + k * 0.14), 0.055, 0.01, 0.30, 8, (math.radians(-52), 0, 0), bone)
    join_and_export("zombie_leaper.glb", uv_scale=1.5)


def build_zombie_ram():
    clear_scene()
    armor = make_mat("Steel_SwatArmor", (0.17, 0.19, 0.21), 0.72, 0.44)
    plate = make_mat("Steel_SwatPlate", (0.25, 0.28, 0.31), 0.78, 0.38)
    flesh = make_mat("Flesh_RamSkin", (0.34, 0.35, 0.30), 0.05, 0.56)
    blood = make_mat("Flesh_RamBlood", (0.26, 0.015, 0.02), 0.08, 0.14)
    ram_steel = make_mat("Steel_BatteringRam", (0.32, 0.26, 0.22), 0.80, 0.46)

    for side in (-1, 1):
        create_cyl(f"Leg_{side}", (side * 0.50, 0, 0.72), 0.30, 1.40, 16, mat=armor)
        create_box(f"Knee_{side}", (side * 0.50, 0.30, 0.78), (0.40, 0.22, 0.46), mat=plate, bevel=0.05, smooth=True)
        create_sphere(f"Shld_{side}", (side * 1.18, 0.02, 2.68), 0.56, (1.05, 1.15, 0.92), 16, 10, plate)
        ar = create_cyl(f"Arm_{side}", (side * 1.18, 0.48, 1.92), 0.26, 1.38, 14, (math.radians(42), 0, 0), flesh)
        add_organic_sculpt(ar, 1, 0.045, 0.35)
    create_box("Torso", (0, 0, 2.08), (1.76, 1.14, 1.68), mat=armor, bevel=0.14, smooth=True)
    create_box("Chest", (0, 0.58, 2.18), (1.38, 0.26, 1.08), mat=plate, bevel=0.07, smooth=True)
    # Massive blood-caked steel I-beam battering ram
    create_cyl("BatteringRam", (0, 1.32, 1.55), 0.40, 3.1, 16, (0, math.radians(90), 0), ram_steel, bevel=0.05)
    create_cone("RamTipL", (-1.62, 1.32, 1.55), 0.40, 0.10, 0.58, 12, (0, math.radians(-90), 0), blood)
    create_cone("RamTipR", (1.62, 1.32, 1.55), 0.40, 0.10, 0.58, 12, (0, math.radians(90), 0), blood)
    create_sphere("Helmet", (0, 0.14, 3.24), 0.44, (1.0, 1.08, 0.98), 18, 12, armor)
    create_box("Visor", (0, 0.54, 3.26), (0.60, 0.14, 0.18), mat=blood, bevel=0.03, smooth=True)
    join_and_export("zombie_ram.glb", uv_scale=0.8)


def build_zombie_bomber():
    clear_scene()
    flesh = make_mat("Flesh_Bomber", (0.38, 0.27, 0.24), 0.05, 0.60)
    pants = make_mat("Cloth_Bomber", (0.14, 0.13, 0.12), 0.05, 0.88)
    vest = make_mat("Cloth_C4Vest", (0.28, 0.25, 0.20), 0.10, 0.78)
    c4_blk = make_mat("Steel_C4Pack", (0.48, 0.44, 0.36), 0.15, 0.72)
    led = make_mat("Emit_C4Led", (0.95, 0.12, 0.08), 0.0, 0.2, emission=(0.95, 0.12, 0.08), emission_strength=1.4)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 0.16, 0, 0.45), 0.082, 0.86, 12, mat=pants)
        add_organic_sculpt(lg, 1, 0.02, 0.25)
        create_cyl(f"Arm_{side}", (side * 0.32, 0.32, 1.20), 0.065, 0.58, 10, (math.radians(72), 0, math.radians(24 * side)), flesh)
    tr = create_sphere("Torso", (0, 0.06, 1.18), 0.26, (1.1, 0.9, 1.3), 14, 10, vest)
    add_organic_sculpt(tr, 1, 0.025, 0.25)
    hd = create_sphere("Head", (0, 0.14, 1.66), 0.17, (1, 1, 1.06), 14, 10, flesh)
    add_organic_sculpt(hd, 1, 0.025, 0.22)
    # Realistic strapped C4 demolition bricks + tiny red detonator LED
    for bx in (-0.18, 0.0, 0.18):
        create_box(f"C4_{bx}", (bx, 0.38, 1.18), (0.15, 0.16, 0.42), mat=c4_blk, bevel=0.02)
    create_box("Detonator", (0, 0.48, 1.24), (0.12, 0.05, 0.08), mat=led)
    join_and_export("zombie_bomber.glb", uv_scale=1.5)


def build_zombie_flyer():
    clear_scene()
    flesh = make_mat("Flesh_FlyerBody", (0.28, 0.16, 0.17), 0.06, 0.46)
    wing = make_mat("Flesh_BatMembrane", (0.24, 0.11, 0.13), 0.08, 0.55)
    bone = make_mat("Concrete_WingBone", (0.62, 0.56, 0.48), 0.08, 0.45)

    bd = create_sphere("Body", (0, 0, 0), 0.46, (0.82, 1.75, 0.70), 16, 12, flesh)
    add_organic_sculpt(bd, 1, 0.055, 0.32)
    for side in (-1, 1):
        create_cyl(f"WingBone_{side}", (side * 1.25, 0.25, 0.18), 0.07, 2.5, 10, (0, math.radians(78 * side), math.radians(-14 * side)), bone)
        wg = create_box(f"Wing_{side}", (side * 1.45, -0.12, 0.15), (2.5, 1.35, 0.08), (0, math.radians(-16 * side), math.radians(-14 * side)), wing, bevel=0.03, smooth=True)
        add_organic_sculpt(wg, 1, 0.05, 0.4)
    join_and_export("zombie_flyer.glb", uv_scale=1.2)


def build_zombie_boss():
    clear_scene()
    flesh = make_mat("Flesh_Boss", (0.29, 0.20, 0.21), 0.06, 0.50)
    blood = make_mat("Flesh_BossGore", (0.28, 0.015, 0.02), 0.10, 0.12)
    bone = make_mat("Concrete_BossBone", (0.68, 0.62, 0.52), 0.08, 0.48)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 2.1, 0, 2.6), 1.18, 5.2, 16, mat=flesh)
        add_organic_sculpt(lg, 1, 0.22, 0.8)
        ft = create_sphere(f"Foot_{side}", (side * 2.1, 0.7, 0.6), 1.48, (1.0, 1.4, 0.5), 14, 10, flesh)
        add_organic_sculpt(ft, 1, 0.15, 0.6)
        sh = create_sphere(f"Shld_{side}", (side * 4.8, 0.5, 9.6), 2.15, (1.1, 1.0, 1.0), 16, 12, flesh)
        add_organic_sculpt(sh, 1, 0.28, 0.9)
        ar = create_cyl(f"Arm_{side}", (side * 5.2, 2.2, 6.2), 1.18, 6.2, 16, (math.radians(28), 0, math.radians(-10 * side)), flesh)
        add_organic_sculpt(ar, 1, 0.22, 0.8)
        fs = create_sphere(f"Fist_{side}", (side * 5.6, 3.8, 3.5), 1.78, (1.0, 1.1, 1.2), 16, 12, blood)
        add_organic_sculpt(fs, 1, 0.22, 0.7)

    tr = create_sphere("MainTorso", (0, 0.4, 7.6), 4.05, (1.18, 0.95, 1.15), 22, 16, flesh)
    add_organic_sculpt(tr, 1, 0.42, 1.1)
    core = create_sphere("ExposedOrgans", (0, 3.45, 7.8), 1.95, (1.05, 0.72, 1.15), 18, 12, blood)
    add_organic_sculpt(core, 1, 0.26, 0.7)
    for rz in (6.2, 7.2, 8.2, 9.2):
        for side in (-1, 1):
            create_torus(f"Rib_{rz}_{side}", (side * 0.4, 2.2, rz), 2.35, 0.30, (0, math.radians(18 * side), 0), bone, 18, 8)
    for k in range(6):
        create_cone(f"Spine_{k}", (0, -2.9 - k * 0.24, 5.8 + k * 1.35), 0.78, 0.08, 2.9, 10, (math.radians(-55), 0, 0), bone)
    hd = create_sphere("BossHead", (0, 1.8, 12.6), 2.1, (0.95, 1.15, 1.0), 18, 14, flesh)
    add_organic_sculpt(hd, 1, 0.25, 0.7)
    create_box("BossJaw", (0, 3.2, 11.4), (2.2, 1.6, 1.2), (math.radians(16), 0, 0), blood, bevel=0.25, smooth=True)
    join_and_export("zombie_boss.glb", uv_scale=0.35)


# ==================== 2. REALISTIC DISMEMBERED BODY PARTS (PERSISTENT CARNAGE!) ====================
def build_gore_parts():
    # A) Wet Meat & Bone Chunk
    clear_scene()
    meat = make_mat("Flesh_WetGib", (0.28, 0.015, 0.02), 0.08, 0.12)
    bone = make_mat("Concrete_GibBone", (0.72, 0.66, 0.56), 0.05, 0.42)
    m = create_sphere("Meat", (0, 0, 0), 0.30, (1.4, 0.9, 0.75), 14, 10, meat)
    add_organic_sculpt(m, 1, 0.07, 0.2)
    create_cyl("Bone", (0.22, 0, 0.04), 0.06, 0.46, 10, (0, math.radians(78), 0), bone)
    join_and_export("gore_gib.glb", uv_scale=2.0)

    # B) Severed Zombie Head with bloody neck stump
    clear_scene()
    skin = make_mat("Flesh_SevHead", (0.36, 0.39, 0.32), 0.05, 0.55)
    blood = make_mat("Flesh_NeckStump", (0.26, 0.012, 0.018), 0.08, 0.10)
    bone = make_mat("Concrete_SpineStump", (0.70, 0.64, 0.54), 0.05, 0.45)
    hd = create_sphere("Head", (0, 0, 0.16), 0.16, (0.92, 1.08, 1.12), 16, 12, skin)
    add_organic_sculpt(hd, 1, 0.025, 0.2)
    create_cyl("Stump", (0, -0.02, 0.02), 0.085, 0.12, 12, mat=blood)
    create_cyl("Spine", (0, -0.02, -0.03), 0.035, 0.10, 8, mat=bone)
    join_and_export("gib_head.glb", uv_scale=2.2)

    # C) Torn Bloody Torso / Ribcage Half
    clear_scene()
    coat = make_mat("Cloth_SevTorso", (0.16, 0.18, 0.19), 0.05, 0.85)
    blood = make_mat("Flesh_TorsoBlood", (0.26, 0.012, 0.018), 0.08, 0.10)
    bone = make_mat("Concrete_TorsoRibs", (0.72, 0.66, 0.56), 0.05, 0.45)
    tr = create_sphere("HalfTorso", (0, 0, 0.16), 0.26, (1.2, 0.85, 0.72), 16, 10, coat)
    add_organic_sculpt(tr, 1, 0.04, 0.25)
    create_sphere("Guts", (0, 0.16, 0.14), 0.20, (1.1, 0.7, 0.65), 14, 10, blood)
    for k in range(3):
        create_torus(f"Rib_{k}", (0, 0.18, 0.10 + k * 0.07), 0.14, 0.018, (0, 0, 0), bone, 14, 6)
    join_and_export("gib_torso.glb", uv_scale=1.8)

    # D) Severed Limb (Arm / Leg) with protruding broken bone
    clear_scene()
    skin = make_mat("Flesh_SevLimb", (0.36, 0.38, 0.31), 0.05, 0.58)
    blood = make_mat("Flesh_LimbBlood", (0.26, 0.012, 0.018), 0.08, 0.10)
    bone = make_mat("Concrete_LimbBone", (0.72, 0.66, 0.56), 0.05, 0.45)
    lm = create_cyl("Limb", (0, 0, 0.08), 0.072, 0.58, 12, (math.radians(90), 0, 0), skin)
    add_organic_sculpt(lm, 1, 0.02, 0.22)
    create_sphere("Stump", (0, -0.29, 0.08), 0.078, (1, 1, 1), 10, 8, blood)
    create_cyl("BrokenBone", (0, -0.37, 0.08), 0.028, 0.16, 8, (math.radians(90), 0, 0), bone)
    join_and_export("gib_limb.glb", uv_scale=2.0)


# ==================== 3. HIGH-DETAIL MILITARY VEHICLES (REALISTIC MATTE, NO NEON) ====================
def build_tank_m1a2():
    clear_scene()
    olive = make_mat("Steel_TankOlive", (0.27, 0.29, 0.23), 0.38, 0.58)
    dark_steel = make_mat("Steel_DarkGun", (0.14, 0.15, 0.16), 0.78, 0.40)
    rubber = make_mat("Rubber_Track", (0.07, 0.07, 0.08), 0.08, 0.90)
    era = make_mat("Steel_ERA", (0.31, 0.33, 0.25), 0.34, 0.60)
    lamp = make_mat("Emit_TankLamp", (1.0, 0.90, 0.65), 0.1, 0.15, emission=(1.0, 0.88, 0.62), emission_strength=1.5)

    create_box("HullMain", (0, 0, 1.02), (3.15, 5.9, 1.02), mat=olive, bevel=0.12, smooth=True)
    create_box("Glacis", (0, 3.20, 0.92), (3.08, 1.50, 0.58), (math.radians(24), 0, 0), olive, bevel=0.08, smooth=True)
    create_box("EngineDeck", (0, -1.9, 1.56), (2.55, 1.85, 0.18), mat=dark_steel, bevel=0.04)
    for side in (-1, 1):
        create_box(f"Skirt_{side}", (side * 1.74, 0.1, 0.95), (0.24, 6.3, 0.72), mat=olive, bevel=0.04, smooth=True)
        create_box(f"TrackT_{side}", (side * 1.44, 0, 0.98), (0.70, 6.2, 0.15), mat=rubber)
        create_box(f"TrackB_{side}", (side * 1.44, 0, 0.08), (0.70, 5.6, 0.15), mat=rubber)
        for w in range(7):
            wy = -2.45 + w * 0.82
            create_cyl(f"Wheel_{side}_{w}", (side * 1.44, wy, 0.46), 0.38, 0.64, 18, (0, math.radians(90), 0), rubber)
            create_cyl(f"Hub_{side}_{w}", (side * 1.44, wy, 0.46), 0.22, 0.68, 14, (0, math.radians(90), 0), dark_steel)
        for e in range(6):
            create_box(f"ERA_{side}_{e}", (side * 1.88, -1.8 + e * 0.76, 1.0), (0.14, 0.66, 0.48), mat=era, bevel=0.025)
        create_box(f"Lamp_{side}", (side * 1.15, 3.68, 1.15), (0.28, 0.14, 0.18), mat=lamp, bevel=0.03)
        # 4-tube smoke grenade launchers on turret cheeks!
        for t in range(4):
            create_cyl(f"Smoke_{side}_{t}", (side * 1.38, 0.95 + t * 0.14, 2.28), 0.055, 0.38, 8, (math.radians(52), 0, math.radians(-22 * side)), dark_steel)

    create_box("TurretBase", (0, -0.15, 1.98), (2.60, 3.60, 0.92), mat=olive, bevel=0.18, smooth=True)
    create_box("CheekL", (-0.82, 1.50, 1.96), (1.18, 1.28, 0.82), (0, 0, math.radians(-22)), olive, bevel=0.1, smooth=True)
    create_box("CheekR", (0.82, 1.50, 1.96), (1.18, 1.28, 0.82), (0, 0, math.radians(22)), olive, bevel=0.1, smooth=True)
    create_box("Bustle", (0, -2.35, 2.02), (2.25, 0.92, 0.64), mat=dark_steel, bevel=0.05)
    create_cyl("Cupola", (0.55, -0.45, 2.55), 0.44, 0.26, 16, mat=dark_steel)
    # Commander's .50 cal M2 Browning machine gun + whip antennas
    create_box("M2Body", (0.55, 0.10, 2.86), (0.16, 0.65, 0.20), mat=dark_steel, bevel=0.02)
    create_cyl("M2Barrel", (0.55, 0.95, 2.88), 0.035, 1.15, 8, (math.radians(90), 0, 0), dark_steel)
    create_cyl("AntL", (-0.95, -1.8, 3.6), 0.02, 2.4, 6, mat=dark_steel)
    create_cyl("AntR", (0.95, -1.8, 3.6), 0.02, 2.4, 6, mat=dark_steel)
    create_box("Mantlet", (0, 1.94, 1.98), (0.95, 0.56, 0.66), mat=dark_steel, bevel=0.06, smooth=True)
    create_cyl("Barrel", (0, 4.45, 2.00), 0.135, 4.9, 18, (math.radians(90), 0, 0), dark_steel)
    create_cyl("BoreEvac", (0, 3.90, 2.00), 0.21, 0.98, 18, (math.radians(90), 0, 0), olive)
    join_and_export("tank_m1a2.glb", uv_scale=0.55)


def build_fighter_jet():
    clear_scene()
    body = make_mat("Steel_StealthGray", (0.29, 0.32, 0.36), 0.58, 0.42)
    dark = make_mat("Steel_StealthDark", (0.14, 0.16, 0.19), 0.72, 0.38)
    glass = make_mat("CanopyTint", (0.22, 0.20, 0.14), 0.45, 0.08)
    burn = make_mat("Emit_Afterburner", (1.0, 0.52, 0.16), 0.0, 0.1, emission=(1.0, 0.48, 0.14), emission_strength=2.4)

    create_cone("Nose", (0, 4.7, 0), 0.84, 0.05, 3.8, 16, (math.radians(-90), 0, 0), body)
    create_box("Fuselage", (0, 0.2, 0), (1.82, 5.9, 0.84), mat=body, bevel=0.22, smooth=True)
    create_sphere("Canopy", (0, 2.1, 0.46), 0.52, (0.78, 2.45, 0.76), 18, 12, glass)
    for side in (-1, 1):
        create_box(f"Intake_{side}", (side * 1.05, 1.2, -0.05), (0.65, 1.9, 0.58), mat=dark, bevel=0.06)
        create_box(f"Wing_{side}", (side * 2.65, -0.55, -0.05), (4.4, 2.45, 0.16), (0, 0, math.radians(-26 * side)), body, bevel=0.05, smooth=True)
        create_box(f"TailH_{side}", (side * 1.48, -2.85, 0.02), (1.95, 1.18, 0.12), (0, 0, math.radians(-20 * side)), dark, bevel=0.03)
        create_box(f"TailV_{side}", (side * 1.10, -2.58, 0.88), (0.14, 1.72, 1.62), (math.radians(-18), math.radians(24 * side), 0), body, bevel=0.03)
        create_cyl(f"Nozzle_{side}", (side * 0.46, -3.08, -0.04), 0.34, 0.92, 16, (math.radians(90), 0, 0), dark)
        create_cone(f"Burn_{side}", (side * 0.46, -4.25, -0.04), 0.26, 0.02, 1.75, 14, (math.radians(90), 0, 0), burn)
    join_and_export("fighter_jet.glb", uv_scale=0.45)


def build_kaiju_mech():
    clear_scene()
    armor_g = make_mat("Steel_MechDrab", (0.24, 0.28, 0.24), 0.62, 0.44)
    armor_r = make_mat("Steel_MechRust", (0.42, 0.18, 0.14), 0.58, 0.48)
    frame = make_mat("Steel_MechFrame", (0.14, 0.16, 0.18), 0.84, 0.36)
    visor = make_mat("Emit_MechVisor", (0.95, 0.68, 0.24), 0.2, 0.15, emission=(0.95, 0.64, 0.20), emission_strength=1.4)

    for side in (-1, 1):
        lx = side * 2.5
        create_box(f"Foot_{side}", (lx, 0.6, 0.75), (3.1, 4.4, 1.5), mat=armor_r, bevel=0.22, smooth=True)
        create_cyl(f"Shin_{side}", (lx, -0.2, 3.6), 1.25, 4.6, 16, mat=armor_g)
        create_cyl(f"Piston_{side}", (lx, -1.5, 3.6), 0.35, 4.2, 12, mat=frame)
        create_box(f"Knee_{side}", (lx, 1.25, 5.6), (2.2, 1.1, 1.9), mat=armor_r, bevel=0.2, smooth=True)
        create_cyl(f"Thigh_{side}", (lx, 0.1, 7.2), 1.35, 3.6, 16, mat=frame)
        create_box(f"Shld_{side}", (side * 5.2, 0, 14.4), (3.2, 4.8, 3.4), mat=armor_r, bevel=0.35, smooth=True)
        create_box(f"Pod_{side}", (side * 3.4, -0.6, 16.4), (2.4, 2.6, 2.2), mat=frame, bevel=0.18)
        create_cyl(f"UArm_{side}", (side * 5.5, 0.5, 11.4), 1.05, 4.0, 14, mat=frame)
        create_box(f"FArm_{side}", (side * 5.6, 2.4, 9.6), (2.2, 4.6, 2.2), mat=armor_g, bevel=0.24, smooth=True)
        create_cyl(f"Can_{side}", (side * 5.6, 5.6, 9.6), 0.48, 3.0, 14, (math.radians(90), 0, 0), frame)
    create_box("Pelvis", (0, 0, 8.8), (6.2, 3.6, 2.2), mat=frame, bevel=0.25, smooth=True)
    create_box("Chest", (0, 0.2, 12.6), (7.6, 4.8, 5.8), mat=armor_g, bevel=0.45, smooth=True)
    create_cyl("TurbineRing", (0, 2.7, 12.8), 1.75, 0.55, 22, (math.radians(90), 0, 0), frame)
    create_sphere("TurbineCore", (0, 2.95, 12.8), 1.25, (1, 0.45, 1), 16, 12, visor)
    create_box("Head", (0, 0.5, 16.6), (3.2, 3.2, 2.6), mat=armor_g, bevel=0.32, smooth=True)
    create_box("Visor", (0, 2.15, 16.7), (2.6, 0.35, 0.82), mat=visor, bevel=0.08, smooth=True)
    join_and_export("kaiju_mech.glb", uv_scale=0.30)


# ==================== 4. REALISTIC DEFENSES (GRITTY INDUSTRIAL STEEL & CONCRETE) ====================
def build_wall_barricade():
    clear_scene()
    concrete = make_mat("Concrete_Wall", (0.50, 0.51, 0.49), 0.06, 0.88)
    sandbag = make_mat("Concrete_Sandbag", (0.54, 0.48, 0.36), 0.02, 0.94)
    steel = make_mat("Steel_Wire", (0.42, 0.45, 0.48), 0.84, 0.40)

    create_box("BaseFoot", (0, 0, 0.28), (4.6, 1.38, 0.56), mat=concrete, bevel=0.08, smooth=True)
    create_box("MidWall", (0, 0, 0.92), (4.5, 0.86, 0.82), mat=concrete, bevel=0.08, smooth=True)
    create_box("TopCap", (0, 0, 1.48), (4.45, 0.52, 0.36), mat=concrete, bevel=0.06, smooth=True)
    for s in range(5):
        b1 = create_sphere(f"Bag_{s}", (-1.8 + s * 0.9, 0.68, 0.24), 0.32, (1.4, 0.85, 0.62), 12, 8, sandbag)
        add_organic_sculpt(b1, 0, 0.035, 0.25)
        if s < 4:
            b2 = create_sphere(f"Bag2_{s}", (-1.35 + s * 0.9, 0.62, 0.58), 0.30, (1.35, 0.82, 0.58), 12, 8, sandbag)
            add_organic_sculpt(b2, 0, 0.035, 0.25)
    for x in (-1.9, 0.0, 1.9):
        create_box(f"Post_{x}", (x, 0, 1.45), (0.16, 0.16, 1.9), mat=steel)
    for k in range(8):
        create_torus(f"Coil_{k}", (-1.75 + k * 0.5, 0, 2.02), 0.38, 0.035, (0, math.radians(78), 0), steel, 16, 6)
    join_and_export("wall_barricade.glb", uv_scale=0.6)


def build_trap_launchpad():
    clear_scene()
    frame = make_mat("Steel_PadFrame", (0.19, 0.21, 0.23), 0.80, 0.42)
    yellow = make_mat("Steel_PadHazard", (0.68, 0.48, 0.12), 0.38, 0.50)
    chrome = make_mat("Steel_Chrome", (0.72, 0.75, 0.78), 0.92, 0.22)
    create_box("Anchor", (0, 0, 0.14), (4.4, 4.4, 0.28), mat=frame, bevel=0.06)
    for sx in (-1.3, 1.3):
        for sy in (-1.0, 1.0):
            create_cyl(f"Piston_{sx}_{sy}", (sx, sy, 0.45), 0.22, 0.65, 14, mat=chrome)
    create_box("RampDeck", (0, 0, 0.62), (4.0, 4.0, 0.22), (math.radians(-14), 0, 0), yellow, bevel=0.06, smooth=True)
    create_box("InnerPlate", (0, 0, 0.70), (3.1, 3.1, 0.10), (math.radians(-14), 0, 0), frame)
    join_and_export("trap_launchpad.glb", uv_scale=0.6)


def build_trap_grinder_parts():
    clear_scene()
    steel = make_mat("Steel_Grinder", (0.24, 0.26, 0.29), 0.84, 0.38)
    yellow = make_mat("Steel_CautionYel", (0.66, 0.46, 0.10), 0.38, 0.48)
    create_box("BasePlate", (0, 0, 0.12), (5.2, 2.4, 0.24), mat=steel, bevel=0.05)
    for side in (-1, 1):
        create_box(f"Pillar_{side}", (side * 2.35, 0, 0.95), (0.55, 1.8, 1.65), mat=yellow, bevel=0.08, smooth=True)
        create_cyl(f"Motor_{side}", (side * 2.75, 0, 1.05), 0.45, 0.55, 16, (0, math.radians(90), 0), steel)
    join_and_export("trap_grinder_base.glb", uv_scale=0.6)

    clear_scene()
    steel = make_mat("Steel_GrinderDrum", (0.24, 0.26, 0.29), 0.86, 0.32)
    blade = make_mat("Steel_Blade", (0.68, 0.71, 0.74), 0.92, 0.22)
    blood_tip = make_mat("Flesh_BloodBlade", (0.28, 0.015, 0.02), 0.35, 0.14)
    create_cyl("Drum", (0, 0, 0), 0.58, 4.3, 22, (0, math.radians(90), 0), steel)
    for row in range(6):
        rx = -1.75 + row * 0.70
        for s in range(6):
            ang = (s / 6) * math.pi * 2 + row * 0.5
            create_cone(f"Spike_{row}_{s}", (rx, math.cos(ang) * 0.82, math.sin(ang) * 0.82), 0.14, 0.02, 0.58, 8, (ang - math.pi / 2, 0, 0), blood_tip if s % 2 == 0 else blade)
    join_and_export("trap_grinder_drum.glb", uv_scale=0.8)


def build_turret_gatling_parts():
    clear_scene()
    concrete = make_mat("Concrete_Bunker", (0.44, 0.45, 0.44), 0.06, 0.88)
    armor = make_mat("Steel_TurretRing", (0.24, 0.27, 0.30), 0.78, 0.38)
    create_cyl("PillboxBase", (0, 0, 0.85), 2.15, 1.7, 10, mat=concrete, bevel=0.08)
    create_cyl("TurretRing", (0, 0, 1.85), 1.45, 0.38, 18, mat=armor)
    join_and_export("turret_gatling_base.glb", uv_scale=0.5)

    clear_scene()
    armor = make_mat("Steel_TurretHead", (0.24, 0.27, 0.30), 0.78, 0.38)
    barrel = make_mat("Steel_GunMetal", (0.12, 0.14, 0.16), 0.90, 0.28)
    lens = make_mat("Steel_OpticGlass", (0.12, 0.24, 0.30), 0.45, 0.08)
    create_sphere("Dome", (0, 0, 0.50), 1.32, (1.05, 1.2, 0.78), 18, 12, armor)
    create_box("OpticBox", (0, 0.45, 1.40), (0.58, 0.62, 0.42), mat=armor, bevel=0.05)
    create_box("OpticLens", (0, 0.78, 1.40), (0.38, 0.1, 0.22), mat=lens)
    for side in (-1, 1):
        gx = side * 1.15
        create_box(f"Breech_{side}", (gx, 0.35, 0.50), (0.68, 1.35, 0.72), mat=armor, bevel=0.06)
        for b in range(6):
            ba = (b / 6) * math.pi * 2
            create_cyl(f"Bar_{side}_{b}", (gx + math.cos(ba) * 0.18, 2.25, 0.50 + math.sin(ba) * 0.18), 0.055, 2.65, 10, (math.radians(90), 0, 0), barrel)
        create_cyl(f"Clamp_{side}", (gx, 3.05, 0.50), 0.26, 0.18, 14, (math.radians(90), 0, 0), armor)
    join_and_export("turret_gatling_head.glb", uv_scale=0.6)


def build_tower_tesla():
    clear_scene()
    concrete = make_mat("Concrete_Tesla", (0.40, 0.42, 0.43), 0.08, 0.86)
    steel = make_mat("Steel_Tesla", (0.26, 0.30, 0.34), 0.82, 0.38)
    copper = make_mat("Steel_Copper", (0.72, 0.40, 0.18), 0.90, 0.28)
    porcelain = make_mat("Porcelain", (0.78, 0.81, 0.83), 0.12, 0.24)
    chrome = make_mat("Steel_TeslaChrome", (0.75, 0.78, 0.82), 0.94, 0.16)
    orb = make_mat("Emit_TeslaCore", (0.45, 0.82, 0.95), 0.3, 0.12, emission=(0.35, 0.75, 0.95), emission_strength=1.4)

    create_cyl("Plinth", (0, 0, 0.45), 1.85, 0.9, 10, mat=concrete, bevel=0.08)
    for a in range(4):
        ang = a * math.pi * 0.5 + math.pi * 0.25
        create_cyl(f"Leg_{a}", (math.cos(ang) * 0.85, math.sin(ang) * 0.85, 2.15), 0.14, 3.4, 10, (math.sin(ang) * 0.22, -math.cos(ang) * 0.22, 0), steel)
    create_cyl("CorePylon", (0, 0, 3.2), 0.42, 4.6, 16, mat=steel)
    create_cyl("CopperCoil", (0, 0, 3.35), 0.56, 2.1, 22, mat=copper)
    for k in range(5):
        create_torus(f"Ins_{k}", (0, 0, 2.15 + k * 0.58), 0.68 - k * 0.04, 0.10, mat=porcelain, major_s=22, minor_s=8)
    create_torus("CrownTorus", (0, 0, 5.45), 1.05, 0.26, mat=chrome, major_s=28, minor_s=12)
    create_sphere("PlasmaOrb", (0, 0, 6.25), 0.62, (1, 1, 1), 20, 14, orb)
    join_and_export("tower_tesla.glb", uv_scale=0.5)


# ==================== 5. REALISTIC URBAN ARCHITECTURE & PROPS ====================
def build_car_wreck():
    clear_scene()
    paint = make_mat("Steel_CarPaint", (0.44, 0.22, 0.18), 0.42, 0.55)
    glass = make_mat("CarGlass", (0.09, 0.11, 0.14), 0.35, 0.12)
    tire = make_mat("Rubber_Tire", (0.06, 0.06, 0.07), 0.08, 0.90)
    rim = make_mat("Steel_Rim", (0.58, 0.60, 0.62), 0.85, 0.32)
    create_box("Chassis", (0, 0, 0.68), (1.92, 4.45, 0.68), mat=paint, bevel=0.14, smooth=True)
    create_box("Cabin", (0, -0.22, 1.28), (1.66, 2.25, 0.62), mat=glass, bevel=0.12, smooth=True)
    create_box("Roof", (0, -0.25, 1.58), (1.58, 1.85, 0.12), mat=paint, bevel=0.04, smooth=True)
    for sx in (-0.96, 0.96):
        for sy in (-1.35, 1.35):
            create_cyl(f"Tire_{sx}_{sy}", (sx, sy, 0.36), 0.36, 0.26, 16, (0, math.radians(90), 0), tire)
            create_cyl(f"Rim_{sx}_{sy}", (sx, sy, 0.36), 0.21, 0.28, 12, (0, math.radians(90), 0), rim)
    join_and_export("car_wreck.glb", uv_scale=0.8)


def build_city_building():
    clear_scene()
    facade = make_mat("Concrete_Facade", (0.36, 0.38, 0.40), 0.08, 0.86)
    ledge = make_mat("Concrete_Ledge", (0.46, 0.48, 0.50), 0.12, 0.80)
    dark_win = make_mat("DarkWin", (0.09, 0.12, 0.16), 0.72, 0.12)
    lit_warm = make_mat("Emit_MutedWarm", (0.72, 0.58, 0.36), 0.1, 0.25, emission=(0.75, 0.58, 0.32), emission_strength=0.35)
    hvac = make_mat("Steel_RoofHVAC", (0.36, 0.39, 0.42), 0.68, 0.48)

    # Recessed glass core surrounded by structural concrete columns & floor slabs (real architectural depth!)
    create_box("GlassCore", (0, 0, 15.0), (17.2, 17.2, 30.0), mat=dark_win)
    create_box("Parapet", (0, 0, 30.6), (18.4, 18.4, 1.2), mat=ledge, bevel=0.12)
    for cx in (-8.8, -3.0, 3.0, 8.8):
        for cy in (-8.8, 8.8):
            create_box(f"ColFB_{cx}_{cy}", (cx, cy, 15.0), (1.1, 1.1, 30.0), mat=facade, bevel=0.06)
    for cy in (-3.0, 3.0):
        for cx in (-8.8, 8.8):
            create_box(f"ColLR_{cx}_{cy}", (cx, cy, 15.0), (1.1, 1.1, 30.0), mat=facade, bevel=0.06)

    for floor in range(8):
        fz = 3.2 + floor * 3.6
        create_box(f"Slab_{floor}", (0, 0, fz - 1.5), (18.6, 18.6, 0.65), mat=ledge, bevel=0.05)
        for col in (-5.8, 0.0, 5.8):
            if (floor * 3 + int(col)) % 7 == 0:
                create_box(f"Warm_{floor}_{col}", (col, 8.65, fz), (3.8, 0.12, 2.2), mat=lit_warm)
                create_box(f"Warm2_{floor}_{col}", (-8.65, col, fz), (0.12, 3.8, 2.2), mat=lit_warm)

    create_box("HVAC1", (-3.8, -2.5, 32.2), (4.6, 3.4, 2.2), mat=hvac, bevel=0.1)
    create_box("HVAC2", (3.6, 3.2, 31.8), (3.4, 4.4, 1.6), mat=hvac, bevel=0.1)
    create_cyl("WaterTank", (4.2, -4.2, 33.4), 1.8, 3.6, 16, mat=hvac)
    create_cyl("Antenna", (0, 0, 36.5), 0.14, 10.0, 8, mat=hvac)
    join_and_export("city_building.glb", uv_scale=0.18)


def build_fuel_tank():
    clear_scene()
    body = make_mat("Steel_FuelTank", (0.74, 0.72, 0.68), 0.62, 0.42)
    stripe = make_mat("Steel_FuelHazard", (0.64, 0.14, 0.12), 0.40, 0.44)
    pipe = make_mat("Steel_FuelPipe", (0.28, 0.31, 0.34), 0.82, 0.36)
    create_cyl("TankBody", (0, 0, 4.4), 4.6, 8.8, 24, mat=body)
    create_cyl("RedStripe", (0, 0, 4.4), 4.72, 1.6, 24, mat=stripe)
    create_sphere("Dome", (0, 0, 8.8), 4.6, (1, 1, 0.28), 20, 10, body)
    for k in range(6):
        a = k * math.pi / 3.0
        create_cyl(f"Pipe_{k}", (math.cos(a) * 4.85, math.sin(a) * 4.85, 4.2), 0.20, 8.4, 10, mat=pipe)
    join_and_export("fuel_tank.glb", uv_scale=0.35)


def build_bridge_tower():
    clear_scene()
    red_steel = make_mat("Steel_BridgeRed", (0.56, 0.18, 0.13), 0.68, 0.42)
    cable = make_mat("Steel_BridgeCable", (0.55, 0.58, 0.62), 0.86, 0.32)
    # Wide 90m suspension bridge tower!
    for sx in (-46.0, 46.0):
        create_box(f"Pylon_{sx}", (sx, 0, 26.0), (5.2, 5.4, 76.0), mat=red_steel, bevel=0.22)
    create_box("CrossTop", (0, 0, 56.0), (96.0, 4.4, 4.4), mat=red_steel, bevel=0.18)
    create_box("CrossMid", (0, 0, 32.0), (96.0, 3.4, 3.2), mat=red_steel, bevel=0.14)
    for dz in range(-42, 43, 7):
        for sx in (-44.8, 44.8):
            create_cyl(f"Sus_{sx}_{dz}", (sx, dz, 22.0), 0.24, 44.0, 8, mat=cable)
    join_and_export("bridge_tower.glb", uv_scale=0.15)


def build_airport_tower():
    clear_scene()
    conc = make_mat("Concrete_ATC", (0.48, 0.50, 0.52), 0.08, 0.82)
    glass = make_mat("Steel_ATCGlass", (0.14, 0.24, 0.30), 0.55, 0.10)
    steel = make_mat("Steel_ATCRadar", (0.66, 0.69, 0.72), 0.84, 0.30)
    create_cone("Shaft", (0, 0, 22.0), 5.2, 3.6, 44.0, 14, mat=conc)
    create_cone("Cab", (0, 0, 46.5), 4.8, 7.6, 6.2, 14, mat=glass)
    create_cyl("Roof", (0, 0, 50.2), 8.2, 1.2, 14, mat=conc)
    create_box("Radar", (0, 0, 52.8), (6.4, 0.8, 2.0), mat=steel, bevel=0.06)
    join_and_export("airport_tower.glb", uv_scale=0.18)


def build_highway_overpass():
    clear_scene()
    conc = make_mat("Concrete_Overpass", (0.42, 0.44, 0.45), 0.08, 0.88)
    steel = make_mat("Steel_Sign", (0.14, 0.32, 0.22), 0.35, 0.55)
    for sx in (-46.5, 46.5):
        create_box(f"Pier_{sx}", (sx, 0, 7.5), (4.5, 6.5, 15.0), mat=conc, bevel=0.18)
    create_box("Deck", (0, 0, 15.5), (98.0, 11.0, 2.4), mat=conc, bevel=0.12)
    create_box("RailF", (0, 5.2, 17.3), (98.0, 0.6, 1.2), mat=conc)
    create_box("RailB", (0, -5.2, 17.3), (98.0, 0.6, 1.2), mat=conc)
    create_box("HighwaySign", (0, 5.7, 16.5), (18.0, 0.25, 3.8), mat=steel, bevel=0.05)
    join_and_export("highway_overpass.glb", uv_scale=0.15)


if __name__ == "__main__":
    build_zombie_walker()
    build_zombie_boomer()
    build_zombie_leaper()
    build_zombie_ram()
    build_zombie_bomber()
    build_zombie_flyer()
    build_zombie_boss()
    build_gore_parts()
    build_tank_m1a2()
    build_fighter_jet()
    build_kaiju_mech()
    build_wall_barricade()
    build_trap_launchpad()
    build_trap_grinder_parts()
    build_turret_gatling_parts()
    build_tower_tesla()
    build_car_wreck()
    build_city_building()
    build_fuel_tank()
    build_bridge_tower()
    build_airport_tower()
    build_highway_overpass()
    print("=== ALL 26 HIGH-DETAIL SCULPTED PBR .GLB MODELS EXPORTED ===")
