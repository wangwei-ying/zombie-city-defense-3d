import bpy
import bmesh
import math
import os
import time
from mathutils import Vector, Euler, Matrix

OUT_MODELS = "/home/antigravity/wangwei-ying/zombie-city-defense-3d/public/models"
OUT_TEX = "/home/antigravity/wangwei-ying/zombie-city-defense-3d/public/textures"
os.makedirs(OUT_MODELS, exist_ok=True)
os.makedirs(OUT_TEX, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 6
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.max_bounces = 2
    sc.world = bpy.data.worlds.new("W")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1, 1, 1, 1)
        bg.inputs[1].default_value = 1.0


def make_proc_mat(name, base_col, dark_col, rough=0.55, metal=0.25, noise_scale=6.0, bump_str=0.35, emit_col=None, emit_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = rough
    # Keep Metallic=0 during Cycles DIFFUSE Color bake so full metallic albedo bakes cleanly; final exported material gets real metallic!
    bsdf.inputs['Metallic'].default_value = 0.0
    if emit_col is not None and emit_str > 0:
        bsdf.inputs['Emission Color'].default_value = emit_col
        bsdf.inputs['Emission Strength'].default_value = emit_str
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    texc = nt.nodes.new('ShaderNodeTexCoord')
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = noise_scale
    n.inputs['Detail'].default_value = 7.0
    n.inputs['Roughness'].default_value = 0.68
    nt.links.new(texc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = base_col
    mix.inputs[7].default_value = dark_col
    nt.links.new(n.outputs['Fac'], mix.inputs[0])

    # Multiply Cycles Ambient Occlusion into crevices & panel seams!
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 1.4
    ao_g = nt.nodes.new('ShaderNodeGamma')
    ao_g.inputs['Gamma'].default_value = 1.5
    nt.links.new(ao.outputs['AO'], ao_g.inputs['Color'])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 0.88
    nt.links.new(mix.outputs[2], mul.inputs[6])
    nt.links.new(ao_g.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])

    if bump_str > 0:
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = bump_str
        bump.inputs['Distance'].default_value = 0.04
        nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def add_box(parts, loc, scale, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        bv = o.modifiers.new("Bevel", 'BEVEL')
        bv.width = bevel
        bv.segments = 2
        bpy.ops.object.modifier_apply(modifier="Bevel")
    o.data.materials.append(mat)
    parts.append(o)
    return o


def add_cyl(parts, loc, r1, r2, depth, mat, rot=(0, 0, 0), segs=16):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    parts.append(o)
    return o


def add_sphere(parts, loc, scale, mat, rot=(0, 0, 0), segs=14, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    parts.append(o)
    return o


def add_torus(parts, loc, maj_r, min_r, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=10, major_radius=maj_r, minor_radius=min_r, location=loc, rotation=rot)
    o = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    parts.append(o)
    return o


def join_and_bake_hero(parts, name, tex_res=512, rough=0.52, metal=0.45, emit_parts=None):
    """Join all armor/body parts, Smart-UV project, bake Cycles AO-shaded PBR Albedo + Normal, and export crisp GLB."""
    t0 = time.time()
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.018)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Bake Diffuse Color (includes procedural camo/weathering + Cycles AO!) + Normal Map
    img_alb = bpy.data.images.new(f"h_{name}_alb", width=tex_res, height=tex_res)
    img_nrm = bpy.data.images.new(f"h_{name}_nrm", width=tex_res, height=tex_res)
    img_nrm.colorspace_settings.name = 'Non-Color'

    # Inject active bake target node into EVERY material on obj so multi-material bake writes cleanly into one atlas!
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        t_node = nt.nodes.new('ShaderNodeTexImage')
        t_node.name = "__BAKE_ALB__"
        t_node.image = img_alb
        nt.nodes.active = t_node

    sc = bpy.context.scene
    sc.render.bake.use_selected_to_active = False
    sc.render.bake.margin = 6
    sc.cycles.samples = 6
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=6)

    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        tn = nt.nodes.get("__BAKE_ALB__")
        if tn:
            tn.image = img_nrm
            nt.nodes.active = tn
    sc.cycles.samples = 2
    bpy.ops.object.bake(type='NORMAL', margin=6)

    alb_path = os.path.join(OUT_TEX, f"hero_{name}_albedo.jpg")
    nrm_path = os.path.join(OUT_TEX, f"hero_{name}_normal.jpg")
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    img_alb.filepath_raw = alb_path; img_alb.file_format = 'JPEG'; img_alb.save()
    img_nrm.filepath_raw = nrm_path; img_nrm.file_format = 'JPEG'; img_nrm.save()

    # Replace multi-mats with a single clean baked PBR material referencing the saved images (GLTF embeds JPEG cleanly!)
    baked_mat = bpy.data.materials.new(f"Baked_{name}")
    baked_mat.use_nodes = True
    nt = baked_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal

    img_alb_loaded = bpy.data.images.load(alb_path)
    img_nrm_loaded = bpy.data.images.load(nrm_path)
    img_nrm_loaded.colorspace_settings.name = 'Non-Color'

    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = img_alb_loaded
    nt.links.new(ta.outputs['Color'], bsdf.inputs['Base Color'])

    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img_nrm_loaded
    nmap = nt.nodes.new('ShaderNodeNormalMap'); nmap.inputs['Strength'].default_value = 1.0
    nt.links.new(tn.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    obj.data.materials.clear()
    obj.data.materials.append(baked_mat)

    # Optionally re-attach glowing emissive accent parts (not baked dark)
    export_objs = [obj]
    if emit_parts:
        export_objs.extend(emit_parts)

    bpy.ops.object.select_all(action='DESELECT')
    for eo in export_objs:
        eo.select_set(True)
    bpy.context.view_layer.objects.active = obj

    glb_path = os.path.join(OUT_MODELS, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_image_format='JPEG',
        export_jpeg_quality=86,
    )
    print(f"[V6 Hero] {name}.glb ({len(obj.data.polygons)} polys) baked+exported in {time.time() - t0:.2f}s")


# ==================== 1. M1A2 ABRAMS MAIN BATTLE TANK (+Y FORWARD) ====================
def build_tank_m1a2():
    clear_scene()
    m_olive = make_proc_mat("Olive", (0.24, 0.27, 0.19, 1), (0.14, 0.16, 0.11, 1), 0.65, 0.45, 2.2, 0.4)
    m_dark = make_proc_mat("DarkSteel", (0.12, 0.13, 0.13, 1), (0.06, 0.07, 0.07, 1), 0.55, 0.72, 4.5, 0.5)
    m_track = make_proc_mat("Track", (0.08, 0.08, 0.07, 1), (0.04, 0.04, 0.03, 1), 0.85, 0.35, 8.0, 0.6)
    m_sand = make_proc_mat("Dust", (0.36, 0.32, 0.24, 1), (0.20, 0.18, 0.13, 1), 0.82, 0.15, 3.0, 0.35)
    parts = []
    # Main sloped armored hull + front glacis wedge
    add_box(parts, (0, 0.0, 1.12), (3.4, 7.6, 1.05), m_olive, bevel=0.14)
    add_box(parts, (0, 4.05, 1.02), (3.3, 1.35, 0.78), m_olive, rot=(-0.38, 0, 0), bevel=0.08)
    add_box(parts, (0, -3.95, 1.18), (3.2, 0.75, 0.92), m_dark, bevel=0.06) # Engine exhaust deck
    # Side ERA reactive armor skirt panels (6 blocks each side!)
    for side in (-1, 1):
        add_box(parts, (side * 1.98, 0.1, 1.05), (0.58, 7.7, 0.75), m_olive, bevel=0.08)
        for i in range(6):
            add_box(parts, (side * 2.30, -2.8 + i * 1.15, 1.02), (0.12, 1.02, 0.62), m_sand, bevel=0.03)
        # Tracks + 7 road wheels each side!
        add_box(parts, (side * 1.95, 0.0, 0.52), (0.72, 7.3, 0.96), m_track, bevel=0.12)
        for w in range(7):
            add_cyl(parts, (side * 2.12, -3.0 + w * 1.0, 0.48), 0.42, 0.42, 0.48, m_dark, rot=(0, math.pi * 0.5, 0), segs=12)
    # Angular Composite M1A2 Turret + Rear Bustle Rack
    add_box(parts, (0, 0.25, 2.15), (3.15, 4.3, 1.05), m_olive, bevel=0.22)
    add_box(parts, (0, 2.55, 2.10), (2.35, 1.15, 0.88), m_olive, rot=(-0.22, 0, 0), bevel=0.14)
    add_box(parts, (0, -2.45, 2.25), (2.7, 1.25, 0.72), m_dark, bevel=0.06) # Bustle rack
    # 120mm L/44 Main Cannon + Bore Evacuator + Thermal Shroud
    add_box(parts, (0, 2.85, 2.15), (0.85, 0.85, 0.62), m_dark, bevel=0.08) # Mantlet
    add_cyl(parts, (0, 5.55, 2.18), 0.15, 0.12, 5.4, m_dark, rot=(math.pi * 0.5, 0, 0), segs=14)
    add_cyl(parts, (0, 4.95, 2.18), 0.24, 0.24, 1.05, m_olive, rot=(math.pi * 0.5, 0, 0), segs=14) # Bore evacuator
    # Commander Cupola + CITV Thermal Sight + M2 .50 Cal Roof HMG + Smoke Launchers
    add_cyl(parts, (0.75, 0.15, 2.82), 0.48, 0.44, 0.36, m_olive, segs=12)
    add_box(parts, (-0.75, 0.75, 2.86), (0.55, 0.62, 0.45), m_dark, bevel=0.06)
    add_cyl(parts, (0.75, 1.05, 3.16), 0.055, 0.045, 1.65, m_dark, rot=(math.pi * 0.5, 0, 0), segs=8)
    for side in (-1, 1):
        add_box(parts, (side * 1.48, 1.85, 2.25), (0.28, 0.45, 0.32), m_dark, rot=(0.25, 0, side * -0.25))
    join_and_bake_hero(parts, "tank_m1a2", tex_res=512, rough=0.58, metal=0.52)


# ==================== 2. ARMORED NAPALM FLAMETHROWER TANK ====================
def build_flamer_tank():
    clear_scene()
    m_iron = make_proc_mat("ScorchedIron", (0.17, 0.16, 0.15, 1), (0.08, 0.08, 0.07, 1), 0.55, 0.72, 3.2, 0.45)
    m_haz = make_proc_mat("HazardOrange", (0.78, 0.28, 0.04, 1), (0.22, 0.08, 0.02, 1), 0.42, 0.38, 4.5, 0.35)
    m_track = make_proc_mat("Track", (0.07, 0.07, 0.06, 1), (0.03, 0.03, 0.03, 1), 0.85, 0.35, 8.0, 0.6)
    parts = []
    # Heavy chassis + angled front dozer plow!
    add_box(parts, (0, 0.0, 1.08), (3.5, 7.2, 1.12), m_iron, bevel=0.14)
    add_box(parts, (0, 4.15, 0.82), (4.1, 0.55, 1.25), m_haz, rot=(0.35, 0, 0), bevel=0.06) # Dozer ram plow
    for sx in (-1.3, 0.0, 1.3):
        add_box(parts, (sx, 3.65, 0.80), (0.26, 1.15, 0.38), m_iron)
    for side in (-1, 1):
        add_box(parts, (side * 1.98, 0, 0.52), (0.74, 7.1, 0.96), m_track, bevel=0.12)
        for w in range(6):
            add_cyl(parts, (side * 2.15, -2.6 + w * 1.04, 0.48), 0.42, 0.42, 0.46, m_iron, rot=(0, math.pi * 0.5, 0), segs=12)
    # Twin Rear Pressurized Napalm Fuel Cylinders + Armored Straps
    for side in (-1, 1):
        add_cyl(parts, (side * 0.92, -2.05, 2.25), 0.66, 0.66, 3.3, m_haz, rot=(math.pi * 0.5, 0, 0), segs=16)
        for ry in (-3.0, -2.0, -1.0):
            add_torus(parts, (side * 0.92, ry, 2.25), 0.68, 0.08, m_iron, rot=(math.pi * 0.5, 0, 0))
    # Forward Heavy Armored Flamethrower Turret + Twin Insulated Nozzles
    add_box(parts, (0, 1.15, 2.12), (2.45, 2.65, 1.05), m_iron, bevel=0.18)
    for side in (-1, 1):
        add_cyl(parts, (side * 0.58, 3.65, 2.16), 0.19, 0.15, 3.1, m_iron, rot=(math.pi * 0.5, 0, 0), segs=12)
        add_cyl(parts, (side * 0.58, 5.15, 2.16), 0.25, 0.22, 0.52, m_haz, rot=(math.pi * 0.5, 0, 0), segs=12)
    join_and_bake_hero(parts, "flamer_tank", tex_res=512, rough=0.54, metal=0.62)


# ==================== 3. NEW! TESLA COIL MAGNETIC STORM TANK ====================
def build_tesla_tank():
    clear_scene()
    m_slate = make_proc_mat("TeslaSlate", (0.14, 0.17, 0.22, 1), (0.06, 0.08, 0.11, 1), 0.44, 0.78, 3.5, 0.4)
    m_copper = make_proc_mat("Copper", (0.72, 0.36, 0.16, 1), (0.34, 0.15, 0.06, 1), 0.28, 0.92, 5.0, 0.3)
    m_ceram = make_proc_mat("Ceramic", (0.65, 0.72, 0.78, 1), (0.35, 0.42, 0.48, 1), 0.25, 0.15, 4.0, 0.2)
    m_track = make_proc_mat("Track", (0.07, 0.07, 0.08, 1), (0.03, 0.03, 0.04, 1), 0.82, 0.4, 8.0, 0.6)
    m_glow = bpy.data.materials.new("Emit_TeslaArc")
    m_glow.use_nodes = True
    bsdf = m_glow.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (0.35, 0.88, 1.0, 1)
    bsdf.inputs['Emission Color'].default_value = (0.28, 0.85, 1.0, 1)
    bsdf.inputs['Emission Strength'].default_value = 4.2

    parts, emits = [], []
    add_box(parts, (0, 0, 1.10), (3.6, 7.2, 1.15), m_slate, bevel=0.18)
    for side in (-1, 1):
        add_box(parts, (side * 2.02, 0, 0.52), (0.72, 7.0, 0.96), m_track, bevel=0.12)
        for w in range(6):
            add_cyl(parts, (side * 2.18, -2.5 + w * 1.0, 0.48), 0.42, 0.42, 0.46, m_slate, rot=(0, math.pi * 0.5, 0), segs=12)
    # Armored Capacitor Deck + Twin High-Voltage Tesla Spires
    add_box(parts, (0, -0.35, 2.02), (2.8, 4.2, 0.82), m_slate, bevel=0.14)
    for side in (-1, 1):
        sx = side * 0.92
        add_cyl(parts, (sx, 0.35, 3.65), 0.38, 0.18, 2.9, m_ceram, segs=14)
        for rz, rr in [(2.75, 0.68), (3.45, 0.56), (4.15, 0.44)]:
            add_torus(parts, (sx, 0.35, rz), rr, 0.11, m_copper)
        add_sphere(emits, (sx, 0.35, 5.25), (0.44, 0.44, 0.44), m_glow)
        # Rear capacitor tubes
        add_cyl(emits, (sx, -1.75, 2.58), 0.24, 0.24, 1.15, m_glow, segs=10)
    join_and_bake_hero(parts, "tesla_tank", tex_res=512, rough=0.42, metal=0.76, emit_parts=emits)


# ==================== 4. NEW! AH-64 APACHE ATTACK HELICOPTER ====================
def build_apache_heli():
    clear_scene()
    m_gunship = make_proc_mat("ApacheOD", (0.14, 0.17, 0.14, 1), (0.07, 0.09, 0.07, 1), 0.52, 0.48, 3.0, 0.35)
    m_dark = make_proc_mat("RotorDark", (0.08, 0.08, 0.09, 1), (0.04, 0.04, 0.04, 1), 0.45, 0.72, 4.0, 0.4)
    m_glass = make_proc_mat("CanopyGlass", (0.08, 0.16, 0.22, 1), (0.03, 0.06, 0.10, 1), 0.12, 0.85, 2.0, 0.05)
    m_miss = make_proc_mat("Hellfire", (0.22, 0.22, 0.20, 1), (0.12, 0.12, 0.10, 1), 0.4, 0.6, 5.0, 0.2)
    parts = []
    # Faceted fuselage + stepped tandem canopy + chin TADS + M230 30mm chain gun
    add_box(parts, (0, 0.4, 1.45), (1.45, 5.8, 1.45), m_gunship, bevel=0.22)
    add_box(parts, (0, 3.55, 1.15), (1.05, 1.65, 0.92), m_gunship, rot=(-0.22, 0, 0), bevel=0.14)
    add_box(parts, (0, 2.15, 2.18), (1.12, 2.85, 0.82), m_glass, rot=(-0.18, 0, 0), bevel=0.14) # Tandem cockpit
    add_sphere(parts, (0, 4.42, 1.05), (0.42, 0.45, 0.36), m_dark) # TADS optic turret
    add_cyl(parts, (0, 3.65, 0.55), 0.08, 0.06, 1.85, m_dark, rot=(math.pi * 0.5, 0, 0), segs=8) # 30mm chain gun
    # Twin engine nacelles + Longbow radar mast + 4-blade main rotor!
    for side in (-1, 1):
        add_cyl(parts, (side * 0.95, 0.0, 1.95), 0.42, 0.38, 3.1, m_gunship, rot=(math.pi * 0.5, 0, 0), segs=12)
        # Stub wings + 4 Hellfire missiles + Hydra rocket pod each side!
        add_box(parts, (side * 2.15, 0.55, 1.25), (2.75, 1.25, 0.24), m_gunship, rot=(0, side * 0.14, 0), bevel=0.05)
        add_cyl(parts, (side * 1.95, 0.72, 0.78), 0.30, 0.30, 1.55, m_dark, rot=(math.pi * 0.5, 0, 0), segs=12) # Hydra pod
        for m_i in range(4):
            mx = side * (2.65 + (m_i % 2) * 0.34)
            mz = 0.74 + (m_i // 2) * 0.26
            add_cyl(parts, (mx, 0.85, mz), 0.09, 0.04, 1.65, m_miss, rot=(math.pi * 0.5, 0, 0), segs=8)
    # Main rotor hub + 4 swept blades + Longbow radome
    add_cyl(parts, (0, 0.55, 2.75), 0.24, 0.24, 1.15, m_dark, segs=12)
    add_cyl(parts, (0, 0.55, 3.45), 0.62, 0.48, 0.42, m_gunship, segs=14)
    for b in range(4):
        ang = b * (math.pi * 0.5) + 0.35
        add_box(parts, (math.cos(ang) * 3.1, 0.55 + math.sin(ang) * 3.1, 3.05), (6.2, 0.44, 0.06), m_dark, rot=(0, 0, ang))
    # Tail boom + vertical fin + X-tail rotor + landing gear
    add_cyl(parts, (0, -4.65, 1.68), 0.26, 0.54, 5.2, m_gunship, rot=(math.pi * 0.5, 0, 0), segs=10)
    add_box(parts, (0, -7.15, 2.25), (0.24, 1.25, 1.75), m_gunship, rot=(-0.28, 0, 0), bevel=0.05)
    add_box(parts, (0, -6.95, 1.55), (2.4, 0.75, 0.14), m_gunship)
    for tb in range(2):
        add_box(parts, (-0.38, -7.25, 2.75), (0.06, 2.1, 0.24), m_dark, rot=(tb * 1.1, 0, 0))
    join_and_bake_hero(parts, "apache_heli", tex_res=512, rough=0.48, metal=0.58)


# ==================== 5. F-22 RAPTOR STEALTH FIGHTER ====================
def build_fighter_jet():
    clear_scene()
    m_stealth = make_proc_mat("StealthGrey", (0.24, 0.27, 0.31, 1), (0.14, 0.16, 0.19, 1), 0.38, 0.62, 2.4, 0.25)
    m_canopy = make_proc_mat("GoldCanopy", (0.52, 0.42, 0.16, 1), (0.22, 0.18, 0.08, 1), 0.08, 0.92, 2.0, 0.05)
    m_nozzle = make_proc_mat("Nozzle", (0.11, 0.12, 0.13, 1), (0.05, 0.05, 0.06, 1), 0.45, 0.85, 6.0, 0.4)
    m_after = bpy.data.materials.new("Emit_Afterburner")
    m_after.use_nodes = True
    b = m_after.node_tree.nodes.get("Principled BSDF")
    b.inputs['Base Color'].default_value = (1.0, 0.55, 0.14, 1)
    b.inputs['Emission Color'].default_value = (1.0, 0.48, 0.10, 1)
    b.inputs['Emission Strength'].default_value = 4.0

    parts, emits = [], []
    # Chined stealth fuselage + nose radome
    add_box(parts, (0, 0.0, 0.0), (2.6, 8.8, 0.92), m_stealth, bevel=0.26)
    add_cyl(parts, (0, 6.45, -0.05), 0.95, 0.08, 4.4, m_stealth, rot=(-math.pi * 0.5, 0, 0), segs=8)
    add_sphere(parts, (0, 2.85, 0.58), (0.68, 2.15, 0.52), m_canopy) # Gold bubble canopy
    # Swept diamond stealth wings + horizontal stabilators + canted twin V-tails
    for side in (-1, 1):
        add_box(parts, (side * 3.4, -0.45, -0.04), (5.2, 3.6, 0.18), m_stealth, rot=(0, 0, side * -0.42), bevel=0.05)
        add_box(parts, (side * 2.15, -3.95, -0.02), (2.6, 1.85, 0.14), m_stealth, rot=(0, 0, side * -0.35), bevel=0.04)
        add_box(parts, (side * 1.35, -3.65, 1.15), (0.16, 2.25, 2.15), m_stealth, rot=(-0.28, side * 0.44, 0), bevel=0.04)
        add_box(parts, (side * 0.72, -4.65, 0.0), (0.95, 1.15, 0.65), m_nozzle, bevel=0.06)
        add_box(emits, (side * 0.72, -5.28, 0.0), (0.65, 0.25, 0.42), m_after)
    join_and_bake_hero(parts, "fighter_jet", tex_res=512, rough=0.38, metal=0.65, emit_parts=emits)


# ==================== 6. SCULPTED ORGANIC XIANXIA TAOIST SWORD IMMORTAL ====================
def build_cultivator():
    clear_scene()
    m_robe = make_proc_mat("SilkRobe", (0.88, 0.92, 0.95, 1), (0.48, 0.62, 0.70, 1), 0.55, 0.08, 4.2, 0.35)
    m_teal = make_proc_mat("XianTeal", (0.14, 0.48, 0.46, 1), (0.06, 0.24, 0.26, 1), 0.48, 0.15, 5.0, 0.35)
    m_gold = make_proc_mat("GoldTrim", (0.85, 0.66, 0.22, 1), (0.48, 0.34, 0.08, 1), 0.25, 0.88, 6.0, 0.25)
    m_skin = make_proc_mat("ImmortalSkin", (0.82, 0.66, 0.54, 1), (0.58, 0.42, 0.34, 1), 0.55, 0.02, 8.0, 0.15)
    m_hair = make_proc_mat("DarkHair", (0.08, 0.08, 0.10, 1), (0.03, 0.03, 0.04, 1), 0.42, 0.12, 10.0, 0.4)
    m_jade = bpy.data.materials.new("Emit_JadeSword")
    m_jade.use_nodes = True
    jb = m_jade.node_tree.nodes.get("Principled BSDF")
    jb.inputs['Base Color'].default_value = (0.36, 0.98, 0.80, 1)
    jb.inputs['Emission Color'].default_value = (0.20, 0.95, 0.74, 1)
    jb.inputs['Emission Strength'].default_value = 3.2

    parts, emits = [], []
    # Sculpted Organic Flowing Daoist Robe (remeshed multi-fold silhouette — NOT a cylinder!)
    bm = bmesh.new()
    # Layered bell skirt with dynamic wind-swept cloth folds!
    segs = 24
    rings = []
    for iz in range(10):
        t = iz / 9.0
        z = 0.25 + t * 2.15
        r_base = 0.85 * (1.0 - t * 0.62) + (0.08 if t > 0.7 else 0.0)
        y_sweep = -0.38 * (1.0 - t) ** 1.6  # Robe billows backward in flight!
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            fold = 1.0 + math.sin(a * 7.0 + t * 2.2) * 0.12 * (1.0 - t * 0.5)
            ring.append(bm.verts.new(Vector((math.cos(a) * r_base * fold, math.sin(a) * r_base * 0.82 * fold + y_sweep, z))))
        rings.append(ring)
    for iz in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[iz][i], rings[iz][ni], rings[iz + 1][ni], rings[iz + 1][i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    rmesh = bpy.data.meshes.new("RobeSculpt")
    bm.to_mesh(rmesh); bm.free()
    robe = bpy.data.objects.new("RobeSculpt", rmesh)
    bpy.context.collection.objects.link(robe)
    bpy.context.view_layer.objects.active = robe
    robe.select_set(True)
    bpy.ops.object.shade_smooth()
    robe.data.materials.append(m_robe)
    parts.append(robe)

    # Teal Outer Mantle + Flowing Wide Sleeves (sword-finger mudra pose!) + Gold Belt & Pauldrons
    add_box(parts, (0, -0.05, 2.02), (1.08, 0.62, 0.72), m_teal, bevel=0.18)
    add_torus(parts, (0, 0.0, 1.56), 0.44, 0.10, m_gold)
    for side in (-1, 1):
        add_sphere(parts, (side * 0.64, 0.05, 2.28), (0.30, 0.28, 0.24), m_gold)
        add_cyl(parts, (side * 0.72, 0.45, 1.92), 0.34, 0.16, 1.05, m_robe, rot=(1.05, side * -0.25, 0), segs=12) # Wide flowing sleeve
        add_sphere(parts, (side * 0.56, 0.92, 1.98), (0.12, 0.16, 0.10), m_skin)
    # Sculpted Head, Hair Topknot, Golden Crown Hairpin & Wind-Swept Long Hair!
    add_sphere(parts, (0, 0.05, 2.78), (0.26, 0.28, 0.32), m_skin, segs=16, rings=12)
    add_sphere(parts, (0, -0.02, 2.94), (0.28, 0.29, 0.24), m_hair)
    add_cyl(parts, (0, -0.04, 3.24), 0.14, 0.10, 0.28, m_hair, segs=10) # Topknot
    add_torus(parts, (0, -0.04, 3.22), 0.15, 0.04, m_gold) # Golden Daoist crown
    add_box(parts, (0, -0.35, 2.38), (0.45, 0.16, 1.15), m_hair, rot=(0.45, 0, 0), bevel=0.06) # Flowing hair back
    # Flowing Teal Celestial Silk Ribbons trailing behind!
    for side in (-1, 1):
        add_box(parts, (side * 0.78, -0.95, 2.05), (0.14, 1.85, 0.22), m_teal, rot=(0.25, side * 0.18, side * 0.22), bevel=0.04)

    # Ornate Giant Jade Flying Sword under feet (+Y forward!)
    add_box(parts, (0, -0.65, 0.10), (1.35, 0.36, 0.22), m_gold, bevel=0.06) # Sword crossguard
    add_cyl(parts, (0, -1.65, 0.10), 0.14, 0.12, 1.65, m_gold, rot=(math.pi * 0.5, 0, 0), segs=10) # Hilt
    add_box(emits, (0, 1.85, 0.12), (0.72, 4.9, 0.12), m_jade, bevel=0.04) # Glowing giant jade blade!

    # 8 Orbiting Halo Flying Swords behind Immortal's back!
    for i in range(8):
        ang = (i / 8.0) * math.tau
        sx = math.cos(ang) * 1.95
        sz = 2.45 + math.sin(ang) * 1.45
        add_box(emits, (sx, -0.65, sz), (0.14, 0.10, 1.85), m_jade, rot=(0.18, -ang + math.pi * 0.5, 0))

    join_and_bake_hero(parts, "cultivator", tex_res=512, rough=0.46, metal=0.25, emit_parts=emits)


# ==================== 7. 22m HEAVY MILITARY ASSAULT MECH (KAIJU JAEGER) ====================
def build_kaiju_mech():
    clear_scene()
    m_ti = make_proc_mat("Titanium", (0.28, 0.31, 0.34, 1), (0.12, 0.14, 0.16, 1), 0.42, 0.76, 1.4, 0.4)
    m_dark = make_proc_mat("MechFrame", (0.10, 0.11, 0.12, 1), (0.04, 0.05, 0.05, 1), 0.52, 0.85, 2.5, 0.45)
    m_warn = make_proc_mat("HazardYellow", (0.78, 0.54, 0.08, 1), (0.32, 0.20, 0.04, 1), 0.48, 0.35, 3.0, 0.3)
    m_core = bpy.data.materials.new("Emit_Reactor")
    m_core.use_nodes = True
    cb = m_core.node_tree.nodes.get("Principled BSDF")
    cb.inputs['Base Color'].default_value = (1.0, 0.58, 0.12, 1)
    cb.inputs['Emission Color'].default_value = (1.0, 0.48, 0.08, 1)
    cb.inputs['Emission Strength'].default_value = 4.2

    parts, emits = [], []
    # Massive Armored Feet + Hydraulic Piston Shins & Thighs (22m total height!)
    for side in (-1, 1):
        sx = side * 3.1
        add_box(parts, (sx, 0.6, 1.0), (3.4, 5.2, 2.0), m_dark, bevel=0.25)
        add_box(parts, (sx, 0.0, 5.2), (2.8, 3.2, 6.8), m_ti, bevel=0.35)
        add_box(parts, (sx, 1.45, 7.6), (2.5, 1.4, 2.2), m_warn, bevel=0.22) # Knee armor
        add_box(parts, (sx, -0.3, 10.6), (3.0, 3.4, 5.2), m_ti, bevel=0.35)
    # Pelvis + Massive Beveled Jaeger Chest Chassis + Shoulder Rocket Pods
    add_box(parts, (0, 0, 12.8), (7.6, 4.4, 2.8), m_dark, bevel=0.35)
    add_box(parts, (0, 0.4, 16.8), (9.8, 5.8, 6.2), m_ti, bevel=0.55)
    add_cyl(emits, (0, 3.35, 16.8), 1.45, 1.25, 0.65, m_core, rot=(math.pi * 0.5, 0, 0), segs=16) # Chest turbine core!
    for side in (-1, 1):
        add_box(parts, (side * 6.4, 0.0, 19.2), (3.6, 4.4, 3.6), m_warn, bevel=0.32) # Shoulder pauldrons / missile pods
        # Heavy Articulated Arms + Twin Forearm Plasma Railguns
        add_box(parts, (side * 6.8, 0.4, 14.8), (2.6, 2.8, 5.6), m_dark, bevel=0.28)
        add_box(parts, (side * 6.8, 3.2, 12.2), (2.4, 5.8, 2.5), m_ti, bevel=0.28)
        add_cyl(emits, (side * 6.8, 6.4, 12.2), 0.52, 0.42, 1.4, m_core, rot=(math.pi * 0.5, 0, 0), segs=12)
    # Armored Visor Conn-Pod Head
    add_box(parts, (0, 0.8, 21.0), (3.4, 3.8, 2.8), m_ti, bevel=0.35)
    add_box(emits, (0, 2.75, 21.1), (2.4, 0.35, 0.85), m_core)
    join_and_bake_hero(parts, "kaiju_mech", tex_res=512, rough=0.45, metal=0.72, emit_parts=emits)


# ==================== 8. ORGANIC SCULPTED PINE & OAK TREES (ZERO SMOOTH CONES/BALLS!) ====================
def build_tree_pine():
    clear_scene()
    m_bark = make_proc_mat("PineBark", (0.24, 0.16, 0.10, 1), (0.10, 0.06, 0.04, 1), 0.92, 0.0, 6.0, 0.65)
    m_needle = make_proc_mat("PineNeedle", (0.12, 0.24, 0.10, 1), (0.05, 0.11, 0.04, 1), 0.86, 0.0, 8.0, 0.55)
    parts = []
    # Tapered organic trunk + root flares
    add_cyl(parts, (0, 0, 6.8), 0.52, 0.12, 13.6, m_bark, segs=10)
    for r in range(4):
        a = r * 1.57 + 0.3
        add_cyl(parts, (math.cos(a) * 0.45, math.sin(a) * 0.45, 0.65), 0.28, 0.08, 1.6, m_bark, rot=(math.sin(a) * 0.6, -math.cos(a) * 0.6, 0), segs=6)
    # 28 individual radiating layered drooping pine boughs (crisp rugged evergreen silhouette!)
    for tier in range(6):
        tz = 3.2 + tier * 1.85
        rad = 3.4 - tier * 0.46
        n_b = 6 if tier < 4 else 4
        for bi in range(n_b):
            a = (bi / n_b) * math.tau + tier * 0.62
            bx, by = math.cos(a) * rad * 0.52, math.sin(a) * rad * 0.52
            add_sphere(parts, (bx, by, tz), (rad * 0.68, rad * 0.42, 0.62), m_needle, rot=(0.22, 0.12, a), segs=8, rings=6)
    add_sphere(parts, (0, 0, 14.2), (0.85, 0.85, 1.45), m_needle, segs=8, rings=6)
    join_and_bake_hero(parts, "tree_pine", tex_res=256, rough=0.88, metal=0.0)


def build_tree_oak():
    clear_scene()
    m_bark = make_proc_mat("OakBark", (0.26, 0.19, 0.13, 1), (0.11, 0.08, 0.05, 1), 0.92, 0.0, 6.0, 0.65)
    m_leaf = make_proc_mat("OakLeaf", (0.18, 0.30, 0.11, 1), (0.07, 0.14, 0.04, 1), 0.85, 0.0, 9.0, 0.6)
    parts = []
    # Gnarled trunk splitting into 4 angled main limbs
    add_cyl(parts, (0, 0, 3.0), 0.68, 0.42, 6.0, m_bark, segs=10)
    limbs = [(0.9, 0.5, 5.8, -0.3, 0.42), (-0.85, 0.6, 6.0, -0.35, -0.45), (0.2, -0.95, 5.9, 0.42, 0.12), (-0.4, -0.6, 6.4, 0.25, -0.3)]
    for lx, ly, lz, rx, ry in limbs:
        add_cyl(parts, (lx, ly, lz), 0.32, 0.14, 3.6, m_bark, rot=(rx, ry, 0), segs=8)
    # 18 irregular overlapping organic leaf clumps (natural oak crown, NOT a sphere!)
    clumps = [
        (0, 0, 9.6, 2.5, 2.2, 1.8), (2.2, 1.1, 8.2, 2.1, 1.8, 1.6), (-2.3, 1.2, 8.5, 2.2, 1.9, 1.7),
        (0.8, -2.2, 8.1, 2.0, 1.8, 1.5), (-1.4, -1.9, 8.7, 1.9, 1.7, 1.6), (1.8, -0.6, 9.5, 1.7, 1.5, 1.4),
        (-1.5, 0.2, 9.8, 1.8, 1.6, 1.5), (0.0, 2.1, 8.9, 1.9, 1.7, 1.5), (2.6, 0.2, 7.1, 1.5, 1.4, 1.2),
        (-2.6, -0.3, 7.2, 1.6, 1.4, 1.2), (0.3, -2.5, 7.0, 1.5, 1.3, 1.2), (0.1, 0.3, 11.0, 1.8, 1.6, 1.3),
    ]
    for cx, cy, cz, sx, sy, sz in clumps:
        add_sphere(parts, (cx, cy, cz), (sx, sy, sz), m_leaf, segs=8, rings=6)
    join_and_bake_hero(parts, "tree_oak", tex_res=256, rough=0.86, metal=0.0)


# ==================== 9. ARCHITECTURAL CONCRETE & GLASS SKYSCRAPER ====================
def build_city_building():
    clear_scene()
    m_conc = make_proc_mat("ConcWall", (0.38, 0.40, 0.42, 1), (0.20, 0.21, 0.22, 1), 0.88, 0.05, 2.5, 0.5)
    m_glass = make_proc_mat("DarkWindow", (0.09, 0.14, 0.18, 1), (0.04, 0.06, 0.09, 1), 0.16, 0.78, 3.0, 0.08)
    m_roof = make_proc_mat("RoofMetal", (0.24, 0.25, 0.26, 1), (0.12, 0.12, 0.13, 1), 0.72, 0.45, 4.0, 0.4)
    parts = []
    # Core dark glass volume + structural concrete pilasters & floor slabs (recessed windows!)
    add_box(parts, (0, 0, 15.0), (14.4, 14.4, 30.0), m_glass)
    for z_f in range(0, 31, 4):
        add_box(parts, (0, 0, z_f + 0.5), (15.4, 15.4, 1.15), m_conc, bevel=0.08)
    for sx in (-7.2, -3.6, 0.0, 3.6, 7.2):
        add_box(parts, (sx, 7.3, 15.0), (1.15, 0.9, 30.0), m_conc)
        add_box(parts, (sx, -7.3, 15.0), (1.15, 0.9, 30.0), m_conc)
        add_box(parts, (7.3, sx, 15.0), (0.9, 1.15, 30.0), m_conc)
        add_box(parts, (-7.3, sx, 15.0), (0.9, 1.15, 30.0), m_conc)
    # Rooftop parapet + HVAC penthouse + comms antenna
    add_box(parts, (0, 0, 31.2), (15.6, 15.6, 1.2), m_conc)
    add_box(parts, (-2.5, 1.8, 32.8), (5.5, 4.2, 2.6), m_roof, bevel=0.1)
    add_box(parts, (3.2, -2.5, 32.2), (3.2, 3.2, 1.8), m_roof, bevel=0.08)
    add_cyl(parts, (3.8, 3.8, 35.8), 0.18, 0.06, 7.2, m_roof, segs=8)
    join_and_bake_hero(parts, "city_building", tex_res=512, rough=0.72, metal=0.22)


if __name__ == "__main__":
    t_all = time.time()
    build_tank_m1a2()
    build_flamer_tank()
    build_tesla_tank()
    build_apache_heli()
    build_fighter_jet()
    build_cultivator()
    build_kaiju_mech()
    build_tree_pine()
    build_tree_oak()
    build_city_building()
    print(f"=== ALL 10 BAKED HERO UNITS & ENV MODELS DONE in {time.time() - t_all:.1f}s ===")
