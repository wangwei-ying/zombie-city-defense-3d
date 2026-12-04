import bpy
import bmesh
import math
import os
import time
import numpy as np
from mathutils import Vector, Euler

OUT_MODELS = "/home/antigravity/wangwei-ying/zombie-city-defense-3d/public/models"
OUT_TEX = "/home/antigravity/wangwei-ying/zombie-city-defense-3d/public/textures"
os.makedirs(OUT_MODELS, exist_ok=True)
os.makedirs(OUT_TEX, exist_ok=True)


def save_rgba_png(arr_rgba, path):
    """Save HxWx4 float32 [0..1] numpy array as PNG via Blender's native image writer."""
    h, w, _ = arr_rgba.shape
    img = bpy.data.images.new("tmp_out", width=w, height=h, alpha=True)
    # Blender pixels are bottom-to-top flat RGBA
    flat = np.clip(arr_rgba[::-1, :, :], 0.0, 1.0).astype(np.float32).ravel()
    img.pixels.foreach_set(flat)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def save_rgb_jpg(arr_rgb, path, quality=88):
    h, w, _ = arr_rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(arr_rgb, 0.0, 1.0)
    img = bpy.data.images.new("tmp_jpg", width=w, height=h, alpha=False)
    img.pixels.foreach_set(rgba[::-1, :, :].ravel())
    bpy.context.scene.render.image_settings.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = quality
    img.filepath_raw = path
    img.file_format = 'JPEG'
    img.save()
    bpy.data.images.remove(img)


def value_noise_2d(h, w, freq_x, freq_y, seed=0):
    rng = np.random.default_rng(seed)
    grid = rng.random((freq_y + 1, freq_x + 1), dtype=np.float32)
    grid[-1, :] = grid[0, :]
    grid[:, -1] = grid[:, 0]
    ys = np.linspace(0, freq_y, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, freq_x, w, endpoint=False, dtype=np.float32)
    yi = np.floor(ys).astype(np.int32)
    xi = np.floor(xs).astype(np.int32)
    yf = ys - yi; xf = xs - xi
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)
    v00 = grid[yi[:, None], xi[None, :]]
    v10 = grid[yi[:, None], xi[None, :] + 1]
    v01 = grid[yi[:, None] + 1, xi[None, :]]
    v11 = grid[yi[:, None] + 1, xi[None, :] + 1]
    return (v00 * (1 - xf[None, :]) + v10 * xf[None, :]) * (1 - yf[:, None]) + \
           (v01 * (1 - xf[None, :]) + v11 * xf[None, :]) * yf[:, None]


def fbm_2d(h, w, base_fx, base_fy, octaves=5, seed=0):
    out = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        out += amp * value_noise_2d(h, w, base_fx * (2 ** o), base_fy * (2 ** o), seed + o * 31)
        norm += amp
        amp *= 0.5
    return out / norm


def height_to_normal(height, strength=3.0):
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    nrm = np.stack((-gx * inv * 0.5 + 0.5, -gy * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5), axis=-1)
    return nrm


