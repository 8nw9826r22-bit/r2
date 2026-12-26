// Draws what lights.js has switched on: glowing lenses, beams on the road, glare, and the day and night scenes.
// Working in real units (candela, lux) divided by one exposure for day and one for night, so a tail lamp that is
// plain at night is hard to see in sunshine, and headlights make no visible pool of light at noon.
import * as THREE from './three.module.min.js';
import { beam, white } from './lights.js';
import { clamp } from './physics.js';

export const RED = [1, 0.004, 0.002], AMBER = [1, 0.33, 0.0];
const refresh = s => s.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
export const UNIT = { day: 30000, night: 2 }; // cd/m^2 shown as mid-bright white
const HALF = 34 * Math.PI / 180, V3 = THREE.Vector3;

export class LampView {
  constructor(scene, renderer, lights, cfg) {
    this.cfg = cfg;
    this.scene = scene; this.renderer = renderer; this.lights = lights; const L = lights.L; this.night = false; this.u = UNIT.day;
    this.warm = white(L.headTemp); this.bulb = white(L.bulbTemp); this.root = new THREE.Group();
    const col = c => new THREE.Color(c[0], c[1], c[2]);
    // beam patterns as pictures projected by two spotlights
    const tex = (lobes, cut) => { const n = 512, d = new Uint16Array(n * n * 4), tn = Math.tan(HALF); let pk = 0; const a = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n * 2 - 1) * tn, y = ((j + 0.5) / n * 2 - 1) * tn, v = beam(lobes, Math.atan2(y, Math.hypot(1, x)) * 57.2958, Math.atan(x) * 57.2958, cut); a[j * n + i] = v; if (v > pk) pk = v; }
      const h = THREE.DataUtils.toHalfFloat; for (let k = 0; k < n * n; k++) { const v = h(a[k] / pk); d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = v; d[k * 4 + 3] = 15360; }
      const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { t, pk }; };
    this.pat = { low: tex(L.lowBeam, L.lowCut), high: tex(L.highBeam) };
    this.heads = [1, -1].map(s => { const l = new THREE.SpotLight(col(this.warm), 0, 0, HALF, 0.15, 2); l.map = this.pat.low.t; l.userData.s = s; l.shadow.mapSize.set(512, 512); l.shadow.camera.near = 0.05; l.shadow.camera.far = 6000; this.root.add(l, l.target); return l; });
    this.corners = [1, -1].map(s => { const l = new THREE.SpotLight(col(this.warm), 0, 40, 0.62, 1, 2); l.userData.s = s; const [x, y, z] = cfg.corner; l.position.set(s * x, y, z); l.target.position.set(s * (x + 6.5), y - 0.9, z + 6); this.root.add(l, l.target); return l; });
    // the small lamps only light the road (added in roadShader), so they cannot shine through the bodywork
    const colour = { red: RED, amber: AMBER, bulb: this.bulb, warm: this.warm };
    this.small = cfg.small.flatMap(([k, c, x, y, z, d]) => (x ? [1, -1] : [1]).map(q => ({ s: q, k, c: colour[c], p: new V3(q * x, y, z), d })));
    this.uni = { uLp: { value: this.small.map(() => new V3()) }, uLc: { value: this.small.map(() => new V3()) }, uLd: { value: this.small.map(() => new V3()) } };
    // glare spots seen by the eye
    const gc = document.createElement('canvas'); gc.width = gc.height = 128; const g = gc.getContext('2d'), im = g.createImageData(128, 128);
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const r = Math.hypot(i - 63.5, j - 63.5) / 63.5, x = 0.05 * (1 / (r * r + 0.002) - 1), v = r >= 1 ? 0 : x / (1 + x) * (1 - r), k = (j * 128 + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.round(255 * v); }
    g.putImageData(im, 0, 0); this.glareTex = new THREE.CanvasTexture(gc);
    this.zones = {}; this.glares = []; this.mats = {};
    // name, kind of lamp, colour, x, y, z, direction (1 ahead, -1 behind, 0 sideways), lens area
    for (const [n, kind, c, x, y, z, dir, area] of cfg.zones) for (const q of x ? [1, -1] : [1]) {
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glareTex, color: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true })); g.visible = false; scene.add(g);
      this.zones[n + (q > 0 ? 'L' : 'R')] = { kind, s: q, p: new V3(q * x, y, z), dir, c: colour[c], area, mats: [], glare: g };
    }
    this.dash = []; // instrument lighting: [material, brightness by day, by night]
  }

  // axial intensity in candela of each kind of small lamp
  level(kind, s) {
    const o = this.lights.out, L = this.lights.L, l = s > 0, t = l ? o.turnL : o.turnR, w = l ? o.drlL : o.drlR;
    switch (kind) {
      case 'tail': return o.tail * L.tail + o.stop * L.stop;
      case 'stop': return o.stop * L.stop * 0.5;
      case 'stop3': return o.stop3 * L.stop3;
      case 'turn': return t * L.rearTurn;
      case 'turnF': return t * L.frontTurn;
      case 'white': return w * Math.max(o.drl * L.drl, o.park * L.park);
      case 'strip': return t > 0 ? t * L.frontTurn : w * Math.max(o.drl * L.drl, o.park * L.park);
      case 'side': return t * L.side;
      case 'corner': return (l ? o.cornerL : o.cornerR) * 300;
      case 'plate': return o.plate * L.plate;
      default: return o.reverse * L.reverse;
    }
  }

  setNight(on, env) {
    this.renderer.toneMapping = on ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping; refresh(this.scene);
    this.night = on; const u = this.u = on ? UNIT.night : UNIT.day; const { sun, hemi, sky, scene } = env;
    // clear moonlit night: about 0.25 lux from the moon; day: bright sun
    sun.intensity = on ? 0.25 / u : 2.6; sun.color.set(on ? 0xc9d8ff : 0xfff1dc); hemi.intensity = on ? 0.05 / u : 1.5; scene.environmentIntensity = on ? 0.010 : 0.7;
    sky.uniforms.night.value = on ? 1 : 0; scene.fog.color.set(on ? 0x05070b : 0xc3ced3);
    for (const l of [...this.heads, ...this.corners]) l.visible = on; this.env = env; if (!on) for (const c of this.uni.uLc.value) c.set(0, 0, 0);
  }

  update(cam, carUp, dt = 0.016) {
    const o = this.lights.out, L = this.lights.L, night = this.night;
    if (night) { // the eye adapts: dark roads become visible by moonlight a few seconds after the headlights go off
      const to = Math.max(o.low, o.high) > 0.1 ? UNIT.night * Math.max(1, (o.high > o.low ? this.pat.high.pk : this.pat.low.pk) * Math.max(o.low, o.high) / 16000) ** 0.8 : o.reverse > 0.1 ? 1.5 : o.stop > 0.1 ? 0.8 : o.tail > 0.1 ? 0.4 : 0.14; this.u *= (to / this.u) ** (1 - Math.exp(-dt / (to > this.u ? 0.4 : 2.5)));
      const e = this.env; e.sun.intensity = 0.25 / this.u; e.hemi.intensity = 0.05 / this.u; e.scene.environmentIntensity = 0.02 / this.u; e.sky.uniforms.gain.value = UNIT.night / this.u; e.scene.fog.color.setRGB(0.0022 * 2 / this.u, 0.0028 * 2 / this.u, 0.0046 * 2 / this.u);
    }
    const u = this.u, white = night ? 1.5 * u : 20000;
    const useHigh = o.high > o.low, pat = useHigh ? this.pat.high : this.pat.low, lev = Math.max(o.high, o.low);
    for (const l of this.heads) { const p = this.cfg.head(), q = l.userData.s; l.position.set(q * p[0], p[1], p[2]); { const a = this.lights.swivel / 57.3; l.target.position.set(q * p[0] + Math.sin(a) * 10, p[1], p[2] + Math.cos(a) * 10); } this.zones[q > 0 ? 'headL' : 'headR'].p.set(q * p[0], p[1], p[2] + 0.011); l.map = pat.t; l.intensity = lev * pat.pk / u; l.shadow.camera.up.copy(carUp); }
    for (const l of this.corners) l.intensity = (l.userData.s > 0 ? o.cornerL : o.cornerR) * L.corner / u;
    if (night) this.small.forEach((q, i) => { const cd = this.level(q.k, q.s) / u; this.uni.uLc.value[i].set(q.c[0] * cd, q.c[1] * cd, q.c[2] * cd);
      this.root.localToWorld(this.uni.uLp.value[i].copy(q.p)).applyMatrix4(cam.matrixWorldInverse); this.uni.uLd.value[i].set(0, 0, q.d).transformDirection(this.root.matrixWorld).transformDirection(cam.matrixWorldInverse); });
    const cp = cam.position, w = new V3(), d = new V3(), fwd = new V3(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion())), rightV = new V3().crossVectors(fwd, carUp).normalize();
    for (const n in this.zones) {
      const z = this.zones[n], s = z.s, head = z.kind === 'head'; let cd = 0; if (z.kind === 'strip') { const c = (s > 0 ? o.turnL : o.turnR) > 0 ? AMBER : this.bulb; if (z.c !== c) { z.c = c; for (const m of z.mats) m.emissive.setRGB(...c); } }
      this.root.localToWorld(w.copy(z.p)); d.subVectors(cp, w); const dist = Math.max(d.length(), 0.3); d.divideScalar(dist); const face = z.dir ? d.dot(fwd) * z.dir : -s * d.dot(rightV);
      if (z.kind === 'plate') { z.glare.visible = false; for (const m of z.mats) m.emissiveIntensity = o.plate * (night ? 1 : 0.5); continue; } // shines down on the number plate, not at you
      if (head) { const up = Math.asin(clamp(d.dot(carUp), -1, 1)) * 57.3, rt = Math.atan2(d.dot(rightV), Math.max(d.dot(fwd), 1e-3)) * 57.3 + this.lights.swivel; cd = face > 0 ? Math.max(o.low * beam(L.lowBeam, up, rt, L.lowCut), o.high * beam(L.highBeam, up, rt), 25 * lev * face) : 0; }
      else { z.axis = this.level(z.kind, s); cd = z.axis * Math.max(0, face) ** 1.5; }
      // lens brightness: luminance = candela / lens area, relative to what the eye now sees as white
      const lum = (head ? Math.max(cd, 160 * lev) : z.axis) / z.area / white, top = z.c === RED ? 0.75 : z.c === AMBER ? 1.1 : 2.2, e = top * (night ? lum / (lum + 0.8) : Math.min(1, lum));
      for (const m of z.mats) m.emissiveIntensity = m.transparent ? e * 0.8 : e;
      // glare: veiling brightness = 10 x illuminance / angle^2 (Stiles-Holladay), drawn out to where it fades from view
      const E = cd / (dist * dist), th = clamp(Math.sqrt(10 * E / (0.05 * white)), 0, 11), sp = z.glare; sp.visible = th > 0.5 && face > 0.03;
      if (sp.visible) { sp.position.copy(w); sp.scale.setScalar(2 * dist * Math.tan(th / 57.3)); const k = Math.min(1, th / 2); sp.material.color.setRGB(z.c[0] * k, z.c[1] * k, z.c[2] * k); }
    }
    for (const [m, day, dark] of this.dash) m.emissiveIntensity = night ? dark * o.dash * Math.min(2.5, 2 / u) ** 0.3 : day;
  }
}

