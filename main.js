// Screen, controls and cameras. All car behaviour is in physics.js; this file only reads it.
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
import { Car, DT, clamp, quatToMat } from './physics.js';
import { makeDriver } from './driver.js';
import { Road } from './road.js';
import { Lights } from './lights.js';
import { LampView, roadShader } from './lamps.js';
import { CAR as cfg } from './car.js';
import { MENU, PRESETS } from './electronics.js';
import { PAGES } from './screens.js';
import { Circuit, Pilot } from './autopilot.js';
import { TrackView } from './trackview.js';
import { Pads } from './pads.js';

const $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('m2cs-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('m2cs-' + k, JSON.stringify(v)); } catch { /* storage can be blocked */ } } };
let units = store.get('units', 'mph') === 'km/h' ? 'km/h' : 'mph';
const isTouch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
if (isTouch) { document.body.classList.add('touch'); $('touch').hidden = false; }
const fail = e => { console.error(e); $('load').hidden = false; $('loadText').textContent = 'Could not start: ' + (e.message || e) + '. If you opened the file directly, use GitHub Pages or a local web server instead.'; };

// physics axes (x forward, y left, z up) to three.js axes (x left, y up, z forward)
const V = p => new THREE.Vector3(p[1], p[2], p[0]);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.75 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), HAZE = 0xc3ced3;
scene.fog = new THREE.Fog(HAZE, 500, 5200);
const cam = new THREE.PerspectiveCamera(50, 1, 0.12, 5000);
const HALF = 1500;
let road, lights, lamps;