# ==================== 1. HIGH-RES VOLUMETRIC FLAME SHEET (fx_flame_sheet.png) ====================
def gen_flame_sheet():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S
    v = 1.0 - (yy / S)  # v=0 bottom, v=1 top

    # Multi-tongue turbulent flame silhouette
    n1 = fbm_2d(S, S, 5, 4, 5, seed=101)
    n2 = fbm_2d(S, S, 11, 8, 4, seed=202)
    warp_x = (u - 0.5) + (n1 - 0.5) * (0.28 + v * 0.34) + (n2 - 0.5) * 0.12
    # Three rising flame tongues (center tall, two side licks)
    t_center = np.exp(-((warp_x) / (0.22 * (1.08 - v * 0.72))) ** 2) * np.clip(1.0 - v * 0.96, 0, 1)
    t_left = np.exp(-((warp_x + 0.16) / (0.14 * (1.0 - v * 0.65))) ** 2) * np.clip(1.0 - v * 1.18, 0, 1) * 0.85
    t_right = np.exp(-((warp_x - 0.17) / (0.15 * (1.0 - v * 0.68))) ** 2) * np.clip(1.0 - v * 1.12, 0, 1) * 0.85
    shape = np.maximum.reduce([t_center, t_left, t_right])
    # Soft bottom fade & turbulent breakup at tips
    bot = np.clip(v / 0.08, 0.0, 1.0)
    heat = np.clip((shape * (0.65 + n2 * 0.75) - 0.16) * 2.1, 0.0, 1.0) * bot

    # Physically plausible blackbody fire ramp: dark smoke tips -> deep red -> roaring orange -> yellow -> white core
    r = np.clip(heat * 2.6, 0, 1)
    g = np.clip((heat - 0.20) * 1.9, 0, 1) ** 1.25
    b = np.clip((heat - 0.62) * 2.8, 0, 1) ** 1.4
    # Add floating hot sparks / embers around flame tips
    rng = np.random.default_rng(77)
    sparks = np.zeros((S, S), dtype=np.float32)
    for _ in range(42):
        sx = rng.uniform(0.18, 0.82) * S
        sy = rng.uniform(0.12, 0.78) * S
        sr = rng.uniform(1.8, 4.2)
        d2 = (xx - sx) ** 2 + (yy - sy) ** 2
        sparks = np.maximum(sparks, np.exp(-d2 / (sr * sr)))
    r = np.clip(r + sparks * 1.0, 0, 1)
    g = np.clip(g + sparks * 0.65, 0, 1)
    b = np.clip(b + sparks * 0.20, 0, 1)
    alpha = np.clip(heat * 1.35 + sparks * 0.9, 0, 1)
    rgba = np.stack([r, g, b, alpha], axis=-1)
    save_rgba_png(rgba, os.path.join(OUT_TEX, "fx_flame_sheet.png"))
    print("[V7 Tex] fx_flame_sheet.png generated")


# ==================== 2. REALISTIC ARTERIAL BLOOD SPLASHES, STREAKS & STAMPS ====================
def gen_blood_textures():
    # A. Directional flying blood splash/clot streak (fx_blood_splash.png) — replaces red marble spheres!
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (xx / S) * 2 - 1
    v = (yy / S) * 2 - 1
    n = fbm_2d(S, S, 6, 6, 4, seed=303)
    # Teardrop elongated arterial splash with trailing satellite droplets
    rad = np.sqrt((u * 1.9) ** 2 + ((v - 0.15) * 0.95) ** 2) + (n - 0.5) * 0.45
    main = np.clip((0.72 - rad) * 4.5, 0, 1)
    rng = np.random.default_rng(304)
    for _ in range(22):
        dx = rng.uniform(-0.55, 0.55)
        dy = rng.uniform(-0.85, 0.75)
        rx = rng.uniform(0.03, 0.10)
        ry = rx * rng.uniform(1.3, 2.8)
        d = np.sqrt(((u - dx) / rx) ** 2 + ((v - dy) / ry) ** 2)
        main = np.maximum(main, np.clip((1.0 - d) * 3.0, 0, 1))
    # Wet arterial crimson color: dark clotted core + bright wet specular edge
    core = np.clip(main * (0.6 + n * 0.6), 0, 1)
    r = 0.22 + core * 0.42
    g = 0.01 + core * 0.025
    b = 0.015 + core * 0.03
    save_rgba_png(np.stack([r, g, b, main], axis=-1), os.path.join(OUT_TEX, "fx_blood_splash.png"))

    # B. Explosive visceral arterial blood burst (fx_blood_burst.png) — replaces red balloons!
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx / S) * 2 - 1
    dy = (yy / S) * 2 - 1
    dist = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)
    n1 = fbm_2d(S, S, 8, 8, 5, seed=401)
    # High-velocity radial arterial spray spikes + fine mist
    rays = (np.sin(ang * 11 + n1 * 4.5) * 0.5 + 0.5) * (np.cos(ang * 19 - n1 * 3.0) * 0.5 + 0.5)
    mask = np.clip((0.88 - dist + rays * 0.34 - (1 - n1) * 0.28) * 3.2, 0, 1) * np.clip((0.96 - dist) * 6.0, 0, 1)
    mist = np.exp(-(dist * dist) / 0.22) * n1 * 0.75
    alpha = np.clip(np.maximum(mask, mist), 0, 1)
    r = 0.18 + (1 - dist * 0.45) * 0.48 * (0.65 + n1 * 0.5)
    g = 0.008 + mask * 0.02
    b = 0.012 + mask * 0.025
    save_rgba_png(np.stack([r, g, b, alpha], axis=-1), os.path.join(OUT_TEX, "fx_blood_burst.png"))

    # C. Two gritty irregular organic arterial blood stamps for the 2048px terrain Sea of Blood!
    for idx in (1, 2):
        S = 256
        yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
        dx = (xx / S) * 2 - 1
        dy = (yy / S) * 2 - 1
        dist = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        n = fbm_2d(S, S, 7, 7, 5, seed=500 + idx * 17)
        sp = np.sin(ang * (7 + idx * 3) + n * 5.0) * 0.22 + np.cos(ang * (13 + idx * 2) - n * 4.0) * 0.14
        pool = np.clip((0.68 + sp - dist + (n - 0.5) * 0.28) * 5.0, 0, 1)
        rng = np.random.default_rng(600 + idx * 23)
        for _ in range(36):
            a = rng.uniform(0, math.tau)
            rr = rng.uniform(0.45, 0.92)
            px, py = math.cos(a) * rr, math.sin(a) * rr
            sz = rng.uniform(0.025, 0.085)
            # Elongated outward splatter droplet!
            ux = (dx - px) * math.cos(a) + (dy - py) * math.sin(a)
            uy = -(dx - px) * math.sin(a) + (dy - py) * math.cos(a)
            d = np.sqrt((ux / (sz * 2.1)) ** 2 + (uy / sz) ** 2)
            pool = np.maximum(pool, np.clip((1.0 - d) * 4.5, 0, 1))
        # Dark coagulated center + vivid wet arterial crimson outer pooling
        inner = np.clip(1.0 - dist * 1.15, 0, 1)
        r = 0.44 - inner * 0.24 + (n - 0.5) * 0.08
        g = 0.015 - inner * 0.008
        b = 0.020 - inner * 0.010
        save_rgba_png(np.stack([r, g, b, pool * 0.92], axis=-1), os.path.join(OUT_TEX, f"fx_blood_splat_{idx}.png"))
    print("[V7 Tex] Blood splash, burst & organic terrain stamps generated")


