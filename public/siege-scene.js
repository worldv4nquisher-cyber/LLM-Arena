import * as T from '/vendor/three.module.js';
import { makeFighter } from './fight-models.js';
import { batchMeshes } from './fight-scene.js';

const colors = ['#a0f7d6', '#d3b3ff', '#ffcba5'];
const std = (color, opts) => new T.MeshStandardMaterial({ color, roughness: 0.67, ...opts });
const glow = (color, opts) => new T.MeshBasicMaterial({ color, ...opts });
function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const part = new T.Mesh(geo, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}
const box = (parent, w, h, d, material, x, y, z) => mesh(parent, new T.BoxGeometry(w, h, d), material, x, y, z);
function ring(parent, radius, tube, material, x, y, z) {
  const part = mesh(parent, new T.TorusGeometry(radius, tube, 8, 48), material, x, y, z);
  part.rotation.x = -Math.PI / 2;
  return part;
}

export class SiegeScene {
  constructor(container, configs, onLost) {
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#2b2045');
    this.scene.fog = new T.FogExp2('#382951', .027);
    this.renderer = new T.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    container.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', onLost);
    this.camera = new T.PerspectiveCamera(42, 1, 0.1, 130);
    this.camera.position.set(0, 9, 20);
    this.focus = new T.Vector3(0, 1.7, 0);
    this.destination = new T.Vector3();
    this.subject = new T.Vector3();
    this.endpoint = new T.Vector3();
    this.direction = new T.Vector3();
    this.up = new T.Vector3(0, 1, 0);
    this.resize = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });
    this.resize.observe(container);
    const sun = new T.DirectionalLight('#ffe7db', 2.8), rim = new T.DirectionalLight('#b8b9ff', 2);
    sun.position.set(-6, 12, 7); rim.position.set(5, 6, -7);
    this.scene.add(new T.HemisphereLight('#fde5ff', '#624c81', 2), sun, rim);
    const slate = std('#4b436d'), pale = std('#786592'), deep = std('#2b2345'), violet = glow('#9975e7');
    const mist = std('#a88bc6', { flatShading: true });
    const star = glow('#e9c6ff');
    for (let i = 0; i < 70; i++) {
      const x = Math.sin(i * 127.1) * 33, y = Math.sin(i * 71.9) * 14 + 4, z = -20 - (i % 7) * 1.8;
      mesh(this.scene, new T.OctahedronGeometry(i % 9 === 0 ? .18 : .056), star, x, y, z);
      if (i % 5 === 0) {
        const cloud = mesh(this.scene, new T.IcosahedronGeometry(1, 1), mist, x, -5 + y * .31, z + 7);
        cloud.scale.set(2.4 + i % 4, .6, 1.4);
      }
    }
    mesh(this.scene, new T.SphereGeometry(3.2, 32, 16), glow('#efbaed'), -12, 9, -24);
    mesh(this.scene, new T.CylinderGeometry(7.4, 5.3, 1.8, 48), deep, 0, -1.05);
    mesh(this.scene, new T.CylinderGeometry(7.45, 7.6, .24, 48), pale, 0, -.12);
    ring(this.scene, 7.1, .027, violet, 0, .04, 0);
    ring(this.scene, 6.85, .013, violet, 0, .04, 0);
    for (let i = 0; i < 24; i++) {
      const theta = i * Math.PI / 12;
      const part = box(this.scene, .37, .11, .66, i % 3 ? slate : violet, 7.12 * Math.cos(theta), -.12, 7.12 * Math.sin(theta));
      part.rotation.y = -theta;
    }
    for (const x of [-5.1, 5.1]) {
      mesh(this.scene, new T.CylinderGeometry(1.27, 1.42, .31, 8), slate, x, .16, 2.9);
      ring(this.scene, 1.13, .025, violet, x, .33, 2.9);
      const stripe = box(this.scene, .055, .027, 4.4, violet, x * .6, .025, 1.8);
      stripe.rotation.y = x < 0 ? -.83 : .83;
    }
    this.towers = colors.map((color, i) => {
      const x = (i - 1) * 3, tower = new T.Group();
      tower.position.set(x, 0, -1.12 - (i === 1 ? .6 : 0));
      this.scene.add(tower);
      mesh(tower, new T.CylinderGeometry(1.3, 1.48, .4, 8), slate, 0, .19);
      ring(tower, 1.32, .026, glow(color), 0, .4, 0);
      const stack = new T.Group(), lamps = [];
      tower.add(stack);
      for (let level = 0; level < 5; level++) {
        const y = .65 + .53 * level;
        box(stack, 1.51, .47, 1.45, deep, 0, y, 0);
        box(stack, 1.62, .10, 1.54, pale, 0, y + .24, 0);
        for (const s of [-1, 1]) box(stack, .1, .39, .06, slate, s * .69, y, .75);
        box(stack, .51, .04, .07, pale, -.24, y + .02, .75);
        lamps.push(box(stack, .11, .095, .07, glow(color), .49, y + .02, .77));
      }
      box(stack, .12, .48, .12, pale, 0, 3.18, 0);
      const core = mesh(stack, new T.OctahedronGeometry(.35), glow(color), 0, 3.6);
      const halo = ring(tower, 1.02, .025, glow(color, { transparent: true }), 0, .52, 0);
      const shield = mesh(tower, new T.CylinderGeometry(1.04, 1.13, 2.85, 6, 1, true),
        glow(color, { transparent: true, depthWrite: false, opacity: 0, side: T.DoubleSide }), 0, 1.91);
      return { tower, stack, lamps, core, halo, shield };
    });
    this.fighters = new Map(configs.map(config => {
      const f = makeFighter(config);
      batchMeshes(f.body, true);
      this.scene.add(f.root);
      return [config.id, f];
    }));
    this.beam = mesh(this.scene, new T.CylinderGeometry(.06, .13, 1, 10), glow('#fff0b7', { transparent: true, depthWrite: false }));
    this.wave = ring(this.scene, 1, .065, glow('#fff0b7', { transparent: true, depthWrite: false }), 0, .6, 0);
    this.sparks = Array.from({ length: 12 }, () => mesh(this.scene, new T.OctahedronGeometry(.081), glow('#ffd693')));
  }

  render(time, players, state, effect, age, overhead) {
    const { kind, target, breach } = effect?.action ?? {};
    const active = age >= 0 && age <= 1;
    const hit = active && target !== undefined;
    const strength = active ? Math.sin(age * Math.PI) : 0;
    const viewScale = Math.max(1, 1.28 / this.camera.aspect);
    this.destination.set(overhead ? 0 : hit ? (target - 1) * 1.3 : Math.sin(time * .28) * 1.4,
      (overhead ? 19 : 8.7) * viewScale, (overhead ? 5.8 : 18.8 - strength * .8) * viewScale);
    this.subject.set(hit && !overhead ? (target - 1) * .52 : 0, overhead ? 0 : 1.2, 0);
    this.camera.position.lerp(this.destination, .08);
    this.focus.lerp(this.subject, .08);
    this.camera.lookAt(this.focus);
    for (const [id, f] of this.fighters) {
      const i = players.indexOf(id);
      f.root.visible = i >= 0;
      if (i < 0) continue;
      const side = i === state.defender ? -1 : 1;
      const acting = effect?.actor === i ? strength : 0;
      f.root.position.set(side * (5.1 - acting * .35), .35 + acting * .32 + .05 * Math.sin(time * 3 + i), 2.9);
      f.root.rotation.y = -.27 * side - .42 * side * acting;
      f.body.rotation.z = acting * .13 * side;
      f.arms[0].rotation.x = -acting * 1.15;
      f.arms[1].rotation.x = -acting * .64;
    }
    this.towers.forEach(({ stack, core, halo, shield, lamps }, i) => {
      const { hp, shield: points } = state.towers[i];
      const aimed = hit && target === i;
      const collapse = aimed && breach && active ? age : hp === 0 ? 1 : 0;
      stack.scale.y = 1 - collapse * .8;
      stack.rotation.z = aimed ? Math.sin(age * 24) * strength * .08 : 0;
      core.visible = hp > 0;
      core.rotation.y = time * .85;
      core.position.y = 3.6 + Math.sin(time * 3.2) * .14;
      lamps.forEach((lamp, level) => { lamp.visible = hp > level * 4; });
      halo.material.opacity = hp > 0 ? .5 + .24 * Math.sin(time * 3 + i) : .11;
      shield.material.opacity = hp > 0 ? points / 115 + (aimed ? strength * .23 : 0) : 0;
    });
    this.beam.visible = hit && kind === 'pulse' && age < .62;
    if (this.beam.visible) {
      const { tower } = this.towers[target];
      this.endpoint.set(tower.position.x, 1.9, tower.position.z);
      this.direction.set(4.75, 1.85, 2.85).sub(this.endpoint);
      this.beam.position.copy(this.endpoint).addScaledVector(this.direction, .5);
      this.beam.quaternion.setFromUnitVectors(this.up, this.direction.clone().normalize());
      this.beam.scale.set(1 + strength * 1.6, this.direction.length(), 1 + strength * 1.6);
      this.beam.material.opacity = 1 - age;
    }
    this.wave.visible = active && ['pulse', 'scan', 'shield', 'repair', 'build', 'charge'].includes(kind);
    if (this.wave.visible) {
      this.wave.position.set(hit ? this.towers[target].tower.position.x : kind === 'charge' ? 5.1 : 0, .5 + age * .45, hit ? this.towers[target].tower.position.z : kind === 'charge' ? 2.9 : -.9);
      this.wave.scale.setScalar(.3 + age * (hit ? 2.3 : 5.9));
      this.wave.material.color.set(kind === 'pulse' || kind === 'charge' ? '#ffcf9f' : '#adffe5');
      this.wave.material.opacity = (1 - age) * .85;
    }
    this.sparks.forEach((spark, i) => {
      spark.visible = hit && kind === 'pulse';
      if (!spark.visible) return;
      const { tower } = this.towers[target];
      const travel = age * (breach ? 2.8 : 1.5);
      spark.position.set(tower.position.x + Math.sin(i * 2.4) * travel, 1.5 + strength * (i % 4) * .57, tower.position.z + Math.cos(i * 2.4) * travel);
      spark.scale.setScalar(1.5 * (1 - age));
    });
    this.renderer.render(this.scene, this.camera);
  }
}