const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  uniforms: { night: { value: 0 }, gain: { value: 1 } },
  fragmentShader: `uniform float night; uniform float gain; varying vec3 d;
    float rnd(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    void main(){ vec3 n = normalize(d); float h = max(n.y, 0.); vec3 c = mix(vec3(.60,.69,.73), vec3(.16,.33,.52), pow(h,.55));
      if (night > .5) { c = gain * mix(vec3(.0044,.0056,.0092), vec3(.0013,.0019,.0040), pow(h,.4)); vec3 q = n * 230., g = floor(q); float s = rnd(g); if (s > .9965) c += vec3(.75,.8,1.) * smoothstep(.42, .0, length(fract(q) - .5)) * (.15 + 1.1 * rnd(g + 3.)) * smoothstep(.02, .2, h); }
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 12), skyMat); sky.frustumCulled = false; scene.add(sky);
const hemi = new THREE.HemisphereLight(0xdfeaf0, 0x55544e, 1.5); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 }); scene.add(sun, sun.target);

function makeEnv() { // soft surroundings for reflections in the chrome and paint
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: skyMat.vertexShader,
    fragmentShader: 'varying vec3 d; void main(){ float h=normalize(d).y; vec3 c=h>0.?mix(vec3(.85,.9,.93),vec3(.35,.5,.7),pow(h,.6)):mix(vec3(.45),vec3(.12),pow(-h,.5)); gl_FragColor=vec4(c*1.2,1.); }' })));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.02).texture; p.dispose(); return t;
}
scene.environment = makeEnv(); scene.environmentIntensity = 0.7;

function makeGround() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), im = g.createImageData(512, 512); let s = 7;
  for (let i = 0; i < im.data.length; i += 4) { s = (s * 16807) % 2147483647; const r = s / 2147483647, v = 118 + 44 * (r - 0.5) + (r > 0.985 ? 45 : 0) - (r < 0.02 ? 40 : 0); im.data[i] = v; im.data[i + 1] = v; im.data[i + 2] = v * 1.01; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1200, 1200); tx.anisotropy = renderer.capabilities.getMaxAnisotropy(); tx.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: tx, color: 0x9a9b9a, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 }), lens = road.lanes.map(l => l.len.toFixed(1)).join(','), n = road.lanes.length;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n gp = position.xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 gp;\nconst float LEN[${n}] = float[${n}](${lens});\nfloat ln(vec2 p,float s,float w){ vec2 q=abs(fract(p/s-.5)-.5)*s, f=fwidth(p)+1e-4; vec2 a=clamp((w*.5+f*.5-q)/f,0.,1.)*clamp(w/f,0.,1.); return max(a.x,a.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
 float X = -gp.y, Y = gp.x; int li = int(floor((-40. - Y) / 11. + .5)); bool area = X > 60. && X < 300. && Y < -34. && Y > ${(-40 - 11 * n + 5).toFixed(1)};
 if (X > ${road.hill.x0 + 1}. && X < ${road.hill.x0 + road.hill.len - 1}. && abs(Y - ${road.hill.y}.) < ${road.hill.half - 1}.) discard; // the hill is drawn separately
 if (li >= 0 && li < ${n} && abs(Y + 40. + 11. * float(li)) < ${road.half.toFixed(2)} && X > 80. && X < 80. + LEN[li]) discard; // the test lanes are drawn separately
 float paint = area ? 0. : max(ln(gp,10.,.06)*.32, ln(gp,100.,.14)*.8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80,.78,.70), paint);`);
    roadShader(sh, lights.L, lamps.uni);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), m); mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true; scene.add(mesh); return tx;
}
// The suspension test lanes, drawn from the same height function the tyres roll over
function makeLanes(asphalt) {
  const tx = asphalt.clone(); tx.repeat.set(1, 1); tx.needsUpdate = true;
  const mat = (color, sett, hump) => { const m = new THREE.MeshStandardMaterial({ map: tx, color, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lp; varying vec2 vp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vp = lp;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vp;').replace('#include <map_fragment>', `#include <map_fragment>
 float paint = smoothstep(${(road.half - .13).toFixed(2)}, ${(road.half - .12).toFixed(2)}, abs(vp.y)) * .9; ${sett ? `vec2 c = vec2(vp.x / ${sett[1].toFixed(3)}, 0.); float rw = floor(c.x); c.y = (vp.y + mod(rw, 2.) * ${(sett[0] / 2).toFixed(3)} + 50.) / ${sett[0].toFixed(3)}; vec2 e = abs(fract(c) - .5) * 2.; float jn = max(smoothstep(.80, .97, e.x), smoothstep(.86, .98, e.y)); diffuseColor.rgb *= mix(.85 + .5 * fract(sin(dot(floor(c), vec2(12.9, 78.2))) * 43758.5), .28, jn * smoothstep(60., 15., length(vViewPosition)));` : ''}
 ${hump ? hump.map(([c, h, r]) => `{ float s = (vp.x - ${(c - h).toFixed(2)}) / ${r.toFixed(2)}, w = .42 * (1. - s), d = abs(abs(abs(vp.y) - .85) - .45), a = fwidth(vp.y); if (s > 0. && s < 1.) paint = max(paint, .9 * (1. - smoothstep(w * .9 - a, w * .9 + a, d))); }`).join('') : ''}
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80,.78,.70), paint);`); roadShader(sh, lights.L, lamps.uni); }; m.customProgramCacheKey = () => 'lane' + (sett ? 1 : hump ? 2 : 0); return m; };
  const plain = mat(0x8b8c8e), pave = mat(0xa9a39a, road.K.paveSett), H = road.half, hl = road.K.humpLength / 2, ft = road.K.flatTop;
  for (const l of road.lanes) {
    let xs = [], ys = [-H, -H + .12, -H + .24, -H + .35];
    if (l.paint === 'POTHOLES') { const f = []; for (let i = 0; i < 10; i++) { const t = (i % 5) / 4, c = 8 + i * (l.len - 16) / 9, q = (road.K.holeLength[0] + (road.K.holeLength[1] - road.K.holeLength[0]) * t) / 2; f.push(c - q - .031, c - q - .001, c - q + .031, c + q - .031, c + q + .001, c + q + .031); } xs = [0, ...f, l.len]; for (const s of [-1, 1]) for (const d of [-.481, -.45, -.42, .42, .45, .481]) ys.push(s * .75 + d); }
    else if (l.covers) xs = [0, .3, l.len - .3, l.len]; else { const n = Math.round(l.len / l.dx); for (let i = 0; i <= n; i++) xs.push(i / n * l.len); }
    if (!l.covers && l.paint !== 'POTHOLES') for (let i = 1; i < l.ny; i++) ys.push(-H + .35 + (2 * H - .7) * i / l.ny); ys.push(H - .35, H - .24, H - .12, H); ys.sort((a, b) => a - b);
    const pos = [], uv = [], lp = [], idx = [], ny = ys.length;
    for (const x of xs) for (const y of ys) { pos.push(l.y + y, l.covers ? 0 : road.at(l, x, y), l.x0 + x); uv.push(y / 2.5, x / 2.5); lp.push(x, y); }
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ny - 1; j++) { const a = i * ny + j; idx.push(a, a + ny, a + 1, a + 1, a + ny, a + ny + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('lp', new THREE.Float32BufferAttribute(lp, 2)); g.setIndex(idx); g.computeVertexNormals();
    const me = new THREE.Mesh(g, l.pave ? pave : l.humpAt ? mat(0x8b8c8e, null, l.humpAt.map((c, i) => i < 3 ? [c, hl, hl * .85] : [c, ft[0] / 2, ft[1]])) : plain); me.receiveShadow = true; scene.add(me);
    if (l.covers) { const cg = new THREE.CylinderGeometry(road.K.coverDia / 2, road.K.coverDia / 2 + .01, road.K.coverHeight, 40), cm = new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.55, metalness: 0.7 }); for (const [cx, cy] of l.covers) { const d = new THREE.Mesh(cg, cm); d.position.set(l.y + cy, road.K.coverHeight / 2, l.x0 + cx); d.receiveShadow = true; scene.add(d); } }
    // lane name painted on the approach, stretched like real road lettering
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; const words = l.paint.split(' '); const lines = [...(words.length > 1 && l.paint.length > 10 ? words : [l.paint]), `${l.mph} MPH`];
    lines.forEach((t, i) => { c.save(); c.translate(256, 512 * (i + .5) / lines.length); let f = 210; c.font = `700 ${f}px Arial,sans-serif`; const w = c.measureText(t).width; c.scale(Math.min(1, 480 / w), 400 / lines.length / 210 * 1.15); c.fillText(t, 0, 0); c.restore(); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const dm = new THREE.MeshStandardMaterial({ map: t, color: 0xdcd8c8, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false }); dm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float paint = 1.;'); roadShader(sh, lights.L, lamps.uni); };
    const q = new THREE.BufferGeometry(), x0 = l.x0 - 12, x1 = l.x0 - 3; q.setAttribute('position', new THREE.Float32BufferAttribute([l.y + 1.6, .004, x0, l.y - 1.6, .004, x0, l.y - 1.6, .004, x1, l.y + 1.6, .004, x1], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setIndex([0, 2, 1, 0, 3, 2]); q.computeVertexNormals(); const qm = new THREE.Mesh(q, dm); qm.receiveShadow = true; scene.add(qm);
  }
}
// The hill, drawn from the same heights the car drives on, with a 10 m grid so its shape can be read
function makeHill(asphalt) {
  const H = road.hill, st = 2, nx = H.len / st, ny = 2 * H.half / st, pos = [], uv = [], idx = [], tx = asphalt.clone(); tx.repeat.set(1, 1); tx.needsUpdate = true; for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const u = i * st, w = j * st - H.half; pos.push(H.y + w, H.height(u, w), H.x0 + u); uv.push(w / 2.5, u / 2.5); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j; idx.push(a, a + ny + 1, a + 1, a + 1, a + ny + 1, a + ny + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ map: tx, color: 0x8b8c8a, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 hp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n hp = position.xz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 hp;').replace('#include <map_fragment>', `#include <map_fragment>\n vec2 q = abs(fract(hp / 10. - .5) - .5) * 10., f = fwidth(hp) + 1e-4; vec2 a = clamp((.05 + f * .5 - q) / f, 0., 1.) * clamp(.1 / f, 0., 1.); float road = abs(hp.x - (${H.y}.)), w = fwidth(hp.x); float paint = max(max(a.x, a.y) * .45, (1. - smoothstep(.07, .07 + w, abs(road - 5.))) * .9);  paint = max(paint, (1. - smoothstep(.06, .06 + w, road)) * step(.5, fract(hp.y / 9.)) * .9); diffuseColor.rgb = mix(diffuseColor.rgb * (road < 5.1 ? .82 : 1.), vec3(.80,.78,.70), paint);`); roadShader(sh, lights.L, lamps.uni); }; m.customProgramCacheKey = () => 'hill';
  const me = new THREE.Mesh(g, m); me.receiveShadow = true; scene.add(me);
}
function makeWalls() { // solid walls; numbered boards every 100 m, on the walls only
  const H = 11, cell = 256, cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d');
  g.fillStyle = '#f3efe4'; g.fillRect(0, 0, 2048, 1024); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b2022';
  for (let i = 0; i < 31; i++) { const x = (i % 8) * cell, y = Math.floor(i / 8) * cell; g.font = `700 ${i > 9 ? 112 : 136}px "Avenir Next Condensed","Arial Narrow",Arial,sans-serif`; g.fillText(String(i * 100), x + cell / 2, y + cell / 2 + 6, cell - 14); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const names = [['North', 0x3f6f8f, 0], ['East', 0xa8503c, -Math.PI / 2], ['South', 0xb58a2f, Math.PI], ['West', 0x4f7d55, Math.PI / 2]];
  const board = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9 });
  for (const [n, col, rot] of names) {
    const w = new THREE.Group(); w.rotation.y = rot; scene.add(w);
    const body = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 4, H, 2), new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })); body.position.set(0, H / 2, HALF + 1); w.add(body);
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < 31; i++) { // read left to right when facing the wall
      const x = clamp(HALF - i * 100, -HALF + 5, HALF - 5), u = (i % 8) / 8, v = 1 - Math.floor(i / 8) / 4, k = pos.length / 3;
      pos.push(x + 5, 0.5, HALF - 0.25, x - 5, 0.5, HALF - 0.25, x - 5, 10.5, HALF - 0.25, x + 5, 10.5, HALF - 0.25); uv.push(u, v - .25, u + .125, v - .25, u + .125, v, u, v); idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ge.setIndex(idx); ge.computeVertexNormals(); w.add(new THREE.Mesh(ge, board));
  }
}
makeWalls();

// ---------- car model ----------
// Built by cars.js. The body follows the physics body; each wheel follows its own hub.
const carRoot = new THREE.Group(); scene.add(carRoot);
const wheels = [0, 1, 2, 3].map(() => { const g = new THREE.Group(), spin = new THREE.Group(); g.matrixAutoUpdate = false; g.add(spin); scene.add(g); return { g, spin, ang: 0 }; });
let look = null; // { body, handwheel, axis, update }