# ==================== 3. HIGH-DETAIL ALPHA-CUTOUT PINE NEEDLES, OAK LEAVES, BARK & TERRAIN MICRO-NORMAL ====================
def gen_nature_textures():
    # A. Pine Needle Bough Cluster (512x512 RGBA cutout — real feathery individual pine needles!)
    S = 512
    col = np.zeros((S, S, 3), dtype=np.float32)
    alpha = np.zeros((S, S), dtype=np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S; v = 1.0 - yy / S  # v=0 base of branch, v=1 tip

    # Central woody twig + 5 sub-twigs
    def draw_seg(x0, y0, x1, y1, w0, w1, rgb):
        vx, vy = x1 - x0, y1 - y0
        l2 = max(1e-6, vx * vx + vy * vy)
        t = np.clip(((u - x0) * vx + (v - y0) * vy) / l2, 0.0, 1.0)
        px, py = x0 + t * vx, y0 + t * vy
        d = np.sqrt((u - px) ** 2 + (v - py) ** 2)
        rad = w0 + (w1 - w0) * t
        m = np.clip((rad - d) * S * 0.7, 0.0, 1.0)
        for c in range(3):
            col[:, :, c] = col[:, :, c] * (1 - m) + rgb[c] * m
        nonlocal alpha
        alpha = np.maximum(alpha, m)

    draw_seg(0.50, 0.04, 0.50, 0.92, 0.018, 0.005, (0.24, 0.16, 0.09))
    rng = np.random.default_rng(701)
    branches = [
        (0.50, 0.18, 0.16, 0.42), (0.50, 0.18, 0.84, 0.42),
        (0.50, 0.38, 0.12, 0.66), (0.50, 0.38, 0.88, 0.66),
        (0.50, 0.58, 0.22, 0.84), (0.50, 0.58, 0.78, 0.84),
        (0.50, 0.76, 0.34, 0.94), (0.50, 0.76, 0.66, 0.94),
        (0.50, 0.08, 0.50, 0.94),
    ]
    for bx0, by0, bx1, by1 in branches:
        draw_seg(bx0, by0, bx1, by1, 0.010, 0.004, (0.20, 0.14, 0.08))
        # Draw dense lush pine needles fanning outward along each branch!
        for k in range(64):
            t = rng.uniform(0.05, 0.99)
            ox = bx0 + (bx1 - bx0) * t
            oy = by0 + (by1 - by0) * t
            base_ang = math.atan2(by1 - by0, bx1 - bx0)
            side = -1 if (k % 2 == 0) else 1
            ang = base_ang + side * rng.uniform(0.28, 1.22)
            nl = rng.uniform(0.10, 0.19)
            shade = rng.uniform(0.55, 1.25) * (0.72 + oy * 0.35)
            rgb = (0.075 * shade, 0.21 * shade, 0.068 * shade)
            draw_seg(ox, oy, ox + math.cos(ang) * nl, oy + math.sin(ang) * nl, 0.011, 0.0032, rgb)
    save_rgba_png(np.concatenate([col, alpha[:, :, None]], axis=-1), os.path.join(OUT_TEX, "tex_pine_bough.png"))

    # B. Oak Leaf Cluster (512x512 RGBA cutout — 85 realistic overlapping oak leaves with sunlit variation!)
    col = np.zeros((S, S, 3), dtype=np.float32)
    alpha = np.zeros((S, S), dtype=np.float32)
    rng = np.random.default_rng(802)
    n_leaf = fbm_2d(S, S, 10, 10, 4, seed=803)
    # Dark interior twig network
    for a in np.linspace(0.3, math.tau - 0.3, 7):
        draw_seg(0.5, 0.5, 0.5 + math.cos(a) * 0.34, 0.5 + math.sin(a) * 0.34, 0.012, 0.004, (0.18, 0.13, 0.08))
    for i in range(92):
        # Arrange leaves organically in a dense irregular cluster (leaves outside center fade softly)
        rr = (rng.random() ** 0.6) * 0.38
        ta = rng.uniform(0, math.tau)
        cx, cy = 0.5 + math.cos(ta) * rr, 0.5 + math.sin(ta) * rr
        la = ta + rng.uniform(-0.8, 0.8)
        lx = rng.uniform(0.065, 0.115)
        ly = lx * rng.uniform(0.48, 0.68)
        ca, sa = math.cos(la), math.sin(la)
        du = (u - cx) * ca + (v - cy) * sa
        dv = -(u - cx) * sa + (v - cy) * ca
        # Lobed oak-leaf silhouette!
        lobe = 1.0 + 0.18 * np.sin((du / max(1e-4, lx)) * 9.0)
        d = np.sqrt((du / lx) ** 2 + (dv / (ly * lobe)) ** 2)
        m = np.clip((1.0 - d) * 14.0, 0.0, 1.0)
        # Depth shading: back leaves darker, front/top leaves olive-sunlit with leaf vein modulation
        layer_sh = 0.55 + (i / 92.0) * 0.62
        vein = 0.88 + 0.22 * np.exp(-((dv / ly) * 8.0) ** 2)
        r_c = (0.12 + rng.uniform(0, 0.07)) * layer_sh * vein
        g_c = (0.24 + rng.uniform(0, 0.11)) * layer_sh * vein
        b_c = (0.06 + rng.uniform(0, 0.04)) * layer_sh
        for c, val in enumerate((r_c, g_c, b_c)):
            col[:, :, c] = col[:, :, c] * (1 - m) + val * (0.85 + n_leaf * 0.3) * m
        alpha = np.maximum(alpha, m)
    save_rgba_png(np.concatenate([col, alpha[:, :, None]], axis=-1), os.path.join(OUT_TEX, "tex_oak_foliage.png"))

    # C. Deep Furrowed Organic Tree Bark Albedo + Normal (512x512)
    h_bark = fbm_2d(S, S, 18, 4, 5, seed=901) * 0.72 + fbm_2d(S, S, 36, 12, 3, seed=902) * 0.28
    bark_r = 0.12 + h_bark * 0.22
    bark_g = 0.08 + h_bark * 0.15
    bark_b = 0.05 + h_bark * 0.09
    save_rgb_jpg(np.stack([bark_r, bark_g, bark_b], axis=-1), os.path.join(OUT_TEX, "tex_bark_albedo.jpg"))
    save_rgb_jpg(height_to_normal(h_bark, 5.5), os.path.join(OUT_TEX, "tex_bark_normal.jpg"))

    # D. Crisp 512x512 Tileable Terrain Micro-Normal (Soil, Grass Blades & Gravel Detail for close-up ground!)
    h_terr = fbm_2d(S, S, 16, 16, 5, seed=950) * 0.6 + fbm_2d(S, S, 48, 48, 3, seed=951) * 0.4
    save_rgb_jpg(height_to_normal(h_terr, 4.2), os.path.join(OUT_TEX, "tex_terrain_detail_normal.jpg"))
    print("[V7 Tex] Pine needles, oak foliage, furrowed bark & terrain micro-normal generated")


# ==================== 4. BUILD AAA ALPHA-CUTOUT ORGANIC PINE & OAK TREES ====================
def add_branch_tube(bm, uv_layer, pts, radii, segs=8):
    rings = []
    for idx, (pt, rad) in enumerate(zip(pts, radii)):
        p = Vector(pt)
        if idx < len(pts) - 1:
            tng = (Vector(pts[idx + 1]) - p).normalized()
        else:
            tng = (p - Vector(pts[idx - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tng.z) < 0.92 else Vector((1, 0, 0))
        xa = up.cross(tng).normalized()
        ya = tng.cross(xa).normalized()
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new(p + (xa * math.cos(a) + ya * math.sin(a)) * rad))
        rings.append(ring)
    for r_i in range(len(rings) - 1):
        ra, rb = rings[r_i], rings[r_i + 1]
        v0, v1 = r_i * 0.6, (r_i + 1) * 0.6
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((ra[s], ra[ns], rb[ns], rb[s]))
            f.smooth = True
            u0, u1 = s / segs, (s + 1) / segs
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)


def add_curved_leaf_card(bm, uv_layer, base_pt, dir_vec, width, length, droop=0.35, roll=0.0):
    """Add a gently arched 2x2 curved foliage bough card with clean 0..1 UVs (NO flat stiff billboards!)."""
    fwd = Vector(dir_vec).normalized()
    up = Vector((0, 0, 1)) if abs(fwd.z) < 0.95 else Vector((1, 0, 0))
    right = fwd.cross(up).normalized()
    real_up = right.cross(fwd).normalized()
    # Apply slight roll around fwd axis
    cr, sr = math.cos(roll), math.sin(roll)
    r_rot = right * cr + real_up * sr
    u_rot = real_up * cr - right * sr

    # 3x3 grid of vertices for natural drooping arch!
    grid = []
    for iv, tv in enumerate((0.0, 0.5, 1.0)):
        row = []
        for iu, tu in enumerate((-0.5, 0.0, 0.5)):
            arch_z = -droop * (tv * tv) * length + (1.0 - abs(tu) * 2.0) * 0.14 * width
            pos = Vector(base_pt) + fwd * (tv * length) + r_rot * (tu * width) + u_rot * arch_z
            row.append(bm.verts.new(pos))
        grid.append(row)
    uvs_u = (0.0, 0.5, 1.0)
    uvs_v = (0.0, 0.5, 1.0)
    for iv in range(2):
        for iu in range(2):
            f = bm.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))
            f.smooth = True
            f.loops[0][uv_layer].uv = (uvs_u[iu], uvs_v[iv])
            f.loops[1][uv_layer].uv = (uvs_u[iu + 1], uvs_v[iv])
            f.loops[2][uv_layer].uv = (uvs_u[iu + 1], uvs_v[iv + 1])
            f.loops[3][uv_layer].uv = (uvs_u[iu], uvs_v[iv + 1])


