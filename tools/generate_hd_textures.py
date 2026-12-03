#!/usr/bin/env python3
"""
Generates high-detail 1024x1024 realistic gritty PBR textures (Albedo, Normal, Roughness)
and multi-variant wet arterial blood splatter decals, realistic scorched blast craters,
and volumetric dark smoke puff sprites for Three.js.
"""
import os
import math
import numpy as np
from PIL import Image

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "textures")
os.makedirs(OUT_DIR, exist_ok=True)


def tileable_noise(size, freq, seed=0):
    rng = np.random.default_rng(seed)
    grid = rng.random((freq, freq), dtype=np.float32)
    coords = np.linspace(0, freq, size, endpoint=False, dtype=np.float32)
    x0 = np.floor(coords).astype(np.int32) % freq
    x1 = (x0 + 1) % freq
    fx = coords - np.floor(coords)
    u = fx * fx * (3.0 - 2.0 * fx)

    c00 = grid[x0[:, None], x0[None, :]]
    c10 = grid[x0[:, None], x1[None, :]]
    c01 = grid[x1[:, None], x0[None, :]]
    c11 = grid[x1[:, None], x1[None, :]]
    return (c00 * (1.0 - u[None, :]) + c10 * u[None, :]) * (1.0 - u[:, None]) + \
           (c01 * (1.0 - u[None, :]) + c11 * u[None, :]) * u[:, None]


def fbm(size, base_freq=8, octaves=5, seed=0):
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = base_freq
    for i in range(octaves):
        acc += tileable_noise(size, min(freq, size), seed + i * 37) * amp
        norm += amp
        amp *= 0.5
        freq *= 2
    return acc / norm


def height_to_normal(height, strength=5.0):
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    inv = 1.0 / (np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6)
    return np.stack([(nx * inv * 0.5 + 0.5) * 255.0,
                     (ny * inv * 0.5 + 0.5) * 255.0,
                     (nz * inv * 0.5 + 0.5) * 255.0], axis=-1).clip(0, 255).astype(np.uint8)


def save_rgb(name, arr):
    Image.fromarray(arr.clip(0, 255).astype(np.uint8), mode="RGB").save(os.path.join(OUT_DIR, name), optimize=True)


def save_rgba(name, arr):
    Image.fromarray(arr.clip(0, 255).astype(np.uint8), mode="RGBA").save(os.path.join(OUT_DIR, name), optimize=True)


def save_gray(name, arr):
    Image.fromarray(arr.clip(0, 255).astype(np.uint8), mode="L").save(os.path.join(OUT_DIR, name), optimize=True)


def gen_asphalt(size=1024):
    grain = fbm(size, 32, 5, seed=11)
    macro = fbm(size, 6, 4, seed=29)
    cracks = np.clip(1.0 - np.abs(fbm(size, 10, 4, seed=47) - 0.5) * 26.0, 0.0, 1.0)
    pebble = tileable_noise(size, 256, seed=71)
    oil = np.clip((fbm(size, 5, 3, seed=83) - 0.62) * 3.5, 0.0, 1.0)

    height = grain * 0.55 + pebble * 0.30 - cracks * 0.55
    base = 44.0 + grain * 30.0 + macro * 18.0 + pebble * 14.0 - cracks * 28.0 - oil * 16.0
    alb = np.stack([base * 0.99, base * 1.0, base * 1.02], axis=-1)
    rough = np.clip(0.88 - oil * 0.52 + grain * 0.10, 0.24, 0.96) * 255.0

    save_rgb("asphalt_albedo.png", alb)
    save_rgb("asphalt_normal.png", height_to_normal(height, 7.0))
    save_gray("asphalt_roughness.png", rough)