// ---------- state ----------
let car, auto, mode = 'auto', view = 0, hudOn = true, handbrake = true, holdStart = false, started = false, night = false;
const inp = { t: 0, b: 0, c: 0, h: 1 }, tch = { t: null, b: null, c: null, s: null }, key = {}; let steerT = 0, steerHold = 0, sel = 'D', gearWant = 0;
const START = { x: 5, y: 5, yaw: 0, tyres: 25 }; // tyres start cold, at 25 °C
let pilot = null, circuit = null, track = null, seed = 1, showLine = true, msgNow = '', msgT = 0; const pads = new Pads(), rec = { on: false, rows: [], t: 0 };
const say = (m, t = 4) => { msgNow = m; msgT = t; };

function setMode(m) {
  mode = m; document.body.classList.toggle('auto', m === 'auto'); const E = car.ecu; E.manual = m !== 'auto';
  if (m === 'auto') { if (sel === 'S') sel = 'D'; auto = makeDriver(car); auto.select(sel); } else { gearWant = Math.max(1, car.gear); if (car.gear < 0) gearWant = -1; paddle(gearWant); }
  $('mode').textContent = m === 'auto' ? 'Automatic' : 'Sequential'; $('tMode').textContent = m === 'auto' ? 'Automatic' : 'Sequential'; drawGate(); drawKeys();
}
const RANGE = ['P', 'R', 'N', 'D'];
function choose(q) { if (q === 'P' && Math.abs(car.speed) > 1) { say('P only when the car has stopped', 2.5); return; } if (mode === 'auto') { sel = q; auto.select(q); } else { gearWant = q === 'R' ? -1 : q === 'D' ? 1 : 0; sel = q; car.controls.gear = Math.max(1, gearWant); car.ecu.select(q); } drawGate(); }
function setGear(g) { if (mode === 'auto') choose(g > 0 ? 'D' : g < 0 ? 'R' : 'N'); else paddle(g); drawGate(); }
function paddle(g) { gearWant = g; sel = g > 0 ? 'D' : g < 0 ? 'R' : 'N'; car.controls.gear = Math.max(1, g); car.ecu.select(sel); }
function stepGear(d) { if (mode === 'auto') choose(RANGE[clamp(RANGE.indexOf(sel) + d, 0, 3)]); else setGear(clamp(gearWant + d, -1, car.P.drive.gears.length)); }
function drawGate() {
  const g = $('gate'), items = mode === 'auto' ? RANGE.map(q => [q, q]) : [['−', 'dn'], ['+', 'up'], ['N', 0], ['R', -1]]; g.textContent = '';
  for (const [t, v] of items) { const b = document.createElement('button'); b.textContent = t; if (mode === 'auto' ? sel === t : gearWant === v) b.className = 'on'; tap(b, () => typeof v === 'number' ? setGear(v) : v === 'up' ? stepGear(1) : v === 'dn' ? stepGear(-1) : choose(v)); g.append(b); }
}
function reset(o = {}) { if (pilot) stopPilot(); car.reset({ ...START, running: car.running, ...o }); if (sel === 'P') sel = 'D'; car.wallHit = -9; handbrake = true; steerT = 0; gearWant = 0; inp.t = inp.b = 0; setMode(mode); snap = true; free.on = false; hist.length = 0; }
// Jump to the start of a test lane, far enough back to reach its suggested speed
function goLane(l) { Object.assign(START, { x: l.x0 - 15 - 0.10 * l.mph * l.mph, y: l.y, yaw: 0 }); reset(); Object.assign(START, { x: 5, y: 5, yaw: 0 }); pop(null); }
// ---------- autodrive ----------
function startPilot(newSeed) {
  if (newSeed) { circuit.scatter(++seed); track.obstacles(); car.obstacles = circuit.obstacles; }
  if (mode !== 'auto') setMode('auto'); pilot = new Pilot(circuit, car); car.reset({ ...pilot.start(), running: true, tyres: 60 }); car.hits = 0; handbrake = false; inp.h = 0; inp.t = inp.b = 0; sel = 'D'; auto = makeDriver(car); auto.select('D'); { const E = car.ecu; pilot.keep = { ...E.set }; E.set = { ...E.presets[2], dsc: 1, mtc: 0 }; E.ran = true; drawSetupM(); }
  track.showLine(showLine ? pilot.path : null); if (view < 2) view = 2; snap = true; free.on = false; hist.length = 0; started = true; $('tAuto').classList.add('on'); drawAuto(); drawGate(); say('Autodrive. Touch any pedal, steering or drive key to take over.', 5);
}
function stopPilot(why) { if (!pilot) return; car.ecu.set = pilot.keep; look.screens.lapText = null; pilot = null; drawSetupM(); track.showLine(null); if (view > 1) { view = 0; snap = true; } steerT = car.handAngle / car.handMax; $('tAuto').classList.remove('on'); drawAuto(); msgT = 0; if (why) say(why, 4); }
const VIEWS = ['Chase', 'Driver', 'Track', 'Helicopter', 'Wheel'];
function setView(v) { view = v; snap = true; free.on = false; drawAuto(); }
function drawAuto() {
  const b = $('autod'); b.textContent = ''; const but = (t, on, fn, p = b) => { const e = document.createElement('button'); e.textContent = t; if (on) e.className = 'on'; e.addEventListener('click', fn); p.append(e); return e; }, row = () => { const d = document.createElement('div'); d.className = 'row'; b.append(d); return d; }, p = (t, id) => { const e = document.createElement('p'); e.textContent = t; if (id) e.id = id; b.append(e); };
  p(`A ${(circuit.length / 1000).toFixed(1)} km circuit with ${circuit.obstacles.length} solid drums on it. The car plans its own way round them and drives it as fast as it dares with the same controls you use.`);
  if (!pilot) but('Start autodrive', false, () => { startPilot(false); pop(null); }); else but('Stop and take over', false, () => stopPilot('You have control'));
  but('Move the drums and start again', false, () => { startPilot(true); pop(null); }); but(showLine ? 'Hide the planned line' : 'Show the planned line', false, () => { showLine = !showLine; if (pilot) track.showLine(showLine ? pilot.path : null); drawAuto(); });
  if (pilot) { p('Camera'); const r = row(); VIEWS.forEach((n, i) => but(n, view === i, () => setView(i), r)); p('', 'lapInfo'); }
}
const lapTime = t => t === null ? '–' : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function lapText() { const f = lapTime; look.screens.lapText = [f(pilot.t), f(pilot.last), f(pilot.best)]; return `Lap ${f(pilot.t)}   Last ${f(pilot.last)}   Best ${f(pilot.best)}   Drums hit ${pilot.hits || 0}`; }
function setNight(on) { night = on; lights.lux = on ? 0.25 : 30000; lamps.setNight(on, { sun, hemi, sky: skyMat, scene }); $('tNight').textContent = on ? 'Day' : 'Night'; }
const tap = (el, fn) => el.addEventListener('pointerdown', e => { e.preventDefault(); fn(e); });

// ---------- keyboard ----------
const KEYS = () => [['W or ↑', 'Throttle'], ['S or ↓', 'Brake'], ['A D or ← →', 'Steer. Let go and it returns to straight'], ['H', 'Parking brake on or off'], ['F', 'Start the engine'], ['M', 'Automatic (D) or sequential (S)'],
  ...(mode === 'auto' ? [['E and Q', 'Selector along P R N D'], ['1, N, R', 'Forward, neutral, reverse']] : [['E and Q', 'Paddles: gear up, down'], ['1 to 8', 'Choose a gear'], ['N or 0, R', 'Neutral, reverse']]),
  ['U', 'SETUP, M1, M2'], ['O', 'M Setup menu: every drive setting'], ['S + W', 'Launch control: DSC OFF, sequential, first gear, program 3, hold both, let go of S'], ['Z', 'Cruise control on at this speed, or off'], ['[ and ]', 'Cruise speed down, up'], ['X', 'Next page of the control display'], ['Y', 'Autodrive on or off'], ['V', 'Next camera'], ['Drag', 'Move the camera. It returns by itself'], ['Right-drag', 'Slide the camera sideways or up'], ['Wheel', 'Camera closer or further'], ['T', 'Hide or show the readout'], ['P', 'Data: g meter, wheel loads, slip'], ['Backspace', 'Back to the middle'], ['K', 'This list']];
