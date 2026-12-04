import bpy
import bmesh
import math
import os
import time
from mathutils import Vector, Euler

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
    sc.cycles.diffuse_bounces = 1
    sc.world = bpy.data.worlds.new("BakeWorld")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0


def add_capsule(bm, p0, p1, r0, r1, segs=10):
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = dv.length
    if length < 1e-4:
        return
    z_axis = dv.normalized()
    up = Vector((0, 0, 1)) if abs(z_axis.z) < 0.95 else Vector((1, 0, 0))
    x_axis = up.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()

    rings = []
    # 5 longitudinal stations for smooth anatomical taper (hemisphere cap -> mid -> cap)
    stations = [
        (0.0, r0 * 0.35),
        (0.10, r0 * 0.92),
        (0.50, (r0 + r1) * 0.52),
        (0.90, r1 * 0.92),
        (1.0, r1 * 0.35),
    ]
    for t, rad in stations:
        center = v0 + dv * t
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            pt = center + (x_axis * math.cos(a) + y_axis * math.sin(a)) * rad
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    # Cap ends
    c0 = bm.verts.new(v0 - z_axis * (r0 * 0.45))
    c1 = bm.verts.new(v1 + z_axis * (r1 * 0.45))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((c0, rings[0][ni], rings[0][i]))
        bm.faces.new((c1, rings[-1][i], rings[-1][ni]))
    for r_idx in range(len(rings) - 1):
        ra = rings[r_idx]
        rb = rings[r_idx + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))


def add_sculpt_blob(bm, center, scale_xyz, rot_xyz=(0, 0, 0), subdiv=2):
    m = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = m['verts']
    rot = Euler(rot_xyz, 'XYZ').to_matrix()
    c = Vector(center)
    s = Vector(scale_xyz)
    for v in verts:
        p = Vector((v.co.x * s.x, v.co.y * s.y, v.co.z * s.z))
        v.co = c + (rot @ p)