def gen_concrete(size=1024):
    n = fbm(size, 10, 5, seed=101)
    pits = np.clip((tileable_noise(size, 128, seed=113) - 0.80) * 5.0, 0.0, 1.0)
    cracks = np.clip(1.0 - np.abs(fbm(size, 8, 4, seed=127) - 0.5) * 24.0, 0.0, 1.0)
    seam = np.zeros((size, size), dtype=np.float32)
    for k in (0, size // 2):
        seam[k:k+4, :] = 1.0
        seam[:, k:k+4] = 1.0
    # Vertical rain dirt streaks
    streak = tileable_noise(size, 32, seed=149)
    streak = (np.roll(streak, 3, axis=0) + streak + np.roll(streak, -3, axis=0)) / 3.0

    height = n * 0.65 - pits * 0.35 - seam * 0.55 - cracks * 0.45
    base = 114.0 + n * 48.0 - streak * 26.0 - pits * 28.0 - seam * 42.0 - cracks * 35.0
    alb = np.stack([base * 1.01, base * 1.0, base * 0.97], axis=-1)
    rough = np.clip(0.80 + (1.0 - n) * 0.16 + pits * 0.12, 0.62, 0.98) * 255.0

    save_rgb("concrete_albedo.png", alb)
    save_rgb("concrete_normal.png", height_to_normal(height, 6.5))
    save_gray("concrete_roughness.png", rough)


def gen_steel(size=1024):
    n = fbm(size, 12, 5, seed=211)
    scratch = tileable_noise(size, 128, seed=223)
    scratch = (np.roll(scratch, 2, axis=1) + scratch + np.roll(scratch, -2, axis=1)) / 3.0
    rust = np.clip((fbm(size, 7, 4, seed=241) - 0.60) * 3.8, 0.0, 1.0)
    seam = np.zeros((size, size), dtype=np.float32)
    seam[0:3, :] = 1.0
    seam[:, 0:3] = 1.0

    height = n * 0.32 + scratch * 0.45 + rust * 0.25 - seam * 0.6
    steel_c = np.stack([92.0 + n * 36.0 + scratch * 22.0,
                        97.0 + n * 38.0 + scratch * 23.0,
                        101.0 + n * 40.0 + scratch * 24.0], axis=-1)
    rust_c = np.array([102.0, 44.0, 22.0], dtype=np.float32)
    alb = steel_c * (1.0 - rust[..., None] * 0.72) + rust_c * (rust[..., None] * 0.72)
    alb *= (1.0 - seam[..., None] * 0.40)
    rough = np.clip(0.36 + rust * 0.50 + (1.0 - scratch) * 0.18, 0.20, 0.94) * 255.0

    save_rgb("steel_albedo.png", alb)
    save_rgb("steel_normal.png", height_to_normal(height, 5.5))
    save_gray("steel_roughness.png", rough)


def gen_flesh(size=1024):
    rot = fbm(size, 10, 5, seed=307)
    pores = tileable_noise(size, 192, seed=313)
    veins = np.clip(1.0 - np.abs(fbm(size, 16, 4, seed=317) - 0.5) * 22.0, 0.0, 1.0)
    blood = np.clip((fbm(size, 7, 4, seed=331) - 0.48) * 3.4, 0.0, 1.0)
    bruise = np.clip((fbm(size, 5, 3, seed=353) - 0.56) * 3.0, 0.0, 1.0)

    height = rot * 0.55 + pores * 0.25 + veins * 0.40
    skin = np.stack([96.0 + rot * 42.0, 102.0 + rot * 36.0, 84.0 + rot * 28.0], axis=-1)
    bruise_c = np.array([58.0, 46.0, 56.0], dtype=np.float32)
    vein_c = np.array([48.0, 16.0, 22.0], dtype=np.float32)
    blood_c = np.array([76.0, 5.0, 7.0], dtype=np.float32)

    alb = skin * (1.0 - bruise[..., None] * 0.48) + bruise_c * (bruise[..., None] * 0.48)
    alb = alb * (1.0 - veins[..., None] * 0.52) + vein_c * (veins[..., None] * 0.52)
    alb = alb * (1.0 - blood[..., None] * 0.80) + blood_c * (blood[..., None] * 0.80)
    rough = np.clip(0.72 - blood * 0.56 + pores * 0.12, 0.10, 0.88) * 255.0

    save_rgb("flesh_albedo.png", alb)
    save_rgb("flesh_normal.png", height_to_normal(height, 7.0))
    save_gray("flesh_roughness.png", rough)


def gen_blood_decal(idx, seed, size=512):
    y, x = np.mgrid[-1:1:complex(0, size), -1:1:complex(0, size)]
    r = np.sqrt(x * x + y * y)
    ang = np.arctan2(y, x)
    n = fbm(size, 6, 5, seed=seed)
    n2 = fbm(size, 18, 4, seed=seed + 19)

    if idx == 1:
        # Heavy coagulated blood pool + explosive radial streaks
        rays = 0.22 * np.sin(ang * 8.0 + 0.5) + 0.14 * np.cos(ang * 15.0 - 1.1) + (n - 0.5) * 0.50
        dist = r + rays
        alpha = np.clip((0.78 - dist) * 8.0, 0.0, 1.0)
    elif idx == 2:
        # Directional arterial spray / drag smear
        rx = x * 0.72
        ry = y * 1.45
        dist = np.sqrt(rx * rx + ry * ry) + (n - 0.5) * 0.52
        alpha = np.clip((0.82 - dist) * 7.0, 0.0, 1.0)
    else:
        # Massive explosive gore burst splatter
        rays = 0.28 * np.sin(ang * 11.0 + n * 3.0) + (n - 0.5) * 0.46
        dist = r + rays
        alpha = np.clip((0.80 - dist) * 6.5, 0.0, 1.0)

    rng = np.random.default_rng(seed + 77)
    for _ in range(55):
        da = rng.uniform(0, math.tau)
        dr = rng.uniform(0.45, 0.94)
        rad = rng.uniform(0.014, 0.072)
        dx = x - math.cos(da) * dr
        dy = y - math.sin(da) * dr
        drop = np.clip((rad - np.sqrt(dx * dx + dy * dy)) * 65.0, 0.0, 1.0)
        alpha = np.maximum(alpha, drop)

    # Deep realistic venous crimson (dark thick center, wet bright arterial rim)
    thick = np.clip((0.64 - dist) * 2.5, 0.0, 1.0)
    red = 86.0 - thick * 52.0 + n2 * 16.0
    green = 4.0 - thick * 3.0
    blue = 6.0 - thick * 4.0

    rgba = np.stack([red, green, blue, alpha * 246.0], axis=-1)
    height = alpha * (0.72 + n2 * 0.28)
    save_rgba(f"decal_blood_{idx}_albedo.png", rgba)
    save_rgb(f"decal_blood_{idx}_normal.png", height_to_normal(height, 6.5))


def gen_crater_decal(size=512):
    y, x = np.mgrid[-1:1:complex(0, size), -1:1:complex(0, size)]
    r = np.sqrt(x * x + y * y)
    ang = np.arctan2(y, x)
    n = fbm(size, 8, 5, seed=503)
    cracks = np.clip(1.0 - np.abs(np.sin(ang * 13.0 + n * 4.5)) * 5.5, 0.0, 1.0) * np.clip(1.0 - r, 0.0, 1.0)

    dist = r + (n - 0.5) * 0.24
    alpha = np.clip((0.92 - dist) * 4.8, 0.0, 1.0)
    scorch = np.clip(1.0 - dist * 1.15, 0.0, 1.0)

    # Gritty realistic soot & shattered concrete (muted ember glow, NO neon!)
    c = 16.0 + (1.0 - scorch) * 38.0 + n * 18.0 - cracks * 14.0
    rgba = np.stack([c, c * 0.97, c * 0.94, alpha * 248.0], axis=-1)

    ember = np.clip((0.32 - dist) * 3.5, 0.0, 1.0) * np.clip(n * 1.3 - 0.35 + cracks * 0.7, 0.0, 1.0)
    emi = np.stack([ember * 190.0, ember * 52.0, ember * 8.0], axis=-1)

    rim = np.exp(-((r - 0.56) ** 2) / 0.016) * 0.85 - np.exp(-(r ** 2) / 0.15) * 0.95
    height = rim + n * 0.28 - cracks * 0.35

    save_rgba("decal_crater_albedo.png", rgba)
    save_rgb("decal_crater_normal.png", height_to_normal(height, 8.0))
    save_rgb("decal_crater_emission.png", emi)


def gen_acid_decal(size=512):
    y, x = np.mgrid[-1:1:complex(0, size), -1:1:complex(0, size)]
    r = np.sqrt(x * x + y * y)
    n = fbm(size, 7, 4, seed=607)
    dist = r + (n - 0.5) * 0.38
    alpha = np.clip((0.80 - dist) * 6.0, 0.0, 1.0)
    # Gritty sickly bile-green acid (NOT neon arcade green!)
    rgba = np.stack([
        np.full((size, size), 64.0) + n * 38.0,
        np.full((size, size), 118.0) + n * 42.0,
        np.full((size, size), 28.0) + n * 18.0,
        alpha * 228.0,
    ], axis=-1)
    save_rgba("decal_acid_albedo.png", rgba)


def gen_smoke_puff(size=256):
    y, x = np.mgrid[-1:1:complex(0, size), -1:1:complex(0, size)]
    r = np.sqrt(x * x + y * y)
    n = fbm(size, 5, 4, seed=709)
    alpha = np.clip((0.88 - (r + (n - 0.5) * 0.35)) * 2.2, 0.0, 1.0)
    shade = 38.0 + n * 46.0
    rgba = np.stack([shade, shade * 0.98, shade * 0.95, alpha * 215.0], axis=-1)
    save_rgba("smoke_puff.png", rgba)


if __name__ == "__main__":
    gen_asphalt()
    gen_concrete()
    gen_steel()
    gen_flesh()
    gen_blood_decal(1, 401)
    gen_blood_decal(2, 439)
    gen_blood_decal(3, 479)
    gen_crater_decal()
    gen_acid_decal()
    gen_smoke_puff()
    print(f"[HD PBR TEXTURES] Generated high-detail gritty textures in {OUT_DIR}")