const KEYS_EXTRA = [['L', 'Lights: off, side, low beam, automatic'], ['B', 'High beam'], [', and .', 'Indicate left, right'], ['J', 'Hazard lights'], ['C', 'Day or night'], ['G', 'Suspension lanes and the hill']];
function drawKeys() { $('keys').innerHTML = '<dl>' + [...KEYS(), ...KEYS_EXTRA].map(([k, d]) => `<dt>${k}</dt><dd>${d}</dd>`).join('') + '</dl><p>' + cfg.credit + '</p>'; }
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !car) return; const k = e.code;
  if (/^(Arrow|Space|Backspace)/.test(k)) e.preventDefault(); if (e.repeat) return; key[k] = true;
  const d = /^(?:Digit|Numpad)([0-8])$/.exec(k); if (d && +d[1] <= car.P.drive.gears.length) setGear(+d[1]);
  ({ KeyE: () => stepGear(1), KeyQ: () => stepGear(-1), KeyN: () => setGear(0), KeyR: () => setGear(-1), KeyM: () => setMode(mode === 'auto' ? 'manual' : 'auto'), KeyV: camera, KeyT: hud, KeyP: panel, KeyK: keys, KeyL: () => { lights.cycle(); drawLights(); }, KeyB: () => { lights.high = !lights.high; drawLights(); }, Comma: () => lights.indicate(1), Period: () => lights.indicate(-1), KeyJ: () => { lights.hazard = !lights.hazard; drawLights(); }, KeyC: () => setNight(!night), KeyG: () => pop('tests'), KeyO: () => pop('cars'), KeyU: () => preset(), KeyZ: () => cruise(), BracketLeft: () => cruise(-1), BracketRight: () => cruise(1), KeyX: () => page(), KeyY: () => pilot ? stopPilot('You have control') : startPilot(false), KeyH: () => { handbrake = !handbrake; }, Backspace: reset }[k] || (() => {}))();
});
addEventListener('keyup', e => { key[e.code] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; holdStart = false; });
function camera() { setView((view + 1) % (pilot ? 5 : 2)); if (pilot) say(VIEWS[view] + ' camera', 1.5); }
function preset(i) { const E = car.ecu; i ??= (E.preset + 1) % 3; if (pilot) { say('Autodrive chooses its own settings', 2); return; } E.use(i); if (i === 2 && E.set.dsc === 2) say('M2: DSC OFF, M Traction Control ' + E.set.mtc, 3); else say(PRESETS[i].name, 1.5); drawSetupM(); }
function cruise(d) { const E = car.ecu, C = E.cruise, k = units === 'mph' ? 0.44704 : 1 / 3.6, big = units === 'mph' ? 5 : 10; if (E.set.view > 0) { say('Cruise control works only in M MODE ROAD', 3); return; } if (d) { if (C.on) C.set = Math.max(30 / 3.6, (Math.round(C.set / k / big) + d) * big * k); return; } if (C.on) { C.on = false; return; } if (car.speed < 30 / 3.6) { say('Cruise control needs at least 20 mph', 3); return; } C.on = true; C.set = Math.round(car.speed / k) * k; }
function page(i) { const S = look.screens; S.page = i ?? (S.page + 1) % PAGES.length; S.t[1] = 9; if (view !== 1) say('Control display: ' + PAGES[S.page], 1.5); drawSetup(); }
function hud() { hudOn = !hudOn; $('hud').hidden = !hudOn; $('tHud').textContent = hudOn ? 'Hide' : 'Show'; }
function panel() { if (!hudOn) hud(); $('panel').hidden = !$('panel').hidden; $('tPanel').classList.toggle('on', !$('panel').hidden); }
const POPS = { cars: 'tCar', keys: 'tKeys', lamps: 'tLamps', tests: 'tTests', autod: 'tAuto', setup: 'tSetup' };
function pop(id) { for (const k in POPS) { const show = k === id && $(k).hidden; $(k).hidden = !show; $(POPS[k]).classList.toggle('on', show); } }
function keys() { pop('keys'); }
function drawLights() {
  const box = $('lamps'); box.textContent = ''; const row = (name, items) => { const d = document.createElement('div'); d.className = 'row'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', name); const s = document.createElement('span'); s.textContent = name; d.append(s); for (const [t, on, fn] of items) { const b = document.createElement('button'); b.textContent = t; if (on) b.className = 'on'; tap(b, () => { fn(); drawLights(); }); d.append(b); } box.append(d); };
  row('Switch', ['Off', 'Side', 'Low', 'Auto'].map((n, i) => [n, lights.knob === i, () => { lights.knob = i; }]));
  row('Beam', [['Low', !lights.high, () => { lights.high = false; }], ['High', lights.high, () => { lights.high = true; }]]);
  row('Signal', [['Left', lights.stalk === 1, () => lights.indicate(1)], ['Hazard', lights.hazard, () => { lights.hazard = !lights.hazard; }], ['Right', lights.stalk === -1, () => lights.indicate(-1)]]);
}
// M Setup: the same choices as in the car
function drawSetupM() {
  const b = $('cars'), E = car.ecu, S = E.set, y = b.scrollTop; b.textContent = ''; const row = (name, items) => { const d = document.createElement('div'); d.className = 'row'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', name); const t = document.createElement('span'); t.textContent = name; d.append(t); for (const [n, on, fn] of items) { const e = document.createElement('button'); e.textContent = n; if (on) e.className = 'on'; e.setAttribute('aria-pressed', !!on); e.addEventListener('click', () => { fn(); drawSetupM(); }); d.append(e); } b.append(d); return d; }, p = t => { const e = document.createElement('p'); e.textContent = t; b.append(e); };
  const set = k => MENU[k].map((n, i) => [n, S[k] === i, () => { if (pilot) { say('Autodrive chooses its own settings', 2); return; } E.change(k, i); }]);
  row('Settings', PRESETS.map((q, i) => [q.name, E.preset === i, () => preset(i)])); row('Engine', set('engine')); row('Drivelogic', set('logic')); row('Chassis', set('chassis')); row('Steering', set('steering')); row('Brake', set('brake')); row('DSC', set('dsc')); row('M Traction', set('mtc')).classList.add('many'); row('M Mode', set('view'));
  row('Store in', [1, 2].map(i => ['M' + i, false, () => { E.store(i); store.set('presets', E.presets); say('Stored in M' + i, 2); }])); row('Auto Hold', [['Off', !E.autoHold, () => { E.autoHold = false; }], ['On', E.autoHold, () => { E.autoHold = true; }]]);
  p('M Traction Control works with DSC OFF: 10 helps most, 0 not at all. Cruise control and collision warning follow M Mode, as in the car: SPORT ends cruise control, TRACK also ends collision braking.'); b.scrollTop = y;
}
function setUnits(u) { units = u; look.screens.units = u; $('unit').textContent = u; store.set('units', u); drawSetup(); }
function drawSetup(note) {
  const b = $('setup'); b.textContent = ''; const p = t => { const e = document.createElement('p'); e.textContent = t; b.append(e); }, but = (t, on, fn) => { const e = document.createElement('button'); e.textContent = t; if (on) e.className = 'on'; e.addEventListener('click', fn); b.append(e); };
  p('Speed in'); but('mph', units === 'mph', () => setUnits('mph')); but('km/h', units === 'km/h', () => setUnits('km/h'));
  p('Control display, in the middle of the dashboard'); PAGES.forEach((n, i) => but(n, look.screens.page === i, () => page(i))); but('Head-up display', look.screens.showHud, () => { look.screens.showHud = !look.screens.showHud; drawSetup(); });
  p('Temperatures'); but('Everything cold, as after a night outside', false, () => { reset({ oil: 12, tyres: 12 }); say('Cold engine, cold tyres. The red line starts lower', 4); }); but('Warm engine and tyres', false, () => { reset({ oil: 95, tyres: 75 }); });
  p('Wheel, pedals or game controller'); p(note || (pads.pad() ? `Connected: ${pads.pad().id.slice(0, 60)}` : 'None seen. Connect one and press any of its buttons. A standard controller then works at once: left stick, triggers, shoulder buttons for gears.'));
  if (pads.step === null) but('Set up a steering wheel', false, () => drawSetup(pads.begin())); else but('Next', true, () => drawSetup(pads.next())); if (pads.map) but('Forget the wheel setup', false, () => { pads.forget(); drawSetup(); });
  p(`Record the drive: 50 readings a second, up to 10 minutes${rec.rows.length ? `. ${(rec.rows.length / 50).toFixed(0)} s held` : ''}`); but(rec.on ? 'Stop recording' : 'Start recording', rec.on, () => { rec.on = !rec.on; if (rec.on) rec.rows = []; drawSetup(); }); if (rec.rows.length && !rec.on) but('Save as CSV', false, saveCsv);
}
const COLS = 'time_s,x_m,y_m,speed_kmh,g_forward,g_left,g_up,yaw_rate_deg_s,rpm,gear,boost_bar,throttle,brake,converter_slip_rpm,handwheel_deg,load_FL_N,load_FR_N,load_RL_N,load_RR_N,slip_FL,slip_FR,slip_RL,slip_RR,angle_FL_deg,angle_FR_deg,angle_RL_deg,angle_RR_deg,travel_FL_mm,travel_FR_mm,travel_RL_mm,travel_RR_mm,tyre_FL_C,tyre_FR_C,tyre_RL_C,tyre_RR_C,brake_FL_C,brake_FR_C,brake_RL_C,brake_RR_C,ABS,TC,ESC';
function record(dt) { if (!rec.on || (rec.t += dt) < 0.02) return; rec.t = 0; const T = car.tel, c = car.controls, e = car.ecu; rec.rows.push([car.time, car.pos[0], car.pos[1], car.speed * 3.6, ...T.acc, car.yawRate * 57.2958, car.rpm, car.gear, T.boost || 0, c.throttle, c.brake, T.clutchSlip * 9.5493, car.handAngle * 57.2958, ...T.Fz, ...T.slip, ...T.alpha, ...T.travel.map(v => v * 1000), ...car.Tsurf, ...car.Tdisc.map(v => v - 273.15), e && e.absOn ? 1 : 0, e && e.tcOn ? 1 : 0, e && e.escOn ? 1 : 0].map(v => +v.toFixed(4)).join()); if (rec.rows.length >= 30000) { rec.on = false; drawSetup(); } }
function saveCsv() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([COLS + '\n' + rec.rows.join('\n')], { type: 'text/csv' })); a.download = 'm2cs-drive.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function drawTests() { const b = $('tests'); b.innerHTML = '<p>Pick a surface. The car is placed back far enough to reach the suggested speed.</p>'; for (const l of [road.hill, ...road.lanes]) { const e = document.createElement('button'); e.innerHTML = `<b>${l.name}</b><i>${l.mph} mph. ${l.info}</i>`; e.addEventListener('click', () => goLane(l)); b.append(e); } }
for (const [id, fn] of [['tMode', () => setMode(mode === 'auto' ? 'manual' : 'auto')], ['tCam', camera], ['tPanel', panel], ['tHud', hud], ['tReset', () => reset()], ['tKeys', keys], ['tCar', () => pop('cars')], ['tLamps', () => pop('lamps')], ['tTests', () => pop('tests')], ['tAuto', () => { drawAuto(); pop('autod'); }], ['tSetup', () => { drawSetup(); pop('setup'); }], ['tNight', () => setNight(!night)]]) { $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); }); }

