#!/usr/bin/env python3
"""
Blender 4.0+ V3 Massive Horde & Colossal Boss Generator.
- Exports 12 high-detail sculpted zombie archetypes as single-mesh vertex-colored GLBs
  (with world-scale Box UVs so Three.js InstancedMesh can render 2,400+ detailed zombies in 12 draw calls at 60 FPS!).
- Exports 3 Skyscraper-Tall Colossal Titan Bosses (32m Abomination, 38m Bone Behemoth, 44m 4-Armed Flesh Colossus).
- Exports 4 single-mesh vertex-colored dismembered body parts for 600+ instanced persistent carnage piles.
- Exports a crashed jumbo airliner wreck for the 480m Airport map.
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


def add_bevel(obj, width=0.035, segments=2):
    mod = obj.modifiers.new(name="Bevel", type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(32)


def add_sculpt(obj, subsurf=1, disp=0.04, scale=0.30):
    if subsurf > 0:
        sub = obj.modifiers.new(name="Subsurf", type='SUBSURF')
        sub.levels = subsurf
        sub.render_levels = subsurf
    if disp > 0:
        tex = bpy.data.textures.new(name=f"T_{obj.name}", type='CLOUDS')
        tex.noise_scale = scale
        tex.noise_depth = 3
        d = obj.modifiers.new(name="Displace", type='DISPLACE')
        d.texture = tex
        d.strength = disp
        d.mid_level = 0.5
    set_smooth(obj)


def make_mat(name, color, metallic=0.1, roughness=0.65):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def paint_obj_vcol(obj, rgb):
    """Stores target linear RGB in custom property so we bake into unified vertex colors after applying modifiers."""
    obj["vcol_r"] = float(rgb[0])
    obj["vcol_g"] = float(rgb[1])
    obj["vcol_b"] = float(rgb[2])


def create_box(name, loc, scale, rot=(0, 0, 0), col=None, mat=None, bevel=0.0, smooth=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    if smooth:
        set_smooth(obj)
    if col is not None:
        paint_obj_vcol(obj, col)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def create_cyl(name, loc, r, depth, segs=16, rot=(0, 0, 0), col=None, mat=None, smooth=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=r, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if smooth:
        set_smooth(obj)
    if col is not None:
        paint_obj_vcol(obj, col)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def create_cone(name, loc, r1, r2, depth, segs=14, rot=(0, 0, 0), col=None, mat=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if smooth:
        set_smooth(obj)
    if col is not None:
        paint_obj_vcol(obj, col)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def create_sphere(name, loc, r, scale=(1, 1, 1), segs=16, rings=10, col=None, mat=None, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=r, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if smooth:
        set_smooth(obj)
    if col is not None:
        paint_obj_vcol(obj, col)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def create_torus(name, loc, major_r, minor_r, rot=(0, 0, 0), col=None, mat=None, major_s=18, minor_s=8):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r, minor_radius=minor_r,
        major_segments=major_s, minor_segments=minor_s,
        location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    set_smooth(obj)
    if col is not None:
        paint_obj_vcol(obj, col)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def apply_uv_and_vcol(obj, uv_scale=1.2, bake_vcol=True):
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify() if bake_vcol else None
    r = obj.get("vcol_r", 0.5)
    g = obj.get("vcol_g", 0.5)
    b = obj.get("vcol_b", 0.5)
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
            if bake_vcol:
                # Subtle height-based AO darkening near feet + organic variation
                ao = min(1.0, max(0.55, 0.62 + co.z * 0.25))
                loop[col_layer] = (r * ao, g * ao, b * ao, 1.0)
    bm.to_mesh(me)
    bm.free()


def export_instanced_glb(filename, uv_scale=1.4, single_mat_name="Flesh_Instanced"):
    """Merges everything into ONE mesh with baked vertex colors & single PBR material -> 1 draw call for 2,400+ instances!"""
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception:
                pass
        apply_uv_and_vcol(o, uv_scale, bake_vcol=True)
        o.data.materials.clear()

    if len(objs) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    mat = make_mat(single_mat_name, (1.0, 1.0, 1.0), 0.06, 0.56)
    merged.data.materials.append(mat)

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path, export_format='GLB',
        use_selection=False, export_apply=True,
        export_normals=True, export_texcoords=True,
        export_attributes=True, export_materials='EXPORT',
    )
    print(f"[INSTANCED HD] {filename:22s} -> {len(merged.data.vertices):6d} verts")


def export_multi_mat_glb(filename, uv_scale=0.35):
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception:
                pass
        apply_uv_and_vcol(o, uv_scale, bake_vcol=False)
    if len(objs) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path, export_format='GLB',
        use_selection=False, export_apply=True,
        export_normals=True, export_texcoords=True,
        export_materials='EXPORT',
    )
    print(f"[HERO BOSS GLB] {filename:21s} -> {len(merged.data.vertices):6d} verts")


# ==================== HELPER: ARTICULATED SCULPTED HUMANOID BASE ====================
def add_humanoid_body(skin_c, coat_c, pants_c, blood_c, bone_c, lean=0.0, bulk=1.0, with_legs=True, arm_reach=1.0):
    if with_legs:
        for side in (-1, 1):
            x = side * 0.145 * bulk
            th = create_cyl(f"Th_{side}", (x, 0.05 * side, 0.62), 0.095 * bulk, 0.44, 12, (math.radians(15 * side), 0, 0), col=pants_c)
            add_sculpt(th, 1, 0.022, 0.25)
            create_sphere(f"Kn_{side}", (x, 0.07 * side, 0.42), 0.08 * bulk, (1, 1, 1), 10, 6, col=pants_c)
            sh = create_cyl(f"Sh_{side}", (x, -0.02 * side, 0.23), 0.074 * bulk, 0.38, 12, (math.radians(-10 * side), 0, 0), col=pants_c)
            add_sculpt(sh, 1, 0.016, 0.22)
            create_box(f"Bt_{side}", (x, 0.05, 0.06), (0.13 * bulk, 0.26, 0.12), col=(0.08, 0.07, 0.06), bevel=0.025, smooth=True)
        pv = create_sphere("Pelvis", (0, 0, 0.84), 0.19 * bulk, (1.16, 0.84, 0.86), 14, 8, col=pants_c)
        add_sculpt(pv, 1, 0.02, 0.25)

    z_off = 0.0 if with_legs else -0.82
    tr = create_sphere("Torso", (0, 0.06 + lean * 0.2, 1.18 + z_off), 0.25 * bulk, (1.18, 0.86, 1.38), 16, 10, col=coat_c)
    add_sculpt(tr, 1, 0.038 * bulk, 0.26)
    # Torn bloody chest wound + exposed bone ribs
    wd = create_sphere("Wound", (0.03, 0.23 * bulk + lean * 0.2, 1.14 + z_off), 0.15 * bulk, (1.05, 0.38, 1.25), 12, 8, col=blood_c)
    add_sculpt(wd, 1, 0.022, 0.18)
    for k in range(3):
        create_torus(f"Rib_{k}", (0.03, 0.22 * bulk + lean * 0.2, 1.07 + k * 0.075 + z_off), 0.11 * bulk, 0.016, (0, 0, 0), col=bone_c, major_s=12, minor_s=5)

    for side in (-1, 1):
        x = side * 0.31 * bulk
        create_sphere(f"Shld_{side}", (x, 0.08 + lean * 0.25, 1.35 + z_off), 0.105 * bulk, (1, 1, 1), 10, 7, col=coat_c)
        ua = create_cyl(f"UA_{side}", (x, 0.26 * arm_reach + lean * 0.25, 1.28 + z_off), 0.072 * bulk, 0.36, 10, (math.radians(76), 0, math.radians(-8 * side)), col=coat_c)
        add_sculpt(ua, 1, 0.018, 0.22)
        fa = create_cyl(f"FA_{side}", (x * 0.94, 0.54 * arm_reach + lean * 0.25, 1.24 + z_off), 0.058 * bulk, 0.34, 10, (math.radians(88), 0, 0), col=skin_c)
        add_sculpt(fa, 1, 0.016, 0.20)
        create_sphere(f"Hd_{side}", (x * 0.92, 0.72 * arm_reach + lean * 0.25, 1.23 + z_off), 0.062 * bulk, (0.95, 1.35, 0.65), 8, 6, col=blood_c)

    create_cyl("Neck", (0, 0.15 + lean * 0.3, 1.50 + z_off), 0.068 * bulk, 0.18, 10, (math.radians(28 + lean * 15), 0, 0), col=skin_c)
    sk = create_sphere("Skull", (0.015, 0.23 + lean * 0.35, 1.65 + z_off), 0.15 * bulk, (0.90, 1.08, 1.12), 16, 10, col=skin_c)
    add_sculpt(sk, 1, 0.024, 0.22)
    create_box("Jaw", (0.015, 0.29 + lean * 0.35, 1.54 + z_off), (0.125 * bulk, 0.15, 0.115), (math.radians(18), 0, 0), col=blood_c, bevel=0.03, smooth=True)
    create_sphere("EyeL", (-0.044, 0.35 + lean * 0.35, 1.66 + z_off), 0.020, (1, 0.7, 0.7), 6, 4, col=(0.72, 0.74, 0.66))
    create_sphere("EyeR", (0.062, 0.35 + lean * 0.35, 1.65 + z_off), 0.020, (1, 0.7, 0.7), 6, 4, col=(0.72, 0.74, 0.66))


# ==================== 12 DISTINCT INSTANCED ZOMBIE ARCHETYPES ====================
def build_12_zombies():
    blood = (0.34, 0.015, 0.02)
    bone = (0.72, 0.66, 0.56)

    # 1. Walker
    clear_scene()
    add_humanoid_body((0.40, 0.44, 0.35), (0.18, 0.20, 0.22), (0.12, 0.13, 0.15), blood, bone, lean=0.1)
    export_instanced_glb("z_walker.glb")

    # 2. Sprinter (blood-drenched hunched fast runner)
    clear_scene()
    add_humanoid_body((0.42, 0.24, 0.24), (0.28, 0.10, 0.11), (0.14, 0.09, 0.09), blood, bone, lean=0.65, bulk=0.92, arm_reach=1.18)
    export_instanced_glb("z_sprinter.glb")

    # 3. Crawler (legless bloody torso dragging severed spine & intestines!)
    clear_scene()
    add_humanoid_body((0.38, 0.40, 0.33), (0.20, 0.16, 0.16), (0.14, 0.12, 0.12), blood, bone, lean=0.8, bulk=0.95, with_legs=False, arm_reach=1.25)
    for k in range(4):
        g = create_sphere(f"Gut_{k}", ((k - 1.5) * 0.10, -0.35 - k * 0.18, 0.10), 0.08, (1.1, 1.8, 0.6), 10, 6, col=blood)
        add_sculpt(g, 1, 0.02, 0.18)
    export_instanced_glb("z_crawler.glb")

    # 4. Hazmat (torn yellow biohazard suit + gas mask + oxygen tank)
    clear_scene()
    add_humanoid_body((0.40, 0.42, 0.32), (0.74, 0.62, 0.14), (0.64, 0.52, 0.12), blood, bone, lean=0.15, bulk=1.08)
    create_cyl("GasMask", (0.015, 0.42, 1.58), 0.075, 0.16, 10, (math.radians(90), 0, 0), col=(0.14, 0.15, 0.16))
    create_cyl("O2Tank", (0, -0.28, 1.18), 0.14, 0.58, 12, col=(0.24, 0.44, 0.32))
    export_instanced_glb("z_hazmat.glb")

    # 5. Riot Shield SWAT Zombie (heavy ballistic armor + massive steel riot shield!)
    clear_scene()
    add_humanoid_body((0.32, 0.34, 0.30), (0.14, 0.17, 0.21), (0.11, 0.13, 0.16), blood, bone, lean=0.05, bulk=1.18)
    create_sphere("SwatHelmet", (0.015, 0.24, 1.69), 0.19, (1.02, 1.1, 1.0), 14, 8, col=(0.12, 0.14, 0.17))
    create_box("RiotShield", (-0.32, 0.68, 1.05), (0.95, 0.12, 1.48), (0, 0, math.radians(-14)), col=(0.16, 0.19, 0.22), bevel=0.03)
    create_box("ShieldSlit", (-0.32, 0.74, 1.45), (0.58, 0.06, 0.20), (0, 0, math.radians(-14)), col=(0.45, 0.52, 0.56))
    export_instanced_glb("z_riot.glb")

    # 6. Boomer (bloated bile pustule horror + rusted propane tank)
    clear_scene()
    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 0.28, 0, 0.38), 0.17, 0.74, 12, col=(0.22, 0.23, 0.18))
        add_sculpt(lg, 1, 0.03, 0.3)
    bl = create_sphere("Belly", (0, 0.18, 1.12), 0.66, (1.18, 1.22, 1.14), 18, 12, col=(0.44, 0.48, 0.30))
    add_sculpt(bl, 1, 0.08, 0.35)
    for px, py, pz, pr in [(0.26, 0.76, 1.18, 0.20), (-0.28, 0.70, 1.02, 0.17), (0.04, 0.80, 0.90, 0.18)]:
        create_sphere(f"P_{px}", (px, py, pz), pr, (1, 0.65, 1), 10, 8, col=(0.48, 0.62, 0.18))
    create_sphere("Head", (0, 0.24, 1.98), 0.24, (1.05, 1.12, 1.02), 14, 10, col=(0.44, 0.48, 0.30))
    create_cyl("Tank", (0, -0.60, 1.48), 0.36, 1.18, 16, col=(0.56, 0.12, 0.10))
    create_sphere("TankTop", (0, -0.60, 2.06), 0.36, (1, 1, 0.55), 14, 8, col=(0.56, 0.12, 0.10))
    export_instanced_glb("z_boomer.glb", uv_scale=1.1)

    # 7. Spitter (elongated hunched acid-neck horror)
    clear_scene()
    add_humanoid_body((0.36, 0.48, 0.26), (0.18, 0.24, 0.16), (0.14, 0.16, 0.13), (0.42, 0.68, 0.16), bone, lean=0.45, bulk=0.88)
    nk = create_cyl("LongNeck", (0, 0.42, 1.72), 0.085, 0.48, 10, (math.radians(48), 0, 0), col=(0.45, 0.65, 0.20))
    add_sculpt(nk, 1, 0.025, 0.22)
    create_sphere("AcidSac", (0, 0.56, 1.56), 0.18, (1.1, 1.2, 0.9), 12, 8, col=(0.48, 0.78, 0.18))
    export_instanced_glb("z_spitter.glb")

    # 8. Leaper (flayed muscle hunter with giant bone claws)
    clear_scene()
    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 0.16, -0.06, 0.48), 0.076, 0.92, 10, (math.radians(24), 0, 0), col=(0.38, 0.09, 0.11))
        add_sculpt(lg, 1, 0.025, 0.24)
        create_cyl(f"Arm_{side}", (side * 0.32, 0.28, 1.12), 0.06, 0.52, 10, (math.radians(78), 0, math.radians(-12 * side)), col=(0.38, 0.09, 0.11))
        create_cone(f"Claw_{side}", (side * 0.36, 0.68, 1.04), 0.075, 0.012, 0.72, 8, (math.radians(-84), 0, math.radians(-10 * side)), col=bone)
    tr = create_sphere("Torso", (0, 0.14, 1.0), 0.25, (0.98, 0.78, 1.28), 14, 10, col=(0.38, 0.09, 0.11))
    add_sculpt(tr, 1, 0.04, 0.25)
    hd = create_sphere("Head", (0, 0.32, 1.48), 0.18, (0.92, 1.18, 1.0), 12, 8, col=blood)
    add_sculpt(hd, 1, 0.03, 0.2)
    for k in range(5):
        create_cone(f"Sp_{k}", (0, -0.14, 0.85 + k * 0.14), 0.055, 0.01, 0.32, 6, (math.radians(-52), 0, 0), col=bone)
    export_instanced_glb("z_leaper.glb")

    # 9. Siege Ram Juggernaut (4.5m tall heavy armored rammer)
    clear_scene()
    for side in (-1, 1):
        create_cyl(f"Leg_{side}", (side * 0.56, 0, 0.82), 0.34, 1.60, 14, col=(0.18, 0.20, 0.22))
        create_sphere(f"Shld_{side}", (side * 1.32, 0.04, 3.05), 0.64, (1.05, 1.15, 0.92), 14, 10, col=(0.28, 0.30, 0.34))
        ar = create_cyl(f"Arm_{side}", (side * 1.32, 0.56, 2.20), 0.28, 1.55, 12, (math.radians(42), 0, 0), col=(0.36, 0.36, 0.31))
        add_sculpt(ar, 1, 0.05, 0.35)
    create_box("Torso", (0, 0, 2.38), (2.0, 1.28, 1.92), col=(0.18, 0.20, 0.22), bevel=0.14, smooth=True)
    create_cyl("RamBeam", (0, 1.52, 1.78), 0.45, 3.6, 14, (0, math.radians(90), 0), col=(0.34, 0.26, 0.22))
    create_cone("RamL", (-1.88, 1.52, 1.78), 0.45, 0.10, 0.65, 10, (0, math.radians(-90), 0), col=blood)
    create_cone("RamR", (1.88, 1.52, 1.78), 0.45, 0.10, 0.65, 10, (0, math.radians(90), 0), col=blood)
    create_sphere("Helmet", (0, 0.16, 3.68), 0.48, (1.0, 1.08, 0.98), 14, 10, col=(0.18, 0.20, 0.22))
    export_instanced_glb("z_ram.glb", uv_scale=0.8)

    # 10. Suicide Bomber (strapped with C4 bricks)
    clear_scene()
    add_humanoid_body((0.40, 0.28, 0.25), (0.30, 0.26, 0.20), (0.15, 0.14, 0.13), blood, bone, lean=0.35, bulk=1.0)
    for bx in (-0.18, 0.0, 0.18):
        create_box(f"C4_{bx}", (bx, 0.44, 1.18), (0.16, 0.18, 0.46), col=(0.62, 0.18, 0.14), bevel=0.02)
    export_instanced_glb("z_bomber.glb")

    # 11. Sky Flyer (mutated winged bat-horror, 3.6m wingspan)
    clear_scene()
    bd = create_sphere("Body", (0, 0, 0), 0.48, (0.85, 1.85, 0.72), 14, 10, col=(0.30, 0.16, 0.17))
    add_sculpt(bd, 1, 0.055, 0.32)
    for side in (-1, 1):
        create_cyl(f"WB_{side}", (side * 1.40, 0.28, 0.18), 0.075, 2.8, 10, (0, math.radians(78 * side), math.radians(-14 * side)), col=bone)
        wg = create_box(f"W_{side}", (side * 1.65, -0.14, 0.16), (2.8, 1.45, 0.08), (0, math.radians(-16 * side), math.radians(-14 * side)), col=(0.26, 0.10, 0.12), bevel=0.03, smooth=True)
        add_sculpt(wg, 1, 0.055, 0.4)
    export_instanced_glb("z_flyer.glb", uv_scale=1.1)

    # 12. Necromancer Horde-Mother (tall 3.2m skeletal-robed summoner with bone crown)
    clear_scene()
    rb = create_cone("Robe", (0, 0, 1.25), 0.65, 0.26, 2.5, 14, col=(0.14, 0.12, 0.16))
    add_sculpt(rb, 1, 0.06, 0.4)
    add_humanoid_body((0.46, 0.42, 0.48), (0.16, 0.12, 0.18), (0.14, 0.11, 0.15), blood, bone, lean=0.0, bulk=1.15, with_legs=False)
    for obj in bpy.context.scene.objects:
        if obj.name != "Robe":
            obj.location.z += 1.45
    for k in range(6):
        a = k * math.pi / 3.0
        create_cone(f"Crown_{k}", (math.cos(a) * 0.22, 0.22 + math.sin(a) * 0.22, 2.58), 0.04, 0.008, 0.45, 6, col=bone)
    create_cyl("Staff", (0.52, 0.42, 1.6), 0.045, 3.1, 8, col=bone)
    create_sphere("StaffSkull", (0.52, 0.42, 3.22), 0.18, (1, 1.1, 1.1), 10, 8, col=blood)
    export_instanced_glb("z_necro.glb", uv_scale=1.0)


# ==================== 3 COLOSSAL SKYSCRAPER-SIZED TITAN BOSSES (32m / 38m / 44m!!) ====================
def build_boss_butcher():
    """Boss 1: 32m Multi-Armed Stitched Flesh Abomination wielding a giant 22m rusted steel cleaver!"""
    clear_scene()
    flesh = make_mat("Flesh_BossButcher", (0.31, 0.21, 0.21), 0.06, 0.48)
    blood = make_mat("Flesh_BossGore", (0.28, 0.012, 0.018), 0.10, 0.10)
    bone = make_mat("Concrete_BossBone", (0.70, 0.64, 0.54), 0.08, 0.48)
    steel = make_mat("Steel_Cleaver", (0.26, 0.24, 0.23), 0.82, 0.46)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 4.2, 0, 5.2), 2.3, 10.4, 18, mat=flesh)
        add_sculpt(lg, 1, 0.48, 1.4)
        ft = create_sphere(f"Foot_{side}", (side * 4.2, 1.6, 1.2), 3.0, (1.0, 1.45, 0.48), 14, 10, mat=flesh)
        add_sculpt(ft, 1, 0.28, 1.0)
        # Upper pair of massive arms
        sh = create_sphere(f"Shld_{side}", (side * 9.5, 1.0, 19.5), 4.2, (1.1, 1.0, 1.0), 16, 12, mat=flesh)
        add_sculpt(sh, 1, 0.52, 1.5)
        ar = create_cyl(f"Arm_{side}", (side * 10.4, 4.5, 12.6), 2.3, 12.4, 16, (math.radians(32), 0, math.radians(-10 * side)), mat=flesh)
        add_sculpt(ar, 1, 0.45, 1.4)
        fs = create_sphere(f"Fist_{side}", (side * 11.2, 7.6, 7.0), 3.2, (1, 1.1, 1.2), 14, 10, mat=blood)
        add_sculpt(fs, 1, 0.38, 1.1)
        # Lower stitched secondary arms reaching out from belly!
        la = create_cyl(f"LowArm_{side}", (side * 7.4, 5.2, 11.5), 1.35, 8.2, 12, (math.radians(64), 0, math.radians(-18 * side)), mat=blood)
        add_sculpt(la, 1, 0.26, 1.0)

    tr = create_sphere("MainTorso", (0, 0.8, 15.5), 8.2, (1.18, 0.96, 1.16), 22, 16, mat=flesh)
    add_sculpt(tr, 1, 0.85, 2.0)
    gut = create_sphere("OpenGuts", (0, 7.2, 14.5), 4.4, (1.15, 0.65, 1.2), 18, 12, mat=blood)
    add_sculpt(gut, 1, 0.55, 1.4)
    # 12 fused human skulls embedded across chest & shoulders!
    for k in range(12):
        ang = (k / 12.0) * math.pi - math.pi * 0.5
        create_sphere(f"FusedSkull_{k}", (math.sin(ang) * 7.6, 5.2 + math.cos(ang) * 2.5, 17.5 + (k % 3) * 2.4), 1.15, (0.9, 1.0, 1.1), 10, 8, mat=bone)
    for rz in (12.0, 14.5, 17.0, 19.5):
        for side in (-1, 1):
            create_torus(f"Rib_{rz}_{side}", (side * 0.8, 4.6, rz), 4.8, 0.58, (0, math.radians(18 * side), 0), mat=bone, major_s=18, minor_s=8)

    # Colossal 22-meter rusted slaughter cleaver in right hand!
    create_box("CleaverHandle", (11.2, 10.5, 8.0), (1.1, 8.0, 1.1), (math.radians(12), 0, 0), mat=steel)
    create_box("CleaverBlade", (11.2, 19.5, 7.0), (0.65, 16.0, 5.4), (math.radians(8), 0, 0), mat=steel, bevel=0.14)
    create_box("CleaverEdge", (11.2, 19.8, 4.2), (0.42, 16.2, 1.4), (math.radians(8), 0, 0), mat=blood)

    hd = create_sphere("Head", (0, 3.6, 26.2), 4.2, (0.95, 1.16, 1.02), 18, 14, mat=flesh)
    add_sculpt(hd, 1, 0.52, 1.3)
    create_box("Jaw", (0, 6.6, 23.8), (4.4, 3.2, 2.2), (math.radians(18), 0, 0), mat=blood, bevel=0.4, smooth=True)
    export_multi_mat_glb("boss_butcher.glb", uv_scale=0.18)


def build_boss_behemoth():
    """Boss 2: 38m Bone-Armored Kaiju Behemoth with 7m dorsal bone spikes & gaping toothed maw!"""
    clear_scene()
    flesh = make_mat("Flesh_Behemoth", (0.24, 0.17, 0.18), 0.06, 0.45)
    blood = make_mat("Flesh_BehBlood", (0.28, 0.012, 0.018), 0.10, 0.10)
    bone = make_mat("Concrete_BehBone", (0.74, 0.68, 0.56), 0.10, 0.44)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 5.6, -2.0, 6.5), 2.8, 13.0, 18, (math.radians(-14), 0, 0), mat=flesh)
        add_sculpt(lg, 1, 0.55, 1.6)
        create_cone(f"LegSp_{side}", (side * 7.8, -1.5, 9.5), 1.4, 0.15, 5.5, 10, (0, math.radians(65 * side), 0), mat=bone)
        ar = create_cyl(f"Arm_{side}", (side * 11.5, 6.2, 15.5), 2.6, 16.5, 16, (math.radians(42), 0, math.radians(-12 * side)), mat=flesh)
        add_sculpt(ar, 1, 0.52, 1.5)
        for cl in range(3):
            create_cone(f"Claw_{side}_{cl}", (side * (11.2 + cl * 1.1), 13.0, 7.2), 0.9, 0.08, 4.8, 8, (math.radians(145), 0, 0), mat=bone)

    tr = create_sphere("Torso", (0, 2.0, 19.5), 10.2, (1.15, 1.25, 1.08), 22, 16, mat=flesh)
    add_sculpt(tr, 1, 1.1, 2.4)
    # 10 colossal 8m dorsal bone spires erupting down its hunched spine!
    for k in range(10):
        create_cone(f"Dorsal_{k}", (0, -7.5 + k * 1.4, 15.0 + k * 2.2), 1.85 - k * 0.06, 0.12, 8.5, 10, (math.radians(-42 + k * 4), 0, 0), mat=bone)
    # Giant gaping toothy maw head at 32m-38m height!
    hd = create_sphere("Head", (0, 9.5, 31.0), 5.4, (1.05, 1.35, 0.95), 18, 14, mat=flesh)
    add_sculpt(hd, 1, 0.65, 1.5)
    create_sphere("MawInside", (0, 14.2, 29.5), 3.6, (1.0, 0.7, 0.85), 14, 10, mat=blood)
    for t in range(8):
        a = (t / 7.0) * math.pi - math.pi * 0.5
        create_cone(f"ToothU_{t}", (math.sin(a) * 3.0, 15.8 + math.cos(a) * 1.2, 31.2), 0.42, 0.04, 1.8, 6, (math.radians(180), 0, 0), mat=bone)
        create_cone(f"ToothL_{t}", (math.sin(a) * 2.8, 15.6 + math.cos(a) * 1.1, 27.6), 0.42, 0.04, 1.8, 6, (0, 0, 0), mat=bone)
    export_multi_mat_glb("boss_behemoth.glb", uv_scale=0.14)


def build_boss_colossus():
    """Boss 3: 44m 4-Armed Apocalyptic Flesh Colossus (TALLER THAN 12-STORY SKYSCRAPERS!) with concrete rubble & rebar embedded in shoulders!"""
    clear_scene()
    flesh = make_mat("Flesh_Colossus", (0.28, 0.18, 0.19), 0.06, 0.46)
    blood = make_mat("Flesh_ColBlood", (0.28, 0.012, 0.018), 0.10, 0.10)
    bone = make_mat("Concrete_ColBone", (0.72, 0.66, 0.55), 0.08, 0.45)
    conc = make_mat("Concrete_Embedded", (0.44, 0.46, 0.48), 0.08, 0.86)
    rebar = make_mat("Steel_Rebar", (0.36, 0.22, 0.16), 0.82, 0.45)

    for side in (-1, 1):
        lg = create_cyl(f"Leg_{side}", (side * 6.0, 0, 7.8), 3.2, 15.6, 18, mat=flesh)
        add_sculpt(lg, 1, 0.68, 2.0)
        create_sphere(f"Foot_{side}", (side * 6.0, 2.2, 1.8), 4.2, (1.0, 1.5, 0.48), 14, 10, mat=flesh)
        # 4 COLOSSAL ARMS (upper crushing pair + lower grasping pair!)
        sh = create_sphere(f"Shld_{side}", (side * 12.8, 1.0, 29.0), 5.4, (1.1, 1.0, 1.0), 16, 12, mat=flesh)
        add_sculpt(sh, 1, 0.68, 1.8)
        ua = create_cyl(f"UArm_{side}", (side * 14.5, 5.8, 20.0), 3.0, 17.5, 16, (math.radians(32), 0, math.radians(-12 * side)), mat=flesh)
        add_sculpt(ua, 1, 0.62, 1.8)
        create_sphere(f"Fist_{side}", (side * 15.8, 10.4, 11.5), 4.4, (1, 1.1, 1.2), 14, 10, mat=blood)
        la = create_cyl(f"LArm_{side}", (side * 11.2, 7.2, 18.0), 2.0, 13.0, 14, (math.radians(56), 0, math.radians(-18 * side)), mat=blood)
        add_sculpt(la, 1, 0.42, 1.4)
        # Shattered concrete highway slabs & rebar impaled in its shoulders!
        create_box(f"Slab_{side}", (side * 11.8, -1.5, 34.5), (5.5, 2.2, 7.5), (math.radians(-18), math.radians(24 * side), 0), mat=conc, bevel=0.25)
        for rb in range(4):
            create_cyl(f"Reb_{side}_{rb}", (side * (10.5 + rb * 1.1), -2.2, 39.2), 0.20, 7.5, 8, (math.radians(-18), math.radians(24 * side), 0), mat=rebar)

    tr = create_sphere("ColTorso", (0, 1.2, 23.0), 11.5, (1.18, 0.96, 1.22), 24, 16, mat=flesh)
    add_sculpt(tr, 1, 1.25, 2.6)
    core = create_sphere("CathedralGuts", (0, 10.2, 23.0), 5.6, (1.1, 0.65, 1.25), 18, 12, mat=blood)
    add_sculpt(core, 1, 0.72, 1.6)
    for rz in (17.5, 20.5, 23.5, 26.5, 29.5):
        for side in (-1, 1):
            create_torus(f"CRib_{rz}_{side}", (side * 1.0, 6.2, rz), 6.8, 0.78, (0, math.radians(18 * side), 0), mat=bone, major_s=18, minor_s=8)

    hd = create_sphere("ColHead", (0, 4.8, 38.5), 5.6, (0.95, 1.15, 1.10), 18, 14, mat=flesh)
    add_sculpt(hd, 1, 0.68, 1.6)
    create_box("ColJaw", (0, 8.8, 35.5), (5.8, 4.2, 2.8), (math.radians(20), 0, 0), mat=blood, bevel=0.45, smooth=True)
    # Bone crown reaching 44m+!
    for k in range(7):
        a = (k / 6.0) * math.pi - math.pi * 0.5
        create_cone(f"Horn_{k}", (math.sin(a) * 4.6, 3.8 + math.cos(a) * 2.2, 43.2), 0.95, 0.12, 4.8, 8, (math.radians(-12), math.radians(22 * math.sin(a)), 0), mat=bone)
    export_multi_mat_glb("boss_colossus.glb", uv_scale=0.12)


# ==================== 4 INSTANCED DISMEMBERED GORE PARTS + JUMBO JET WRECK ====================
def build_instanced_gore():
    blood = (0.30, 0.012, 0.018)
    bone = (0.72, 0.66, 0.56)
    skin = (0.38, 0.41, 0.34)
    coat = (0.17, 0.19, 0.20)

    clear_scene()
    m = create_sphere("M", (0, 0, 0), 0.30, (1.4, 0.9, 0.75), 12, 8, col=blood)
    add_sculpt(m, 1, 0.07, 0.2)
    create_cyl("B", (0.22, 0, 0.04), 0.06, 0.46, 8, (0, math.radians(78), 0), col=bone)
    export_instanced_glb("gore_gib.glb", uv_scale=2.0)

    clear_scene()
    hd = create_sphere("H", (0, 0, 0.16), 0.16, (0.92, 1.08, 1.12), 14, 10, col=skin)
    add_sculpt(hd, 1, 0.025, 0.2)
    create_cyl("S", (0, -0.02, 0.02), 0.085, 0.12, 10, col=blood)
    create_cyl("Sp", (0, -0.02, -0.03), 0.035, 0.10, 8, col=bone)
    export_instanced_glb("gib_head.glb", uv_scale=2.2)

    clear_scene()
    tr = create_sphere("T", (0, 0, 0.16), 0.26, (1.2, 0.85, 0.72), 14, 10, col=coat)
    add_sculpt(tr, 1, 0.04, 0.25)
    create_sphere("G", (0, 0.16, 0.14), 0.20, (1.1, 0.7, 0.65), 12, 8, col=blood)
    for k in range(3):
        create_torus(f"R_{k}", (0, 0.18, 0.10 + k * 0.07), 0.14, 0.018, (0, 0, 0), col=bone, major_s=12, minor_s=5)
    export_instanced_glb("gib_torso.glb", uv_scale=1.8)

    clear_scene()
    lm = create_cyl("L", (0, 0, 0.08), 0.072, 0.58, 10, (math.radians(90), 0, 0), col=skin)
    add_sculpt(lm, 1, 0.02, 0.22)
    create_sphere("St", (0, -0.29, 0.08), 0.078, (1, 1, 1), 8, 6, col=blood)
    create_cyl("Bn", (0, -0.37, 0.08), 0.028, 0.16, 8, (math.radians(90), 0, 0), col=bone)
    export_instanced_glb("gib_limb.glb", uv_scale=2.0)


def build_jumbo_wreck():
    clear_scene()
    body = make_mat("Steel_Airliner", (0.72, 0.74, 0.76), 0.55, 0.42)
    stripe = make_mat("Steel_AirlineStripe", (0.16, 0.28, 0.44), 0.45, 0.44)
    scorch = make_mat("Steel_AirScorch", (0.14, 0.14, 0.15), 0.65, 0.75)
    create_cyl("Fuselage", (0, 0, 3.8), 3.4, 46.0, 20, (math.radians(90), 0, 0), mat=body)
    create_sphere("Nose", (0, 23.0, 3.8), 3.4, (1, 2.1, 1), 18, 10, mat=body)
    create_box("WingL", (-14.5, 2.0, 3.2), (26.0, 8.5, 0.75), (0, math.radians(-8), math.radians(-22)), mat=body, bevel=0.1)
    create_box("WingR", (13.0, 2.0, 3.2), (22.0, 8.5, 0.75), (0, math.radians(6), math.radians(22)), mat=scorch, bevel=0.1)
    create_box("TailV", (0, -21.0, 10.5), (0.65, 8.5, 11.5), (math.radians(-24), 0, 0), mat=stripe, bevel=0.08)
    for sx in (-10.0, 10.0):
        create_cyl(f"Eng_{sx}", (sx, 5.5, 2.0), 1.45, 4.6, 14, (math.radians(90), 0, 0), mat=scorch)
    export_multi_mat_glb("jumbo_wreck.glb", uv_scale=0.18)


if __name__ == "__main__":
    build_12_zombies()
    build_boss_butcher()
    build_boss_behemoth()
    build_boss_colossus()
    build_instanced_gore()
    build_jumbo_wreck()
    print("=== V3 HORDE (12 INSTANCED ZOMBIES + 3 COLOSSAL 32-44m BOSSES + 4 GIBS + JUMBO) EXPORTED ===")