def export_bmesh_glb(bm, name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_MODELS, f"{name}.glb"),
        export_format='GLB', use_selection=True,
        export_texcoords=True, export_normals=True, export_materials='NONE'
    )
    print(f"[V7 Tree] {name}.glb ({len(mesh.polygons)} polys)")


def build_realistic_trees():
    # --- 1. PINE TREE (Trunk + 44 Layered Drooping Alpha-Cutout Needle Boughs!) ---
    bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_branch_tube(bm_t, uv_t, [(0, 0, 0), (0.08, -0.05, 4.5), (-0.06, 0.08, 9.5), (0.03, 0.0, 14.5)], [0.58, 0.38, 0.22, 0.06], segs=9)
    # Exposed roots
    for r in range(4):
        a = r * 1.57 + 0.4
        add_branch_tube(bm_t, uv_t, [(0, 0, 1.0), (math.cos(a) * 0.9, math.sin(a) * 0.9, -0.15)], [0.24, 0.08], segs=6)
    export_bmesh_glb(bm_t, "tree_pine_trunk")

    bm_l = bmesh.new(); uv_l = bm_l.loops.layers.uv.new("UVMap")
    rng = np.random.default_rng(911)
    for tier in range(8):
        tz = 2.6 + tier * 1.52
        rad = 4.2 - tier * 0.44
        n_b = 7 if tier < 5 else 5
        for bi in range(n_b):
            a = (bi / n_b) * math.tau + tier * 0.58 + rng.uniform(-0.18, 0.18)
            dx, dy = math.cos(a), math.sin(a)
            dz = -0.18 + tier * 0.055
            add_curved_leaf_card(bm_l, uv_l, (dx * 0.18, dy * 0.18, tz), (dx, dy, dz), rad * 0.95, rad * 1.15, droop=0.28, roll=rng.uniform(-0.35, 0.35))
            # Add vertical crossed card for 3D volume from overhead 2.5D view!
            if bi % 2 == 0:
                add_curved_leaf_card(bm_l, uv_l, (dx * 0.15, dy * 0.15, tz + 0.35), (dx, dy, dz + 0.25), rad * 0.78, rad * 0.95, droop=0.18, roll=1.15)
    # Crown spire cards
    for c in range(3):
        a = c * (math.tau / 3.0)
        add_curved_leaf_card(bm_l, uv_l, (0, 0, 13.4), (math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0), 1.6, 2.5, droop=0.1, roll=a)
    export_bmesh_glb(bm_l, "tree_pine_leaves")

    # --- 2. OAK TREE (Gnarled Branching Trunk + 52 Multi-Angle Alpha-Cutout Leaf Clusters!) ---
    bm_t = bmesh.new(); uv_t = bm_t.loops.layers.uv.new("UVMap")
    add_branch_tube(bm_t, uv_t, [(0, 0, 0), (0.12, 0.06, 2.4), (-0.08, -0.05, 5.2)], [0.72, 0.52, 0.42], segs=10)
    limb_tips = []
    for i in range(5):
        a = (i / 5.0) * math.tau + 0.3
        mid = (math.cos(a) * 1.4, math.sin(a) * 1.4, 6.8 + (i % 2) * 0.6)
        tip = (math.cos(a) * 3.1, math.sin(a) * 3.1, 8.8 + (i % 3) * 0.7)
        add_branch_tube(bm_t, uv_t, [(0, 0, 4.6), mid, tip], [0.34, 0.22, 0.10], segs=7)
        limb_tips.append(mid); limb_tips.append(tip)
        # Secondary fork
        a2 = a + 0.65
        tip2 = (mid[0] + math.cos(a2) * 1.9, mid[1] + math.sin(a2) * 1.9, mid[2] + 2.2)
        add_branch_tube(bm_t, uv_t, [mid, tip2], [0.18, 0.08], segs=6)
        limb_tips.append(tip2)
    limb_tips.append((0.0, 0.0, 10.6))
    export_bmesh_glb(bm_t, "tree_oak_trunk")

    bm_l = bmesh.new(); uv_l = bm_l.loops.layers.uv.new("UVMap")
    rng = np.random.default_rng(922)
    for tip in limb_tips:
        for k in range(3):
            a = rng.uniform(0, math.tau)
            elev = rng.uniform(-0.25, 0.65)
            dvec = (math.cos(a), math.sin(a), elev)
            sz = rng.uniform(2.8, 4.3)
            off = Vector((rng.uniform(-0.8, 0.8), rng.uniform(-0.8, 0.8), rng.uniform(-0.4, 0.9)))
            base = Vector(tip) + off - Vector(dvec).normalized() * (sz * 0.45)
            add_curved_leaf_card(bm_l, uv_l, base, dvec, sz, sz, droop=0.22, roll=rng.uniform(-0.9, 0.9))
    export_bmesh_glb(bm_l, "tree_oak_leaves")


if __name__ == "__main__":
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    gen_flame_sheet()
    gen_blood_textures()
    gen_nature_textures()
    build_realistic_trees()
    print(f"=== ALL V7 REALISTIC TEXTURES & ALPHA-CARD TREES DONE in {time.time() - t0:.2f}s ===")