// ---------- touch ----------
function slider(el, k) {
  const set = e => { const r = el.getBoundingClientRect(); tch[k] = clamp((r.bottom - 14 - e.clientY) / (r.height - 30), 0, 1); }; let id = null;
  el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); set(e); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => { if (e.pointerId === id) { id = null; tch[k] = null; } });
}
slider($('sT'), 't'); slider($('sB'), 'b');
{ // steering strip: slide from where you touch; fine near the middle, full lock at the ends. Letting go frees the wheel.
  const el = $('wheel'); let id = null, x0 = 0, s0 = 0; const inv = s => Math.sign(s) * Math.pow(Math.abs(s), 1 / 1.7), cur = x => Math.sign(x) * Math.pow(Math.abs(x), 1.7);
  el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); x0 = e.clientX; s0 = inv(car.handAngle / car.handMax); tch.s = cur(s0); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) tch.s = cur(clamp(s0 - (e.clientX - x0) / (el.clientWidth * 0.5), -1, 1)); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => { if (e.pointerId === id) { id = null; tch.s = null; } });
}
$('bStart').addEventListener('pointerdown', e => { e.preventDefault(); holdStart = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('bStart').addEventListener(n, () => { holdStart = false; });
tap($('bHand'), () => { handbrake = !handbrake; });
for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(n, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (!e.target.closest('#keys, #tests, #cars, #autod, #setup')) e.preventDefault(); }, { passive: false });

// Turn keys and fingers into pedal positions at human speeds. These are the driver's limbs, not driving aids.
function controls(dt) {
  const c = car.controls, go = (v, to, up, dn) => v + clamp(to - v, -dn * dt, up * dt), K = (...a) => a.some(k => key[k]);
  inp.t = tch.t !== null ? go(inp.t, tch.t, 8, 8) : go(inp.t, K('KeyW', 'ArrowUp') ? 1 : 0, 1.7, 4);
  inp.b = tch.b !== null ? go(inp.b, tch.b, 6, 8) : go(inp.b, K('KeyS', 'ArrowDown') ? 1 : 0, 1.5, 4);
  inp.h = go(inp.h, handbrake ? 1 : 0, 4, 6); const pd = padNow;
  if (pilot) { // the robot has the wheel until you touch something
    if (K('KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight') || tch.t !== null || tch.b !== null || tch.s !== null || (pd && pd.active && (pd.throttle > 0.2 || pd.brake > 0.2))) stopPilot('You have control');
    else { const u = pilot.update(dt); c.hands = true; c.steer = u.steer; steerT = u.steer; inp.t = u.throttle; inp.b = u.brake; c.handbrake = inp.h; c.starter = false; auto.update(u.throttle, u.brake, dt); if (car.wallHit > (pilot.lastHit ?? 0) + 1) pilot.hits = (pilot.hits || 0) + 1; if (car.wallHit > 0) pilot.lastHit = Math.max(pilot.lastHit ?? 0, car.wallHit);
      if (pilot.stuck > 3 || car.up < 0.3) { const i = pilot.i, p0 = pilot; pilot = new Pilot(circuit, car); Object.assign(pilot, { best: p0.best, last: p0.last, lap: p0.lap, hits: p0.hits, keep: p0.keep }); car.reset({ ...pilot.start((i + 6) % circuit.n), running: true, tyres: 60 }); auto = makeDriver(car); auto.select('D'); snap = true; say('It got stuck, so it was put back on the circuit', 4); } return; } }
  if (pd && pd.active) { if (!K('KeyW', 'ArrowUp') && tch.t === null) inp.t = pd.throttle; if (!K('KeyS', 'ArrowDown') && tch.b === null) inp.b = pd.brake; }
  const L = K('KeyA', 'ArrowLeft'), R = K('KeyD', 'ArrowRight');
  if (tch.s !== null) { steerT = go(steerT, tch.s, 2.4, 2.4); c.hands = true; }
  else if (pd && pd.active && L === R) { steerT = pd.wheel ? pd.steer : go(steerT, pd.steer / (1 + Math.abs(car.speed) / 14), 2.0, 2.0); c.hands = true; steerHold = 0; }
  else if (L !== R) { // hands move slowly at first, then faster, and more gently at speed
    if (!steerHold) steerT = car.handAngle / car.handMax; steerHold += dt; const dir = L ? 1 : -1, against = steerT * dir < 0 ? 1.8 : 1;
    const rate = (0.28 + 1.5 * Math.min(1, steerHold / 0.7)) * against / (1 + Math.abs(car.speed) / 9); steerT = clamp(steerT + dir * rate * dt, -1, 1); c.hands = true;
  } else { steerHold = 0; steerT = go(steerT, 0, 1.2, 1.2); c.hands = true; } // hands bring the wheel back to straight
  c.steer = steerT; c.handbrake = inp.h; c.starter = K('KeyF') || holdStart;
  if (inp.t > 0.05 && (sel === 'D' || sel === 'R') && car.running) handbrake = false; // the parking brake lets go by itself when you drive off, as in the car
  c.throttle = inp.t; c.brake = inp.b; if (mode !== 'auto') { if (gearWant > 0) gearWant = c.gear; if (!car.running && !started && inp.t > 0.05) c.starter = true; }
}

// ---------- cameras ----------
// Drag to put the camera anywhere around the car. It stays there for 15 s after the last touch, then glides back over 15 s.
const HOLD = 15, BACK = 15;
let snap = true; const chase = { yaw: 0 };
// a: sideways angle, e: height angle, d: distance, x y z: slid by (metres ahead, left, up), l: how far ahead of the car it looks, m: look up or down
const free = { on: false, t: 0, now: null, goal: null, head: { a: 0, e: 0, f: 0 }, headGoal: { a: 0, e: 0, f: 0 }, down: 0 };
const glide = t => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); }, near = (v, a) => v + 2 * Math.PI * Math.round((a - v) / (2 * Math.PI)); // eases away from rest and into rest
function base() { const c = cfg.chase, d = c.back, h = c.up - 0.6; return { a: Math.PI, e: Math.atan2(h, d), d: Math.hypot(d, h), x: 0, y: 0, z: 0, l: 4, m: c.look - 0.6 }; }
function grab() { if (!free.on) { free.on = true; free.now = base(); free.goal = { ...free.now, l: 0, m: 0 }; free.head = { a: 0, e: 0, f: 0 }; free.headGoal = { a: 0, e: 0, f: 0 }; } else if (free.t > HOLD) { free.goal = { ...free.now, l: 0, m: 0 }; free.headGoal = { ...free.head }; } free.t = 0; }
function orbit(dx, dy) { if (view > 1) return; grab(); if (view) { free.headGoal.a = clamp(free.headGoal.a + dx * 0.004, -2.4, 2.4); free.headGoal.e = clamp(free.headGoal.e + dy * 0.004, -0.9, 0.9); return; } free.goal.a -= dx * 0.006; free.goal.e = clamp(free.goal.e + dy * 0.005, -0.25, 1.54); }
function slide(dx, dy) { if (view > 1) return; grab(); if (view) return; const g = free.goal, k = g.d * 0.0012, sa = Math.sin(g.a), ca = Math.cos(g.a), se = Math.sin(g.e); g.x += (-dx * sa + dy * ca * se * -1) * k; g.y += (dx * ca - dy * sa * se) * k; g.z = clamp(g.z + dy * Math.cos(g.e) * k, -0.5, 30); const r = Math.hypot(g.x, g.y); if (r > 40) { g.x *= 40 / r; g.y *= 40 / r; } }
function zoom(f) { if (view > 1) return; grab(); if (view) free.headGoal.f = clamp(free.headGoal.f + (f - 1) * 45, -32, 25); else free.goal.d = clamp(free.goal.d * f, 1.4, 90); }
{
  const el = $('view'), pts = new Map(); let gap = 0;
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button > 0 || e.shiftKey }); free.down = pts.size; gap = 0; });
  el.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p || !car) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) { if (dx || dy) p.pan ? slide(dx, dy) : orbit(dx, dy); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()], g = Math.hypot(a.x - b.x, a.y - b.y); slide(dx / 2, dy / 2); if (gap > 20 && g > 20) zoom(gap / g); gap = g; } });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => { pts.delete(e.pointerId); free.down = pts.size; gap = 0; });
  el.addEventListener('wheel', e => { e.preventDefault(); if (car) zoom(Math.exp(clamp(e.deltaY, -240, 240) * 0.0012)); }, { passive: false });
}

