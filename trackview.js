// Draws the autodrive circuit, its obstacles and the robot's planned line, and runs the three autodrive cameras.
import * as THREE from './three.module.min.js';
import { roadShader } from './lamps.js';
import { clamp, quatToMat } from './physics.js';
const V = p => new THREE.Vector3(p[1], p[2], p[0]);

export class TrackView {
  constructor(scene, circuit, lights, lamps, asphalt) {
    this.scene = scene; this.c = circuit; const m = new THREE.MeshStandardMaterial({ map: asphalt.clone(), color: 0x74767a, roughness: 0.95, metalness: 0, envMapIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); m.map.repeat.set(1, 1); m.map.needsUpdate = true;
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lp; varying vec2 vp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vp = lp;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vp;').replace('#include <map_fragment>', `#include <map_fragment>
 float w = fwidth(vp.y) + 1e-4, ed = ${(circuit.half - 0.3).toFixed(2)}, a = abs(vp.y); float paint = clamp((a - ed) / w + .5, 0., 1.) * .95;
 float kerb = step(${(circuit.half).toFixed(2)}, a); vec3 kc = mod(floor(vp.x / 2.), 2.) > .5 ? vec3(.62,.05,.04) : vec3(.82); 
 float grid = step(abs(vp.x - 8.), .9) * step(.5, mod(floor(vp.x / .9) + floor(vp.y / .9 + 40.), 2.)); paint = max(paint, grid);
 diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.80,.79,.75), paint), kc, kerb);`); roadShader(sh, lights.L, lamps.uni); }; m.customProgramCacheKey = () => 'circuit';
    const pos = [], uv = [], lp = [], idx = [], n = circuit.n, ys = [-circuit.half - 0.7, 0, circuit.half + 0.7]; // the kerbs are flat paint: the ground stays flat
    for (let i = 0; i <= n; i++) { const p = circuit.at(i), u = circuit.nrm[i % n]; for (const y of ys) { pos.push(p[1] + u[1] * y, 0.004, p[0] + u[0] * y); uv.push((p[1] + u[1] * y) / 2.5, (p[0] + u[0] * y) / 2.5); lp.push(i * 4, y); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('lp', new THREE.Float32BufferAttribute(lp, 2)); g.setIndex(idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    const me = new THREE.Mesh(g, m); me.receiveShadow = true; me.frustumCulled = false; scene.add(me);
    this.group = new THREE.Group(); scene.add(this.group); this.line = null; this.obstacles();
    // trackside cameras, on the outside and inside in turn
    this.posts = []; for (let i = 0; i < n; i += 34) { const p = circuit.mid[i], u = circuit.nrm[i], k = this.posts.length, d = (k % 2 ? -1 : 1) * (12 + (k * 7) % 6); this.posts.push({ i, at: [p[0] + u[0] * d, p[1] + u[1] * d, [1.1, 2.6, 1.6, 5.5][k % 4]] }); }
    this.post = null; this.aim = null; this.fov = 30; this.heli = null;
  }
  obstacles() { // stacks of painted drums
    this.group.clear(); const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64; const g = cv.getContext('2d'); ['#c8321f', '#eeeae0', '#c8321f', '#eeeae0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 16, 8, 16); }); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    const side = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), top = new THREE.MeshStandardMaterial({ color: 0xb32b1b, roughness: 0.6 });
    for (const o of this.c.obstacles) { const m = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r, 1.15, 28), [side, top, top]); m.position.set(o.y, 0.575, o.x); m.castShadow = m.receiveShadow = true; this.group.add(m); }
  }
  // the planned line: green where the robot accelerates, red where it brakes
  showLine(path) {
    if (this.line) { this.scene.remove(this.line); this.line.geometry.dispose(); this.line = null; } if (!path) return; const pos = [], col = [], idx = [], n = path.n;
    for (let i = 0; i <= n; i++) { const k = i % n, p = path.xy[k], h = path.head[k], a = (path.v[(k + 1) % n] ** 2 - path.v[k] ** 2) / 2 / path.ds[k], c = a > 0.3 ? [0.10, 0.75, 0.30] : a < -0.6 ? [0.95, 0.12, 0.06] : [0.95, 0.70, 0.10]; for (const s of [-0.11, 0.11]) { pos.push(p[1] + Math.cos(h) * s, 0.014, p[0] - Math.sin(h) * s); col.push(...c); } }
    for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    this.line = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false })); this.line.frustumCulled = false; this.scene.add(this.line);
  }
  // view: 2 trackside, 3 helicopter, 4 wheel. o = car position now
  place(cam, view, car, o, i, dt, snap) {
    const R = quatToMat(car.q), c = V(o), v = V(car.vel), n = this.c.n;
    if (view === 2) { // a camera operator beside the track: pans with a little lag and zooms to keep the car the same size
      const ahead = q => ((q.i - i) % n + n) % n, d = p => Math.hypot(p.at[0] - o[0], p.at[1] - o[1]); let cur = this.post; const gone = cur && ahead(cur) > n / 2 ? n - ahead(cur) : 0;
      if (!cur || snap || gone > 17 || d(cur) > 260) { let best = null; for (const p of this.posts) { const a = ahead(p); if (a > 9 && a < 60 && (!best || a < ahead(best))) best = p; } cur = this.post = best || this.posts[0]; this.aim = null; }
      const at = V(cur.at), to = c.clone().addScaledVector(v, 0.05); to.y = 0.6; if (!this.aim) { this.aim = to.clone(); this.fov = 0; } this.aim.addScaledVector(v, dt).lerp(to, 1 - Math.exp(-dt * 7)); const D = Math.max(at.distanceTo(to), 4), f = clamp(2 * Math.atan(3.6 / D) * 57.3, 2.6, 58); this.fov = this.fov ? this.fov + (f - this.fov) * (1 - Math.exp(-dt * 5)) : f;
      cam.position.copy(at); cam.fov = this.fov; cam.lookAt(this.aim);
    } else if (view === 3) { // helicopter: follows from above and drifts slowly round the car
      const h = this.heli ||= { a: 2.6, p: null }; h.a += dt * 0.10; const yaw = Math.atan2(R[3], R[0]), r = 24, a = yaw + h.a, to = V([o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, 13 + 3 * Math.sin(h.a * 0.7)]); if (!h.p || snap) h.p = to; h.p.addScaledVector(v, dt).lerp(to, 1 - Math.exp(-dt * 1.6));
      cam.position.copy(h.p); cam.fov = 34; cam.lookAt(c.clone().addScaledVector(v, 0.10).setY(0.4));
    } else { // bolted to the body behind the front wheel, looking forward along the car: shows steering, suspension and the road
      const L = car.P.geom.wheelbase, w = car.P.geom.width / 2, b = (x, y, z) => { const p = [x - car.cg[0], y - car.cg[1], z - car.cg[2]]; return V([0, 1, 2].map(k => o[k] + R[k * 3] * p[0] + R[k * 3 + 1] * p[1] + R[k * 3 + 2] * p[2])); };
      cam.position.copy(b(-L * 0.72, w + 0.62, 0.62)); cam.fov = 58; cam.up.set(R[5], R[8], R[2]); cam.lookAt(b(1.2, w * 0.86, 0.36)); cam.up.set(0, 1, 0);
    }
  }
}