// Road surfaces send headlight back toward the driver far better than a matt surface would. This adds that
// measured behaviour (retroreflected luminance, cd/m^2 per lux) for the headlamps only.
export function roadShader(sh, L, uni) {
  Object.assign(sh.uniforms, uni); const N = uni.uLp.value.length;
  sh.fragmentShader = `uniform vec3 uLp[${N}]; uniform vec3 uLc[${N}]; uniform vec3 uLd[${N}];\n` + sh.fragmentShader;
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const parts = THREE.ShaderChunk.lights_fragment_begin.split(call); // point, spot, directional
  const src = parts[0] + call + parts[1] + call + `\n{ float rv = max(0., dot(geometryViewDir, directLight.direction)); reflectedLight.directDiffuse += directLight.color * mix(${L.roadRL.toFixed(4)}, ${L.paintRL.toFixed(4)}, paint) * rv * rv; }\n` + parts.slice(2).join(call);
  // tail, brake, signal and reversing lamps: spread-out light, weaker away from straight ahead
  const small = `\nfor (int k = 0; k < ${N}; k ++) { if (uLc[k].r > 0.) { vec3 v = uLp[k] - geometryPosition; float d2 = dot(v, v); vec3 l = v / sqrt(d2); float a = max(0., dot(-l, uLd[k])), g = max(0., dot(geometryNormal, l)); reflectedLight.directDiffuse += uLc[k] * (.85 * a + .15 * smoothstep(0., .4, a)) * g / max(d2, .02) * diffuseColor.rgb * RECIPROCAL_PI; } }\n`;
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', src + small);
}
