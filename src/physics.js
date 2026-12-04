import RAPIER from '@dimforge/rapier3d-compat';

export class PhysicsWorld {
  constructor() {
    this.R = null;
    this.world = null;
    this.terrainCollider = null;
    this.rubbleBodies = []; // { rb, sx, sy, sz, life }
    this.treeBodies = [];   // { rb, tr, life }
    this.ready = false;
  }

  async init() {
    if (this.ready) return;
    await RAPIER.init();
    this.R = RAPIER;
    this.ready = true;
  }

  resetWorld(terrainBaseH, segs, worldSpan) {
    if (!this.ready) return;
    if (this.world) this.world.free();
    this.world = new this.R.World({ x: 0.0, y: -26.0, z: 0.0 });
    this.rubbleBodies = [];
    this.treeBodies = [];

    // Build real Rapier3D Heightfield Collider matching the 1,600m x 1,600m procedural terrain!
    // Rapier heightfield expects column-major Float32Array: index = col * (nrows + 1) + row
    // where X spans [-scale.x/2, +scale.x/2] (columns) and Z spans [-scale.z/2, +scale.z/2] (rows).
    const stride = segs + 1;
    const heights = new Float32Array(stride * stride);
    for (let ix = 0; ix <= segs; ix++) {
      for (let iz = 0; iz <= segs; iz++) {
        heights[ix * stride + iz] = terrainBaseH[iz * stride + ix];
      }
    }
    const hfDesc = this.R.ColliderDesc.heightfield(
      segs,
      segs,
      heights,
      { x: worldSpan, y: 1.0, z: worldSpan }
    );
    hfDesc.setFriction(0.85).setRestitution(0.18);
    this.terrainCollider = this.world.createCollider(hfDesc);
  }

  addBuildingCollider(x, baseY, z, r, h) {
    if (!this.world) return null;
    const rb = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x, baseY + h * 0.5, z));
    const col = this.world.createCollider(
      this.R.ColliderDesc.cuboid(r * 0.85, h * 0.5, r * 0.85).setFriction(0.7).setRestitution(0.1),
      rb
    );
    return { rb, col };
  }

  removeBuildingCollider(handle) {
    if (!this.world || !handle) return;
    try {
      this.world.removeRigidBody(handle.rb);
    } catch { /* already removed */ }
  }

  spawnRubbleBody(x, y, z, vx, vy, vz, s = 1.4) {
    if (!this.world) return;
    if (this.rubbleBodies.length >= 160) {
      const old = this.rubbleBodies.shift();
      try { this.world.removeRigidBody(old.rb); } catch { /* ignore */ }
    }
    const rbDesc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinvel(vx, vy, vz)
      .setAngvel({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 9 })
      .setLinearDamping(0.15)
      .setAngularDamping(0.25);
    const rb = this.world.createRigidBody(rbDesc);
    const hx = 0.85 * s, hy = 0.65 * s, hz = 0.75 * s;
    this.world.createCollider(
      this.R.ColliderDesc.cuboid(hx, hy, hz).setDensity(2.2).setFriction(0.75).setRestitution(0.28),
      rb
    );
    this.rubbleBodies.push({ rb, s, life: 9.0 });
  }

  spawnFallingTreeBody(tr, impulseX, impulseY, impulseZ) {
    if (!this.world) return;
    if (this.treeBodies.length >= 68) {
      const old = this.treeBodies.shift();
      old.tr.physBody = null;
      try { this.world.removeRigidBody(old.rb); } catch { /* ignore */ }
    }
    // Dynamic rigid-body cylinder/capsule representing the snapped tree trunk + crown!
    const halfH = 5.2 * tr.s;
    const rbDesc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(tr.x, tr.y + halfH, tr.z)
      .setLinvel(impulseX * 0.45, Math.max(2.5, impulseY * 0.45), impulseZ * 0.45)
      .setAngvel({
        x: impulseZ * 0.14 + (Math.random() - 0.5) * 1.4,
        y: (Math.random() - 0.5) * 1.8,
        z: -impulseX * 0.14 + (Math.random() - 0.5) * 1.4,
      })
      .setLinearDamping(0.25)
      .setAngularDamping(0.45);
    const rb = this.world.createRigidBody(rbDesc);
    this.world.createCollider(
      this.R.ColliderDesc.capsule(halfH * 0.72, 0.75 * tr.s).setDensity(0.85).setFriction(0.82).setRestitution(0.22),
      rb
    );
    tr.physBody = rb;
    tr.physHalfH = halfH;
    this.treeBodies.push({ rb, tr, life: 7.5 });
  }

  applyExplosionImpulse(cx, cy, cz, rad, power = 1.0) {
    if (!this.world) return;
    const r2 = rad * rad;
    const kick = (rb) => {
      const p = rb.translation();
      const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2 || d2 < 0.01) return;
      const d = Math.sqrt(d2);
      const falloff = (1.0 - d / rad) * power;
      rb.applyImpulse({
        x: (dx / d) * falloff * 160,
        y: (0.65 + falloff) * 185,
        z: (dz / d) * falloff * 160,
      }, true);
      rb.applyTorqueImpulse({
        x: (Math.random() - 0.5) * falloff * 85,
        y: (Math.random() - 0.5) * falloff * 85,
        z: (Math.random() - 0.5) * falloff * 85,
      }, true);
    };
    for (let i = 0; i < this.rubbleBodies.length; i++) kick(this.rubbleBodies[i].rb);
    for (let i = 0; i < this.treeBodies.length; i++) kick(this.treeBodies[i].rb);
  }

  step(dt) {
    if (!this.world) return;
    this.world.timestep = Math.min(0.033, Math.max(0.004, dt));
    this.world.step();

    for (let i = this.rubbleBodies.length - 1; i >= 0; i--) {
      this.rubbleBodies[i].life -= dt;
      if (this.rubbleBodies[i].life <= 0) {
        try { this.world.removeRigidBody(this.rubbleBodies[i].rb); } catch { /* ignore */ }
        this.rubbleBodies.splice(i, 1);
      }
    }
    for (let i = this.treeBodies.length - 1; i >= 0; i--) {
      const tb = this.treeBodies[i];
      tb.life -= dt;
      if (tb.life <= 0) {
        tb.tr.state = 'down';
        tb.tr.physBody = null;
        try { this.world.removeRigidBody(tb.rb); } catch { /* ignore */ }
        this.treeBodies.splice(i, 1);
      }
    }
  }
}