function place(dt) {
  const R = quatToMat(car.q), T = car.tel, ex = acc; // carry the picture forward by the unused part of a step
  const o = car.pos.map((p, i) => p + car.vel[i] * ex), org = [0, 1, 2].map(i => o[i] - (R[i * 3] * car.cg[0] + R[i * 3 + 1] * car.cg[1] + R[i * 3 + 2] * car.cg[2]));
  carRoot.position.copy(V(org));
  const X = V([R[1], R[4], R[7]]), Y = V([R[2], R[5], R[8]]), Z = V([R[0], R[3], R[6]]); carRoot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  for (let i = 0; i < 4; i++) { const w = wheels[i]; if (!T.hubs[i]) continue;
    const a = V(T.axles[i]).normalize(), up = Math.abs(a.y) > 0.9 ? Y : new THREE.Vector3(0, 1, 0), z = new THREE.Vector3().crossVectors(a, up).normalize(), y = new THREE.Vector3().crossVectors(z, a), h = V(T.hubs[i].map((p, k) => p + car.vel[k] * ex));
    if (z.dot(Z) < 0) { z.negate(); y.negate(); }
    w.g.matrix.makeBasis(a, y, z).setPosition(h); w.ang = (w.ang + car.ws[i] * dt) % (2 * Math.PI); w.spin.rotation.x = w.ang; }
  if (look.handwheel) look.handwheel.quaternion.setFromAxisAngle(look.axis, -car.handAngle);
  look.update(car, lights, dt, view);
  if (free.on) { free.t = free.down ? Math.min(free.t, 0) : free.t + dt; if (free.t >= HOLD + BACK) free.on = false; }
  const s = free.on ? 1 - glide((free.t - HOLD) / BACK) : 0, ease = 1 - Math.exp(-dt * 11);
  const c = V(o); sun.position.copy(c).add(new THREE.Vector3(7, 13, -6)); sun.target.position.copy(c); sky.position.copy(cam.position);
  if (view > 1) track.place(cam, view, car, o, pilot ? pilot.i : 0, dt, snap);
  else if (view === 1) { // driver's eye
    const eye = new THREE.Vector3(...cfg.eye), f = $('view').clientWidth / $('view').clientHeight; cam.fov = f > 1.9 ? 52 : 60; const h = free.head;
    if (free.on) { if (free.t <= HOLD) for (const k in h) h[k] += (free.headGoal[k] - h[k]) * ease; cam.fov = clamp(cam.fov + h.f * s, 18, 90); }
    look.body.updateWorldMatrix(true, false); cam.position.copy(look.body.localToWorld(eye)); cam.quaternion.copy(carRoot.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(cfg.tilt + (free.on ? h.e * s : 0), Math.PI + (free.on ? h.a * s : 0), 0, 'YXZ')));
  } else {
    let yaw = Math.atan2(R[3], R[0]); const v = car.speed, sp = Math.hypot(car.vel[0], car.vel[1]);
    if (sp > 4 && v > 0) { const vy = Math.atan2(car.vel[1], car.vel[0]); yaw += 0.55 * Math.atan2(Math.sin(vy - yaw), Math.cos(vy - yaw)); }
    if (snap) chase.yaw = yaw; chase.yaw += Math.atan2(Math.sin(yaw - chase.yaw), Math.cos(yaw - chase.yaw)) * (1 - Math.exp(-dt * 5));
    const cy = Math.cos(chase.yaw), sy = Math.sin(chase.yaw), lim = HALF - 1; cam.fov = 46;
    const m = cfg.chase.mid, at = [org[0] + R[0] * m, org[1] + R[3] * m], B = base(); let q = B;
    if (free.on) { const n = free.now; if (free.t <= HOLD) for (const k in n) n[k] += (free.goal[k] - n[k]) * ease; q = {}; B.a = near(B.a, n.a); for (const k in B) q[k] = B[k] + (n[k] - B[k]) * s; }
    const base0 = Math.max(0, org[2]) * 1.0; const pt = (f, l, z) => [at[0] + cy * f - sy * l, at[1] + sy * f + cy * l, z], ce = Math.cos(q.e), eyeAt = pt(q.x + q.d * ce * Math.cos(q.a), q.y + q.d * ce * Math.sin(q.a), 0.6 + q.z + q.d * Math.sin(q.e));
    cam.position.copy(V([clamp(eyeAt[0], -lim, lim), clamp(eyeAt[1], -lim, lim), Math.max(eyeAt[2] + base0, 0.14 + road.height(eyeAt[0], eyeAt[1]))])); cam.lookAt(V(pt(q.x + q.l, q.y, 0.6 + base0 + q.z + q.m)));
  }
  snap = false; cam.near = view === 2 || view === 3 ? 1.5 : view === 1 ? 0.05 : 0.12; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); carRoot.updateMatrixWorld(); lamps.update(cam, Y, dt);
}

