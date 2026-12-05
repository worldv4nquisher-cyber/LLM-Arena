import * as T from '/vendor/three.module.js';
import { makeFighter } from './fight-models.js';
import { batchMeshes } from './fight-scene.js';

const spacing = 1.54;
const pitch = (value, size) => (value - (size - 1) / 2) * spacing;
const sand = '#94fae2', cyan = '#65cdda', warning = '#ff7797';
const clamp = T.MathUtils.clamp;
const flat = (color, options) => new T.MeshBasicMaterial({ color, ...options });
const surface = (color, options) => new T.MeshStandardMaterial({ color, roughness: 0.8, ...options });

function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function halo(parent, radius, material, x, y, z) {
  const ring = mesh(parent, new T.RingGeometry(radius * 0.85, radius, 32), material, x, y, z);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

function arena(scene, size, pads) {
  const deck = new T.Group();
  const width = size * spacing;
  const tiles = [];
  mesh(deck, new T.BoxGeometry(width + 0.82, 0.34, width + 0.82), surface('#567d90', { metalness: 0.48 }), 0, -0.25);
  mesh(deck, new T.BoxGeometry(width + 0.5, 0.53, width + 0.5), surface('#273b58'), 0, -0.60);
  mesh(deck, new T.BoxGeometry(width + 0.1, 0.62, width + 0.1), surface('#15253d'), 0, -1.0);
  const strip = flat(cyan);
  for (const sign of [-1, 1]) {
    for (const offset of [-2.8, 0, 2.8]) {
      mesh(deck, new T.BoxGeometry(1.95, 0.045, 0.04), strip, offset, -0.42, sign * (width / 2 + 0.26));
      mesh(deck, new T.BoxGeometry(0.04, 0.045, 1.95), strip, sign * (width / 2 + 0.26), -0.42, offset);
    }
    for (const side of [-1, 1]) {
      const x = sign * (width / 2 + 0.18), z = side * (width / 2 + 0.18);
      mesh(deck, new T.BoxGeometry(0.37, 0.43, 0.37), surface('#779faf', { metalness: 0.3 }), x, 0.02, z);
      mesh(deck, new T.BoxGeometry(0.22, 0.055, 0.22), strip, x, 0.26, z);
    }
  }
  const face = new T.BoxGeometry(spacing - 0.027, 0.12, spacing - 0.027);
  const checker = [surface('#244057'), surface('#4b7082')];
  const peril = [surface('#65364f', { emissive: '#5d172c', emissiveIntensity: 0.22 }), surface('#8b4b60', { emissive: '#7b2236', emissiveIntensity: 0.27 })];
  const mid = (size - 1) / 2;
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const index = (x + z) % 2;
    const tile = mesh(deck, face, checker[index], pitch(x, size), -0.06, pitch(z, size));
    tiles.push({ tile, edge: Math.max(Math.abs(x - mid), Math.abs(z - mid)), safe: checker[index], danger: peril[index] });
  }
  const padMat = flat(sand);
  for (const pad of pads) {
    const x = pitch(pad.x, size), z = pitch(pad.z, size);
    halo(deck, 0.52, padMat, x, 0.014, z);
    mesh(deck, new T.BoxGeometry(0.32, 0.02, 0.08), padMat, x, 0.015, z);
    mesh(deck, new T.BoxGeometry(0.08, 0.02, 0.32), padMat, x, 0.015, z);
  }
  const center = halo(deck, 0.54, flat('#ffce9f'), 0, 0.013, 0);
  center.scale.set(1.1, 1.1, 1.1);
  scene.add(deck);

  const floor = mesh(scene, new T.PlaneGeometry(90, 90), surface('#152737'), 0, -1.48);
  floor.rotation.x = -Math.PI / 2;
  const grid = new T.GridHelper(74, 48, '#35545e', '#26404d');
  grid.position.y = -1.475;
  scene.add(grid);
  const accents = flat('#68a9b7');
  for (let i = 0; i < 32; i++) {
    const theta = i / 32 * Math.PI * 2;
    const piece = mesh(scene, new T.BoxGeometry(0.048, 0.055, i % 4 === 0 ? 0.86 : 0.31), accents, Math.sin(theta) * 8.5, -1.3, Math.cos(theta) * 8.5);
    piece.rotation.y = theta;
  }
  return tiles;
}