def build_zombie_sculpt(ztype):
    """Build anatomical organic sculpted base mesh (+Y forward, +Z up in Blender -> -Z forward in Three.js)."""
    bm = bmesh.new()

    # Pose & proportion modifiers per zombie archetype
    sc = 1.0
    hunch = 0.14
    bloat = 1.0
    stride = 0.24
    crawler = (ztype == 'crawler')
    if ztype == 'sprinter':
        hunch = 0.28; stride = 0.38; sc = 0.96
    elif ztype == 'boomer':
        bloat = 1.85; hunch = 0.10; sc = 1.15
    elif ztype == 'ram':
        bloat = 1.55; hunch = 0.32; sc = 1.48
    elif ztype == 'leaper':
        hunch = 0.42; stride = 0.34; sc = 0.94
    elif ztype == 'necro':
        hunch = 0.08; sc = 1.18
    elif ztype == 'riot':
        bloat = 1.18; sc = 1.08
    elif ztype == 'hazmat':
        bloat = 1.15; sc = 1.04
    elif ztype == 'flyer':
        hunch = 0.22; sc = 1.02

    z_off = 0.0 if not crawler else -0.78

    # 1. Legs (unless crawler)
    if not crawler:
        # Left leg (forward stride)
        hip_l = (-0.13 * sc, 0.02, 0.88 * sc)
        knee_l = (-0.14 * sc, stride * sc, 0.48 * sc)
        foot_l = (-0.14 * sc, stride * 0.72 * sc, 0.06 * sc)
        add_capsule(bm, hip_l, knee_l, 0.105 * sc * math.sqrt(bloat), 0.075 * sc, 10)
        add_capsule(bm, knee_l, foot_l, 0.072 * sc, 0.052 * sc, 10)
        add_sculpt_blob(bm, (-0.14 * sc, stride * 0.72 * sc + 0.07 * sc, 0.045 * sc), (0.065 * sc, 0.12 * sc, 0.045 * sc))

        # Right leg (back stride)
        hip_r = (0.13 * sc, -0.02, 0.88 * sc)
        knee_r = (0.15 * sc, -stride * 0.75 * sc, 0.46 * sc)
        foot_r = (0.15 * sc, -stride * 1.05 * sc, 0.06 * sc)
        add_capsule(bm, hip_r, knee_r, 0.105 * sc * math.sqrt(bloat), 0.075 * sc, 10)
        add_capsule(bm, knee_r, foot_r, 0.072 * sc, 0.052 * sc, 10)
        add_sculpt_blob(bm, (0.15 * sc, -stride * 1.05 * sc + 0.07 * sc, 0.045 * sc), (0.065 * sc, 0.12 * sc, 0.045 * sc))
    else:
        # Crawler torn waist + trailing gore entrails
        add_sculpt_blob(bm, (0.0, -0.18, 0.16), (0.18, 0.24, 0.12))
        add_capsule(bm, (-0.08, -0.25, 0.12), (-0.12, -0.62, 0.06), 0.06, 0.03)
        add_capsule(bm, (0.07, -0.25, 0.12), (0.14, -0.58, 0.06), 0.055, 0.025)

    # 2. Pelvis, Spine, Ribcage, Pectorals & Belly
    pelvis_z = (0.90 if not crawler else 0.18) * sc
    chest_z = (1.36 if not crawler else 0.34) * sc
    chest_y = (hunch if not crawler else 0.28) * sc

    add_sculpt_blob(bm, (0.0, 0.0, pelvis_z), (0.19 * sc * math.sqrt(bloat), 0.14 * sc * math.sqrt(bloat), 0.14 * sc))
    # Spine + hunched upper back
    add_capsule(bm, (0.0, -0.03 * sc, pelvis_z), (0.0, chest_y - 0.04 * sc, chest_z), 0.13 * sc * bloat * 0.78, 0.18 * sc * math.sqrt(bloat), 12)
    # Sculpted Ribcage / Pecs / Deltoid bridge
    add_sculpt_blob(bm, (0.0, chest_y, chest_z), (0.24 * sc * math.sqrt(bloat), 0.16 * sc * math.sqrt(bloat), 0.19 * sc))
    add_sculpt_blob(bm, (-0.11 * sc, chest_y + 0.08 * sc, chest_z + 0.02 * sc), (0.11 * sc, 0.09 * sc, 0.10 * sc))
    add_sculpt_blob(bm, (0.11 * sc, chest_y + 0.08 * sc, chest_z + 0.02 * sc), (0.11 * sc, 0.09 * sc, 0.10 * sc))
    # Exposed ribs & sunken abdomen or bloated belly
    if ztype == 'boomer':
        add_sculpt_blob(bm, (0.02 * sc, chest_y + 0.16 * sc, (pelvis_z + chest_z) * 0.5), (0.36 * sc, 0.34 * sc, 0.30 * sc))
        # Toxic pustules across belly & shoulders
        for px, py, pz, pr in [(-0.18, 0.38, 1.12, 0.11), (0.20, 0.36, 1.24, 0.13), (0.0, 0.44, 1.02, 0.12), (-0.22, 0.12, 1.48, 0.10)]:
            add_sculpt_blob(bm, (px * sc, py * sc, pz * sc), (pr * sc, pr * sc, pr * sc))
    else:
        # Visible rib ridges along torso
        for r_i in range(3):
            rz = pelvis_z + (chest_z - pelvis_z) * (0.35 + r_i * 0.22)
            add_sculpt_blob(bm, (0.0, chest_y * 0.65 + 0.03 * sc, rz), (0.19 * sc, 0.12 * sc, 0.032 * sc))

    # 3. Neck & Anatomically Sculpted Skull / Screaming Jaw
    neck_top_y = chest_y + (0.10 if ztype != 'spitter' else 0.24) * sc
    neck_top_z = chest_z + (0.22 if ztype != 'spitter' else 0.30) * sc
    add_capsule(bm, (0.0, chest_y - 0.02 * sc, chest_z + 0.10 * sc), (0.0, neck_top_y, neck_top_z), 0.075 * sc, 0.068 * sc, 10)
    if ztype == 'spitter':
        # Swollen glowing toxic acid throat sac
        add_sculpt_blob(bm, (0.0, neck_top_y + 0.07 * sc, neck_top_z - 0.08 * sc), (0.13 * sc, 0.15 * sc, 0.13 * sc))

    head_c = (0.0, neck_top_y + 0.03 * sc, neck_top_z + 0.11 * sc)
    # Cranium + Brow Ridge + Cheekbones + Gaping Screaming Jaw
    add_sculpt_blob(bm, head_c, (0.115 * sc, 0.135 * sc, 0.135 * sc))
    add_sculpt_blob(bm, (head_c[0], head_c[1] + 0.085 * sc, head_c[2] + 0.03 * sc), (0.095 * sc, 0.05 * sc, 0.035 * sc))
    add_sculpt_blob(bm, (head_c[0], head_c[1] + 0.08 * sc, head_c[2] - 0.095 * sc), (0.072 * sc, 0.075 * sc, 0.062 * sc))

    # 4. Articulated Reaching Arms + Clawed Hands
    sh_l = (-0.25 * sc * math.sqrt(bloat), chest_y, chest_z + 0.08 * sc)
    sh_r = (0.25 * sc * math.sqrt(bloat), chest_y, chest_z + 0.08 * sc)
    add_sculpt_blob(bm, sh_l, (0.095 * sc, 0.095 * sc, 0.095 * sc))
    add_sculpt_blob(bm, sh_r, (0.095 * sc, 0.095 * sc, 0.095 * sc))

    if crawler:
        el_l = (-0.30, chest_y + 0.25, 0.24); hn_l = (-0.22, chest_y + 0.56, 0.08)
        el_r = (0.30, chest_y + 0.15, 0.22); hn_r = (0.24, chest_y + 0.44, 0.09)
    else:
        reach = 0.54 if ztype in ('walker', 'sprinter', 'leaper') else 0.42
        el_l = (-0.29 * sc * math.sqrt(bloat), chest_y + reach * 0.55 * sc, chest_z - 0.12 * sc)
        hn_l = (-0.20 * sc, chest_y + reach * 1.15 * sc, chest_z + 0.02 * sc)
        el_r = (0.29 * sc * math.sqrt(bloat), chest_y + reach * 0.48 * sc, chest_z - 0.16 * sc)
        hn_r = (0.19 * sc, chest_y + reach * 1.05 * sc, chest_z - 0.04 * sc)

    arm_r = 0.072 * sc * (1.35 if ztype == 'ram' else 1.0)
    add_capsule(bm, sh_l, el_l, arm_r, arm_r * 0.78, 9)
    add_capsule(bm, el_l, hn_l, arm_r * 0.76, arm_r * 0.58, 9)
    add_capsule(bm, sh_r, el_r, arm_r * (1.35 if ztype == 'ram' else 1.0), arm_r * 0.80, 9)
    add_capsule(bm, el_r, hn_r, arm_r * 0.78, arm_r * 0.60, 9)
    # Clawed hands
    add_sculpt_blob(bm, hn_l, (0.055 * sc, 0.09 * sc, 0.04 * sc))
    add_sculpt_blob(bm, hn_r, (0.055 * sc, 0.09 * sc, 0.04 * sc))

    # 5. Archetype-Specific Sculpted Gear / Mutations
    if ztype == 'riot':
        # Heavy SWAT helmet + Kevlar vest plates + strapped riot shield on left forearm
        add_sculpt_blob(bm, (head_c[0], head_c[1] - 0.01 * sc, head_c[2] + 0.05 * sc), (0.155 * sc, 0.165 * sc, 0.145 * sc))
        add_sculpt_blob(bm, (0.0, chest_y, chest_z), (0.28 * sc, 0.21 * sc, 0.22 * sc))
        add_sculpt_blob(bm, (hn_l[0] - 0.06 * sc, hn_l[1] + 0.06 * sc, hn_l[2] - 0.04 * sc), (0.06 * sc, 0.28 * sc, 0.42 * sc), (0.0, 0.0, 0.35))
    elif ztype == 'hazmat':
        # Bulky respirator hood + dorsal oxygen tanks
        add_sculpt_blob(bm, (head_c[0], head_c[1] + 0.02 * sc, head_c[2] + 0.02 * sc), (0.16 * sc, 0.17 * sc, 0.165 * sc))
        add_capsule(bm, (-0.10 * sc, chest_y - 0.20 * sc, chest_z - 0.15 * sc), (-0.10 * sc, chest_y - 0.20 * sc, chest_z + 0.24 * sc), 0.08 * sc, 0.08 * sc, 10)
        add_capsule(bm, (0.10 * sc, chest_y - 0.20 * sc, chest_z - 0.15 * sc), (0.10 * sc, chest_y - 0.20 * sc, chest_z + 0.24 * sc), 0.08 * sc, 0.08 * sc, 10)
    elif ztype == 'ram':
        # Massive bone-plated battering shoulder & jagged spine spikes
        add_sculpt_blob(bm, (sh_r[0] + 0.12 * sc, sh_r[1] + 0.06 * sc, sh_r[2] + 0.10 * sc), (0.26 * sc, 0.28 * sc, 0.24 * sc))
        for sp_i in range(4):
            add_capsule(bm, (0.0, chest_y - 0.16 * sc, chest_z - 0.18 * sc + sp_i * 0.12 * sc),
                        (0.0, chest_y - 0.34 * sc, chest_z - 0.08 * sc + sp_i * 0.14 * sc), 0.055 * sc, 0.015 * sc, 7)
    elif ztype == 'bomber':
        # Strapped C4 explosive vest & glowing canisters
        for bx in (-0.12, 0.0, 0.12):
            add_sculpt_blob(bm, (bx * sc, chest_y + 0.18 * sc, chest_z - 0.06 * sc), (0.065 * sc, 0.075 * sc, 0.13 * sc))
    elif ztype == 'flyer':
        # Wide leathery torn bat-flesh wings spanning 2.6m!
        for side in (-1, 1):
            w0 = (side * 0.16 * sc, chest_y - 0.10 * sc, chest_z + 0.12 * sc)
            w1 = (side * 0.72 * sc, chest_y - 0.22 * sc, chest_z + 0.42 * sc)
            w2 = (side * 1.32 * sc, chest_y - 0.05 * sc, chest_z + 0.16 * sc)
            add_capsule(bm, w0, w1, 0.055 * sc, 0.042 * sc, 8)
            add_capsule(bm, w1, w2, 0.042 * sc, 0.022 * sc, 8)
            # Wing membrane webs
            add_sculpt_blob(bm, (side * 0.65 * sc, chest_y - 0.14 * sc, chest_z + 0.08 * sc), (0.56 * sc, 0.04 * sc, 0.28 * sc), (0.15, side * -0.25, 0.0))
    elif ztype == 'necro':
        # Tattered cult shroud cloak + horned bone crown
        add_capsule(bm, (0.0, -0.08 * sc, 0.14 * sc), (0.0, chest_y - 0.08 * sc, chest_z + 0.08 * sc), 0.34 * sc, 0.20 * sc, 12)
        for side in (-1, 1):
            add_capsule(bm, (side * 0.09 * sc, head_c[1], head_c[2] + 0.08 * sc),
                        (side * 0.22 * sc, head_c[1] - 0.04 * sc, head_c[2] + 0.32 * sc), 0.04 * sc, 0.012 * sc, 7)

    mesh = bpy.data.meshes.new(f"hi_{ztype}")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(f"hi_{ztype}", mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    # Voxel Remesh fuses ALL parts into ONE seamless sculpted organic mesh (NO cylinder seams!)
    rem = obj.modifiers.new("Remesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = 0.036 * sc
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier="Remesh")

    # Organic sinew / torn-flesh micro-sculpt displacement!
    tex = bpy.data.textures.new(f"disp_{ztype}", type='CLOUDS')
    tex.noise_scale = 0.14
    tex.noise_depth = 3
    disp = obj.modifiers.new("Displace", 'DISPLACE')
    disp.texture = tex
    disp.strength = 0.026 * sc
    bpy.ops.object.modifier_apply(modifier="Displace")

    sm = obj.modifiers.new("Smooth", 'SMOOTH')
    sm.factor = 0.35
    sm.iterations = 2
    bpy.ops.object.modifier_apply(modifier="Smooth")

    return obj


# Rich Cycles procedural PBR shader palette per archetype (Skin + Tattered Clothes + Fresh/Dried Blood + Glow Accents)
PALETTES = {
    'walker':   ((0.26, 0.29, 0.22, 1), (0.14, 0.16, 0.19, 1), (0.38, 0.02, 0.02, 1), None),
    'sprinter': ((0.30, 0.24, 0.20, 1), (0.28, 0.10, 0.09, 1), (0.45, 0.02, 0.03, 1), None),
    'crawler':  ((0.25, 0.23, 0.19, 1), (0.16, 0.14, 0.13, 1), (0.48, 0.02, 0.03, 1), None),
    'hazmat':   ((0.24, 0.28, 0.20, 1), (0.58, 0.44, 0.06, 1), (0.18, 0.42, 0.05, 1), None),
    'riot':     ((0.24, 0.26, 0.22, 1), (0.10, 0.12, 0.15, 1), (0.36, 0.02, 0.03, 1), None),
    'boomer':   ((0.30, 0.34, 0.20, 1), (0.22, 0.28, 0.14, 1), (0.42, 0.56, 0.08, 1), (0.35, 0.65, 0.08, 1)),
    'spitter':  ((0.22, 0.31, 0.20, 1), (0.14, 0.20, 0.14, 1), (0.22, 0.62, 0.10, 1), (0.22, 0.72, 0.12, 1)),
    'leaper':   ((0.28, 0.18, 0.17, 1), (0.18, 0.09, 0.09, 1), (0.48, 0.03, 0.04, 1), None),
    'ram':      ((0.26, 0.22, 0.19, 1), (0.22, 0.18, 0.15, 1), (0.46, 0.03, 0.03, 1), None),
    'bomber':   ((0.22, 0.18, 0.16, 1), (0.16, 0.17, 0.14, 1), (0.68, 0.16, 0.04, 1), (0.85, 0.22, 0.04, 1)),
    'flyer':    ((0.24, 0.20, 0.22, 1), (0.18, 0.11, 0.12, 1), (0.42, 0.03, 0.05, 1), None),
    'necro':    ((0.20, 0.22, 0.26, 1), (0.10, 0.08, 0.14, 1), (0.38, 0.12, 0.55, 1), (0.45, 0.16, 0.72, 1)),
}


def build_hi_procedural_material(ztype):
    skin_c, cloth_c, blood_c, glow_c = PALETTES[ztype]
    mat = bpy.data.materials.new(f"HiMat_{ztype}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    texc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texc.outputs['Object'], sep.inputs['Vector'])

    # 1. Mottled rotting skin noise
    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 9.5
    n1.inputs['Detail'].default_value = 8.0
    n1.inputs['Roughness'].default_value = 0.72
    nt.links.new(texc.outputs['Object'], n1.inputs['Vector'])

    # 2. Blood splatter / gore veins Voronoi + Noise
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 4.2
    n2.inputs['Detail'].default_value = 6.0
    nt.links.new(texc.outputs['Object'], n2.inputs['Vector'])

    # Mix skin dark/light mottling
    mix_skin = nt.nodes.new('ShaderNodeMix')
    mix_skin.data_type = 'RGBA'
    mix_skin.inputs[6].default_value = skin_c
    mix_skin.inputs[7].default_value = (skin_c[0] * 0.42, skin_c[1] * 0.46, skin_c[2] * 0.38, 1.0)
    nt.links.new(n1.outputs['Fac'], mix_skin.inputs[0])

    # Cloth zone (torso/legs Z between 0.25 and 1.38)
    cloth_mask = nt.nodes.new('ShaderNodeValToRGB')
    cloth_mask.color_ramp.elements[0].position = 0.32
    cloth_mask.color_ramp.elements[0].color = (0, 0, 0, 1)
    cloth_mask.color_ramp.elements[1].position = 0.52
    cloth_mask.color_ramp.elements[1].color = (1, 1, 1, 1)
    # Use Z height modulated by noise for ragged torn clothes!
    z_math = nt.nodes.new('ShaderNodeMath')
    z_math.operation = 'SUBTRACT'
    z_math.inputs[0].default_value = 1.48
    nt.links.new(sep.outputs['Z'], z_math.inputs[1])
    z_add = nt.nodes.new('ShaderNodeMath')
    z_add.operation = 'ADD'
    nt.links.new(z_math.outputs[0], z_add.inputs[0])
    nt.links.new(n2.outputs['Fac'], z_add.inputs[1])
    nt.links.new(z_add.outputs[0], cloth_mask.inputs['Fac'])

    mix_cloth = nt.nodes.new('ShaderNodeMix')
    mix_cloth.data_type = 'RGBA'
    nt.links.new(cloth_mask.outputs['Color'], mix_cloth.inputs[0])
    nt.links.new(mix_skin.outputs[2], mix_cloth.inputs[6])
    mix_cloth.inputs[7].default_value = cloth_c

    # Heavy blood / gore / wound splatters
    blood_ramp = nt.nodes.new('ShaderNodeValToRGB')
    blood_ramp.color_ramp.elements[0].position = 0.56
    blood_ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    blood_ramp.color_ramp.elements[1].position = 0.68
    blood_ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(n2.outputs['Fac'], blood_ramp.inputs['Fac'])

    mix_blood = nt.nodes.new('ShaderNodeMix')
    mix_blood.data_type = 'RGBA'
    nt.links.new(blood_ramp.outputs['Color'], mix_blood.inputs[0])
    nt.links.new(mix_cloth.outputs[2], mix_blood.inputs[6])
    mix_blood.inputs[7].default_value = blood_c

    # Multiply Cycles Ambient Occlusion directly into crevices (ribcage, eye sockets, armpits, cloth folds)!
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 0.28
    nt.links.new(mix_blood.outputs[2], ao.inputs['Color'])

    ao_gamma = nt.nodes.new('ShaderNodeGamma')
    ao_gamma.inputs['Gamma'].default_value = 1.45
    nt.links.new(ao.outputs['AO'], ao_gamma.inputs['Color'])

    mul_ao = nt.nodes.new('ShaderNodeMix')
    mul_ao.data_type = 'RGBA'
    mul_ao.blend_type = 'MULTIPLY'
    mul_ao.inputs[0].default_value = 0.88
    nt.links.new(mix_blood.outputs[2], mul_ao.inputs[6])
    nt.links.new(ao_gamma.outputs['Color'], mul_ao.inputs[7])

    nt.links.new(mul_ao.outputs[2], bsdf.inputs['Base Color'])

    # Micro-wrinkle bump for Normal bake
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.65
    bump.inputs['Distance'].default_value = 0.025
    nt.links.new(n1.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def generate_one_zombie(ztype):
    t0 = time.time()
    clear_scene()

    # 1. Build sculpted organic high-poly (~15k-20k tris)
    hi = build_zombie_sculpt(ztype)
    hi_mat = build_hi_procedural_material(ztype)
    hi.data.materials.append(hi_mat)

    # 2. Duplicate -> Decimate to game-ready ~1,100 smooth organic tris -> Smart UV Project!
    lo = hi.copy()
    lo.data = hi.data.copy()
    lo.name = f"z_{ztype}"
    bpy.context.collection.objects.link(lo)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = lo
    lo.select_set(True)

    cur_polys = max(1, len(lo.data.polygons))
    target_ratio = min(0.85, max(0.06, 950.0 / cur_polys))
    dec = lo.modifiers.new("Decimate", 'DECIMATE')
    dec.ratio = target_ratio
    bpy.ops.object.modifier_apply(modifier="Decimate")

    # Smooth shade + Smart UV Project
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.025)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 3. Cycles High-to-Low Bake: Albedo+AO (512x512) + Tangent Normal Map (512x512)!
    RES = 512
    img_alb = bpy.data.images.new(f"zb_{ztype}_alb", width=RES, height=RES)
    img_nrm = bpy.data.images.new(f"zb_{ztype}_nrm", width=RES, height=RES)
    img_nrm.colorspace_settings.name = 'Non-Color'

    lo_mat = bpy.data.materials.new(f"Baked_{ztype}")
    lo_mat.use_nodes = True
    nt = lo_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_alb = nt.nodes.new('ShaderNodeTexImage')
    tex_alb.image = img_alb
    tex_nrm = nt.nodes.new('ShaderNodeTexImage')
    tex_nrm.image = img_nrm
    lo.data.materials.clear()
    lo.data.materials.append(lo_mat)

    sc = bpy.context.scene
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.08
    sc.render.bake.max_ray_distance = 0.25
    sc.render.bake.margin = 6

    # Bake Diffuse Color (includes Cycles AO node!)
    bpy.ops.object.select_all(action='DESELECT')
    hi.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    nt.nodes.active = tex_alb
    sc.cycles.samples = 6
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_selected_to_active=True, cage_extrusion=0.08, max_ray_distance=0.25, margin=6)

    # Bake Tangent Normal Map (captures ribs, eye sockets, wounds, muscles!)
    nt.nodes.active = tex_nrm
    sc.cycles.samples = 2
    bpy.ops.object.bake(type='NORMAL', use_selected_to_active=True, cage_extrusion=0.08, max_ray_distance=0.25, margin=6)

    # Save compact JPEG textures into public/textures/ (tiny ~28KB each, crisp 512x512!)
    alb_path = os.path.join(OUT_TEX, f"zb_{ztype}_albedo.jpg")
    nrm_path = os.path.join(OUT_TEX, f"zb_{ztype}_normal.jpg")
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 85
    img_alb.save_render(alb_path) if False else None
    img_alb.filepath_raw = alb_path
    img_alb.file_format = 'JPEG'
    img_alb.save()
    img_nrm.filepath_raw = nrm_path
    img_nrm.file_format = 'JPEG'
    img_nrm.save()

    # Export clean low-poly UV-mapped mesh to GLB (without bloating GLB with uncompressed PNGs; textures loaded from /textures/)
    bpy.ops.object.select_all(action='DESELECT')
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    lo.data.materials.clear()
    glb_path = os.path.join(OUT_MODELS, f"z_{ztype}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='NONE',
    )
    print(f"[V6 Sculpt+Bake] z_{ztype}.glb ({len(lo.data.polygons)} polys) + 512px Albedo+Normal baked in {time.time() - t0:.2f}s")


ZTYPES = [
    'walker', 'sprinter', 'crawler', 'hazmat', 'riot', 'boomer',
    'spitter', 'leaper', 'ram', 'bomber', 'flyer', 'necro',
]

if __name__ == "__main__":
    t_all = time.time()
    for zt in ZTYPES:
        generate_one_zombie(zt)
    print(f"=== ALL 12 SCULPTED+BAKED ZOMBIES DONE in {time.time() - t_all:.1f}s ===")