// ---------- mirrors ----------
let turn = 0; function mirrors() { // one of the three each frame, seen only from the driver's seat
  if (view !== 1) return; const M = look.mirrors[turn = (turn + 1) % 3], sm = renderer.shadowMap.autoUpdate, hid = [carRoot, ...wheels.map(w => w.g), ...Object.values(lamps.zones).map(z => z.glare)], was = hid.map(o => o.visible), lc = lamps.uni.uLc.value.map(v => v.clone()); hid.forEach(o => { o.visible = false; }); lamps.uni.uLc.value.forEach(v => v.set(0, 0, 0));
  const tm = renderer.toneMapping; renderer.shadowMap.autoUpdate = false; M.cam.updateWorldMatrix(true, false); sky.position.setFromMatrixPosition(M.cam.matrixWorld); renderer.setRenderTarget(M.rt); renderer.render(scene, M.cam); renderer.setRenderTarget(null); sky.position.copy(cam.position); sky.updateMatrixWorld(); renderer.shadowMap.autoUpdate = sm; renderer.toneMapping = tm; hid.forEach((o, i) => { o.visible = was[i]; }); lamps.uni.uLc.value.forEach((v, i) => v.copy(lc[i]));
}

// ---------- readout ----------
const W = ['Front left', 'Front right', 'Rear left', 'Rear right']; $('wheels').innerHTML = W.map(n => `<tr><td>${n}</td>${'<td></td>'.repeat(8)}</tr>`).join(''); const cells = [...$('wheels').rows].map(r => [...r.cells].slice(1));
let ht = 0;
function trace() { // suspension movement over the last six seconds, up = compressed
  const c = $('trace'), g = c.getContext('2d'), w = c.width, h = c.height; g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(243,239,228,.25)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); g.lineWidth = 2;
  ['#8fb3c9', '#e2a63b', '#7fb685', '#d9604c'].forEach((col, i) => { g.strokeStyle = col; g.beginPath(); hist.forEach((t, k) => { const x = w - (hist.length - k) * w / 300, y = h / 2 - t[i] / 0.11 * h / 2; k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }); g.lineWidth = 1;
}
const gm = { trail: [], peak: [0, 0, 0, 0] }; // peak: forward, braking, left, right
function gmeter(T) {
  const show = !$('panel').hidden, a = T.acc[0], l = T.acc[1], P = gm.peak; if (car.time < 1) P.fill(0); if (Math.abs(a) < 3 && Math.abs(l) < 3) { P[0] = Math.max(P[0], a); P[1] = Math.max(P[1], -a); P[2] = Math.max(P[2], l); P[3] = Math.max(P[3], -l); } gm.trail.push([l, a]); if (gm.trail.length > 45) gm.trail.shift(); if (!show) return;
  const c = $('gm'), g = c.getContext('2d'), W = c.width, m = W / 2, top = Math.max(1, Math.ceil(Math.max(...P) * 2) / 2), k = (m - 26) / top; g.clearRect(0, 0, W, W); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 17px system-ui,sans-serif';
  for (let r = 0.5; r <= top + 0.01; r += 0.5) { g.strokeStyle = r % 1 ? 'rgba(243,239,228,.16)' : 'rgba(243,239,228,.38)'; g.lineWidth = 1.5; g.beginPath(); g.arc(m, m, r * k, 0, 7); g.stroke(); if (r % 1 === 0 || top < 1.6) { g.fillStyle = 'rgba(243,239,228,.55)'; g.font = '500 13px system-ui,sans-serif'; g.fillText(r.toFixed(1), m + r * k * 0.71 + 9, m + r * k * 0.71 + 7); } } g.strokeStyle = 'rgba(243,239,228,.22)'; g.beginPath(); g.moveTo(26, m); g.lineTo(W - 26, m); g.moveTo(m, 26); g.lineTo(m, W - 26); g.stroke();
  // the dot moves the way your body is pushed: back when accelerating, outward in a bend
  gm.trail.forEach(([x, y], i) => { g.fillStyle = `rgba(226,166,59,${i / 45 * 0.5})`; g.beginPath(); g.arc(m + x * k, m + y * k, 3, 0, 7); g.fill(); }); g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(m + clamp(l, -top, top) * k, m + clamp(a, -top, top) * k, 8, 0, 7); g.fill(); g.fillStyle = '#f3efe4'; g.font = '650 17px system-ui,sans-serif'; g.fillText(P[1].toFixed(2), m, 13); g.fillText(P[0].toFixed(2), m, W - 12); g.fillText(P[3].toFixed(2), 21, m - 12); g.fillText(P[2].toFixed(2), W - 21, m - 12); $('gnow').textContent = `${Math.hypot(a, l).toFixed(2)} g`;
}
function readout(dt) {
  if (isTouch) { $('sT').firstChild.style.height = inp.t * 100 + '%'; $('sB').firstChild.style.height = inp.b * 100 + '%'; $('wheel').firstChild.style.left = 50 - 40 * Math.sign(car.handAngle) * Math.pow(Math.abs(car.handAngle / car.handMax), 1 / 1.7) + '%'; }
  if ((ht += dt) < 0.066) return; ht = 0; const T = car.tel, c = car.controls, E = car.ecu, g = car.gear === 0 ? 'N' : car.gear < 0 ? 'R' : car.gear;
  $('spd').textContent = Math.round(Math.abs(car.speed) * (units === 'mph' ? 2.236936 : 3.6)); $('rpm').textContent = Math.max(0, Math.round(car.rpm / 10) * 10); $('gear').textContent = look.screens.gearText(car);
  $('revbar').firstChild.style.width = clamp(car.rpm / cfg.rev * 100, 0, 100) + '%'; $('revbar').classList.toggle('hot', car.rpm > cfg.red); $('bB').style.width = c.brake * 100 + '%'; $('bT').style.width = c.throttle * 100 + '%'; $('bS').style.left = `calc(${50 - 47 * car.handAngle / car.handMax}% - 2px)`;
  if (pilot) { $('lap').hidden = false; $('lap').textContent = lapText(); } else $('lap').hidden = true; gmeter(T);
  for (const [k, v] of [['abs', E.absOn], ['tc', E.tcOn || E.escOn], ['esc', E.set.dsc === 2], ['mdm', E.set.dsc === 1], ['cc', E.cruise.on], ['hold', E.holdP > 0], ['fcm', E.fcm.state > 0]]) $('k_' + k).classList.toggle('lit', !!v);
  if (!$('panel').hidden) { for (let i = 0; i < 4; i++) [T.Fz[i].toFixed(0), (T.slip[i] * 100).toFixed(1), T.alpha[i].toFixed(1), (T.travel[i] * 1000).toFixed(0), T.camber[i].toFixed(1), Math.round(T.use[i] * 100) + '%', car.Tsurf[i].toFixed(0), (car.Tdisc[i] - 273).toFixed(0)].forEach((t, k) => { cells[i][k].textContent = t; });
    $('gs').textContent = `Sideways ${(Math.abs(T.acc[1])).toFixed(2)} g ${Math.abs(T.acc[1]) < 0.02 ? '' : T.acc[1] > 0 ? 'left' : 'right'}   ${T.acc[0] < 0 ? 'Braking' : 'Forward'} ${Math.abs(T.acc[0]).toFixed(2)} g   Up ${T.acc[2].toFixed(2)} g   Gearbox input ${Math.abs(T.clutchT || 0).toFixed(0)} N m`; $('gs').textContent += `\nBoost ${T.charge.toFixed(2)} bar   Diff lock ${Math.abs(T.lock || 0).toFixed(0)} N m   Dampers ${E.damp.map(d => Math.round(d * 100)).join(' ')} %   Tyres ${car.press.map(p => (p / 1e5).toFixed(2)).join(' ')} bar   Oil ${car.Toil.toFixed(0)} °C`; trace(); }
  for (const k of ['turn', 'high']) $('k_' + k).classList.toggle('lit', !!lights.tell[k]);
  $('bHand').className = handbrake ? 'warn' : ''; let m = '';
  if (!car.running) m = T.cranking ? 'Starting…' : isTouch ? 'Press Throttle to start and drive' : 'Press W to start and drive'; else { started = true; if (sel === 'P' && inp.t > 0.05) m = isTouch ? 'In P: choose D' : 'In P: press 1 for D'; else if (sel === 'N' && inp.t > 0.05) m = isTouch ? 'In neutral: choose D' : 'In neutral: press 1 for D'; else if (E.lc === 1) m = isTouch ? 'Launch control: let go of Brake' : 'Launch control: let go of S'; else if (inp.t > 0.9 && inp.b > 0.3 && Math.abs(car.speed) < 0.3 && E.lcWhy) m = 'Launch control needs ' + E.lcWhy; else if (E.fcm.state > 1) m = 'Collision braking'; }
  if (msgT > 0) { msgT -= 0.066; m = msgNow; } if ($('msg').textContent !== m) $('msg').textContent = m;
}

// ---------- loop ----------
let acc = 0, last = 0;
function size() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
const hist = []; let ha = 0, padNow = null;
function pollPad() { padNow = pads.read(); if (!padNow) return; if (padNow.up) stepGear(1); if (padNow.down) stepGear(-1); if (padNow.camera) camera(); if (padNow.handbrake) handbrake = !handbrake; const e = car.ecu; pads.rumble(e && e.absOn ? 0.5 : Math.max(0, Math.max(...car.tel.use) > 0.99 && Math.abs(car.speed) > 3 ? 0.25 : 0)); }
function advance(dt) { acc += dt; while (acc >= DT) { controls(DT); car.step(DT); lights.update(DT, car); record(DT); acc -= DT; if ((ha += DT) >= 0.02) { ha = 0; hist.push(car.tel.travel.slice()); if (hist.length > 300) hist.shift(); } } }
function frame(t) { const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t; try { pollPad(); advance(dt); place(dt); readout(dt); mirrors(); renderer.render(scene, cam); } catch (e) { fail(e); return; } if (!window.__hold) requestAnimationFrame(frame); }
addEventListener('resize', size); addEventListener('orientationchange', () => setTimeout(size, 250));

try {
  const [data, gltf] = await Promise.all([fetch(cfg.data).then(r => { if (!r.ok) throw new Error(cfg.data + ' ' + r.status); return r.json(); }), new GLTFLoader().loadAsync(cfg.model, e => { if (e.total) $('loadText').textContent = `Loading the ${cfg.short}… ${Math.min(100, Math.round(e.loaded / e.total * 100))}%`; })]);
  road = new Road(data); lights = new Lights(data); lamps = new LampView(scene, renderer, lights, cfg.lamps); const asphalt = makeGround(); makeLanes(asphalt); makeHill(asphalt); circuit = new Circuit(seed); track = new TrackView(scene, circuit, lights, lamps, asphalt);
  car = new Car(data, { wallHalf: HALF, road, obstacles: circuit.obstacles }); car.reset({ ...START, running: false }); look = cfg.build({ gltf, car, lamps, root: carRoot, wheels, touch: isTouch }); look.screens.units = units; $('unit').textContent = units;
  { const P = store.get('presets', null); if (Array.isArray(P) && P.length === 3) P.forEach((q, i) => { if (i) for (const k in MENU) if (Number.isInteger(q[k]) && MENU[k][q[k]]) car.ecu.presets[i][k] = q[k]; }); }
  setMode('auto'); setNight(false); drawLights(); drawTests(); drawSetupM(); drawAuto(); drawSetup(); size(); if (!isTouch) keys(); $('load').hidden = true;
  window.sim = { startPilot, stopPilot, setView, preset, cruise, page, pads, rec, saveCsv, gm, get pilot() { return pilot; }, circuit, track, get view() { return view; }, get car() { return car; }, get auto() { return auto; }, road, lights, lamps, free, orbit, slide, zoom, setNight, goLane, pop, key, tch, setGear, choose, setMode, camera, hud, panel, reset, advance, draw: dt => { place(dt || 0.016); ht = 1; readout(0.1); mirrors(); renderer.render(scene, cam); }, wheels, cam, look, set handbrake(v) { handbrake = v; }, scene, renderer };
  requestAnimationFrame(frame);
} catch (e) { fail(e); }