export class CodeScene {
  constructor(container, configs, board, onLost) {
    this.container = container;
    this.mode = 'broadcast';
    this.size = board.size;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2('#162739', 0.023);
    this.camera = new T.OrthographicCamera(-10, 10, 6.3, -6.3, 0.1, 100);
    this.camera.position.set(8.2, 11, 16);
    this.focus = new T.Vector3(0, -0.2, 0);
    this.desired = new T.Vector3();
    this.projected = new T.Vector3();
    this.renderer = new T.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
    this.renderer.setClearColor('#172739');
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    container.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', onLost);
    this.resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = container;
      if (!w || !h) return;
      const aspect = w / h, halfHeight = Math.max(6.05, 7.55 / aspect);
      this.camera.left = -halfHeight * aspect;
      this.camera.right = halfHeight * aspect;
      this.camera.top = halfHeight;
      this.camera.bottom = -halfHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });
    this.resize.observe(container);
    const light = new T.DirectionalLight('#fff1e0', 2.65);
    light.position.set(-6, 12, 7);
    const rim = new T.DirectionalLight('#81c9ff', 2.4);
    rim.position.set(3, 6, -12);
    this.scene.add(new T.HemisphereLight('#eefeff', '#625b83', 1.82), light, rim);
    this.tiles = arena(this.scene, board.size, board.pads);
    this.fighters = new Map(configs.map(config => {
      const f = makeFighter(config);
      batchMeshes(f.body, true);
      f.root.scale.setScalar(0.81);
      this.scene.add(f.root);
      return [config.id, f];
    }));
    this.mark = halo(this.scene, 0.7, flat(sand, { transparent: true, depthWrite: false }), 0, 0.026, 0);
    this.burst = halo(this.scene, 0.9, flat(warning, { transparent: true, depthWrite: false }), 0, 0.042, 0);
    this.beam = mesh(this.scene, new T.CylinderGeometry(0.06, 0.14, 1, 9), flat('#fff1cf', { transparent: true, depthWrite: false }));
    this.core = mesh(this.scene, new T.IcosahedronGeometry(0.23, 0), flat('#fff6dd'));
    this.a = new T.Vector3();
    this.b = new T.Vector3();
    this.delta = new T.Vector3();
    this.up = new T.Vector3(0, 1, 0);
  }

  render({ state, before, beat, progress, time, winner, tags }) {
    const byId = (snapshot, id) => snapshot.entrants.find(p => p.id === id);
    const hit = beat?.events.find(e => e.type === 'hit');
    const storm = beat?.events.find(e => e.type === 'storm');
    const action = beat?.move.action;
    const actor = byId(state, beat?.actor);
    const impacted = progress > 0.31;
    const fx = impacted ? clamp((progress - 0.31) / 0.65, 0, 1) : 0;
    for (const { tile, edge, safe, danger } of this.tiles) tile.material = edge > state.safeRadius || state.round >= 12 ? danger : safe;
    for (const [i, p] of state.entrants.entries()) {
      const f = this.fighters.get(p.id), old = byId(before, p.id), active = p.id === actor?.id;
      const moving = old.x !== p.x || old.z !== p.z;
      const attacking = active && hit;
      const enemy = attacking ? byId(state, hit.target) : null;
      const landing = moving ? T.MathUtils.smoothstep(progress, 0.02, 0.72) : 1;
      const down = !p.hp && old.hp ? fx : p.hp ? 0 : 1;
      f.root.visible = down < 1;
      if (!f.root.visible) continue;
      f.root.position.set(
        pitch(T.MathUtils.lerp(old.x, p.x, landing), this.size),
        moving ? Math.sin(landing * Math.PI) * 0.23 : 0,
        pitch(T.MathUtils.lerp(old.z, p.z, landing), this.size),
      );
      if (enemy && action === 'strike') {
        const lunging = Math.sin(progress * Math.PI) * 0.4;
        f.root.position.x += (enemy.x - p.x) * lunging;
        f.root.position.z += (enemy.z - p.z) * lunging;
      }
      const direction = enemy ? [enemy.x - p.x, enemy.z - p.z] : moving ? [p.x - old.x, p.z - old.z] :
        [this.camera.position.x - f.root.position.x, this.camera.position.z - f.root.position.z];
      const angle = Math.atan2(...direction) - f.root.rotation.y;
      f.root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.21;
      f.body.position.y = Math.sin(time * 3.8 + i) * 0.032 - down * 0.3;
      f.body.rotation.x = down * 1.48 - (attacking ? Math.sin(progress * Math.PI) * 0.34 : 0);
      f.body.rotation.z = p.id === hit?.target || p.id === storm?.target ? Math.sin(fx * Math.PI) * 0.30 : 0;
      for (const [n, arm] of f.arms.entries()) {
        arm.rotation.x = winner === p.id ? -1.65 - Math.sin(time * 4 + n) * 0.33 :
          attacking ? -Math.sin(progress * Math.PI) * (n ? 1.53 : 0.56) : active && action === 'repair' ? -0.6 : 0;
      }
      for (const [n, leg] of f.legs.entries()) leg.rotation.x = moving ? Math.sin(landing * Math.PI * 4 + n * Math.PI) * 0.44 : 0;
      f.shield.visible = Boolean(impacted ? p.shield : old.shield);
    }

    this.mark.visible = Boolean(actor?.hp && !winner);
    if (this.mark.visible) {
      this.mark.position.set(pitch(actor.x, this.size), 0.033, pitch(actor.z, this.size));
      this.mark.material.color.set(this.fighters.get(actor.id).config.color);
      this.mark.material.opacity = 0.72 + Math.sin(time * 7) * 0.24;
    }
    const target = byId(state, hit?.target ?? storm?.target) || (action === 'repair' || action === 'fortify' ? actor : null);
    this.burst.visible = Boolean(target && fx > 0 && fx < 1);
    if (this.burst.visible) {
      this.burst.position.set(pitch(target.x, this.size), 0.045, pitch(target.z, this.size));
      this.burst.material.color.set(hit ? '#ffe4ac' : storm ? warning : sand);
      this.burst.material.opacity = 1 - fx;
      this.burst.scale.setScalar(0.25 + fx * 1.4);
    }
    this.beam.visible = this.core.visible = Boolean(hit && progress > 0.085 && progress < 0.52);
    if (this.beam.visible) {
      this.a.copy(this.fighters.get(actor.id).root.position).y += 1.04;
      this.b.copy(this.fighters.get(hit.target).root.position).y += 0.94;
      this.delta.subVectors(this.b, this.a);
      const flight = clamp((progress - 0.085) * 4.9, 0, 1);
      this.beam.quaternion.setFromUnitVectors(this.up, this.delta.normalize());
      this.beam.position.lerpVectors(this.a, this.b, flight * 0.75);
      this.core.position.lerpVectors(this.a, this.b, flight);
      this.beam.scale.y = Math.max(0.2, Math.min(2.1, this.a.distanceTo(this.b)) * (action === 'strike' ? 0.7 : flight));
      this.beam.material.opacity = 0.94 - fx;
      this.beam.material.color.set(this.fighters.get(actor.id).config.color);
    }

    const subject = byId(state, winner) || actor;
    const x = subject ? pitch(subject.x, this.size) : 0, z = subject ? pitch(subject.z, this.size) : 0;
    if (this.mode === 'overhead') {
      this.desired.set(0, 23, 0.03);
      this.focus.multiplyScalar(0.86);
    } else {
      this.desired.set(8.2 + Math.sin(time * 0.47) * 0.64 + x * 0.12, 11.5, 16 + z * 0.12);
      this.focus.x += (x * 0.13 - this.focus.x) * 0.055;
      this.focus.z += (z * 0.13 - this.focus.z) * 0.055;
      this.focus.y += (-0.2 - this.focus.y) * 0.055;
    }
    this.camera.position.lerp(this.desired, 0.075);
    this.camera.lookAt(this.focus);
    this.renderer.render(this.scene, this.camera);
    for (const p of state.entrants) {
      const f = this.fighters.get(p.id), tag = tags.get(p.id);
      tag.hidden = !f.root.visible;
      if (tag.hidden) continue;
      this.projected.copy(f.root.position).y += 2.5;
      this.projected.project(this.camera);
      const sx = (this.projected.x + 1) * this.container.clientWidth / 2, sy = (1 - this.projected.y) * this.container.clientHeight / 2;
      tag.style.transform = 'translate(' + Math.round(sx) + 'px,' + Math.round(sy) + 'px) translate(-50%,-50%)';
    }
  }
}
