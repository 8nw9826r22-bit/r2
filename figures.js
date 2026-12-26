// Road-test measurements, made the way magazines make them. Used by tests.js.
import { Car, DT, DEG, RPM, clamp, quatToMat } from './physics.js';
export const MPH = 0.44704, G = 9.80665, FT = 0.3048;
const steer = (c, del) => { c.controls.steer = clamp(c.handOf(del) / c.handMax, -1, 1); };
export const straight = c => { const y = Math.atan2(2 * (c.q[0] * c.q[3] + c.q[1] * c.q[2]), 1 - 2 * (c.q[2] ** 2 + c.q[3] ** 2)); const f = Math.min(1, 12 / Math.max(Math.abs(c.speed), 1)); steer(c, clamp(-(y * 2 * f + (c.vel[1] / Math.max(Math.abs(c.speed), 5) - y) * 0.3 * f + c.pos[1] * 0.02 * f * f), -0.1, 0.1)); };

// Standing start. o.rollout: metres travelled before the clock starts (US magazines use one foot). o.launch: launch control, set up as the owner's manual says
export function accelerate(car, o = {}) {
  const c = car.controls, E = car.ecu, r = { t: {}, k: {} }, mph = [30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 150], kmh = [50, 80, 100, 130, 160, 200, 250, 300]; car.reset({ tyres: o.tyres ?? 70 });
  if (o.set) E.set = { ...E.set, ...o.set }; E.select('D'); if (o.launch) { E.use(2); E.manual = true; c.gear = 1; }
  for (let i = 0; i < 4500; i++) { c.brake = 0.7; c.throttle = o.launch && i > 2300 ? 1 : 0; car.step(); } r.rpm = car.rpm; r.lc = E.lc; const x0 = car.pos[0]; c.brake = 0; c.throttle = 1; let t = null, i = 0, k = 0;
  for (let T = 0; T < (o.max || 30); T += DT) { straight(car); car.step(); const x = car.pos[0] - x0; if (t === null) { if (x > (o.rollout ?? 0.02)) t = 0; continue; } t += DT; const v = car.speed; r.peak = Math.max(r.peak || 0, car.tel.acc[0]);
    while (i < mph.length && v >= mph[i] * MPH) r.t[mph[i++]] = t; while (k < kmh.length && v * 3.6 >= kmh[k]) r.k[kmh[k++]] = t; if (!r.quarter && x >= 402.336) { r.quarter = t; r.trap = v / MPH; } if (r.quarter && k >= (o.to || 7)) break; } return r;
}
// Time from one speed to another in a fixed gear, or with the gearbox choosing (gear 0)
export function passing(car, from, to, gear) { const E = car.ecu; car.setSpeed(from - 0.3, gear || 4); E.set.dsc = 1; if (gear) { E.manual = true; car.controls.gear = gear; } for (let i = 0; i < 1500; i++) { car.controls.throttle = clamp(0.1 + (from - 0.3 - car.speed) * 0.4, 0, 0.6); straight(car); car.step(); } let t = 0, on = null; while (car.speed < to && t < 60) { car.controls.throttle = 1; straight(car); car.step(); t += DT; if (on === null && car.speed >= from) on = t; } return { t: t - on, pedal: t }; }
export function topSpeed(car, from = 75) { car.setSpeed(from, 7); car.ecu.set.logic = 2; let last = 0; for (let i = 1; i < 120000; i++) { car.controls.throttle = 1; straight(car); car.step(); if (i % 4000 === 0) { if (Math.abs(car.speed - last) < 0.003) break; last = car.speed; } } return { mph: car.speed / MPH, rpm: car.rpm, gear: car.gear, cut: car.ecu.cmd.cut }; }
// Full emergency stop with the ABS working
export function stop(car, mph, gear = 5) { car.setSpeed(mph * MPH, gear); const x = car.pos[0]; let t = 0, lock = 0, pk = 0; while (car.speed > 0.05 && t < 30) { car.controls.brake = 1; straight(car); car.step(); t += DT; pk = Math.max(pk, -car.tel.acc[0]); if (car.speed > 5 && car.ws.some((w, i) => w * car.T[i].rollingRadius < 0.4 * car.speed)) lock += DT; } const d = car.pos[0] - x; return { d, ft: d / FT, t, g: (mph * MPH) ** 2 / 2 / d / G, lock, pk, disc: Math.max(...car.Tdisc) - 273.15 }; }
// Steady circle, speed rising slowly until the car runs out of grip
export function circle(car, R, gear) {
  let v = 5, int = 0, lead = 0, out = { max: 0, pts: [] }; car.setSpeed(v, gear); const E = car.ecu; E.manual = true; E.set.dsc = 2; E.set.mtc = 0; E.set.chassis = 1; car.controls.gear = gear; const L = car.P.geom.wheelbase;
  for (let i = 0; i < 90000; i++) { v += 0.00025; const e = v - car.speed; int += e * DT; car.controls.throttle = clamp(0.05 + e * 0.8 + int * 0.3, 0, 1); const kap = car.om[2] / Math.max(car.speed, 1); lead += (1 / R - kap) * DT * 1.2; steer(car, Math.atan(L / R) + lead * 8 + (1 / R - kap) * 2); car.step();
    const ay = car.speed * car.om[2] / G, Rm = quatToMat(car.q), roll = Math.asin(clamp(Rm[7], -1, 1)) / DEG; if (i > 3000 && i % 200 === 0 && Math.abs(kap * R - 1) < 0.05) { out.pts.push([ay, car.st / DEG, roll, car.handAngle / DEG]); if (ay > out.max) { out.max = ay; out.cam = car.tel.camber.slice(); out.Fz = car.tel.Fz.map(Math.round); out.use = car.tel.use.slice(); out.T = car.Tsurf.slice(); } } if (e > 2.5 || car.up < 0.8) break; }
  const near = a => out.pts.reduce((b, p) => Math.abs(p[0] - a) < Math.abs(b[0] - a) ? p : b), lo = near(0.15), hi = near(0.5); out.understeer = (hi[1] - lo[1]) / (hi[0] - lo[0]); out.roll = Math.abs((hi[2] - lo[2]) / (hi[0] - lo[0])); out.steerAt = a => near(a)[1]; return out;
}
export function turningCircle(car) { const v = 1.6; car.setSpeed(v, 1); let sum = 0, n = 0; for (let i = 0; i < 24000; i++) { car.controls.throttle = clamp(0.02 + (v - car.speed) * 0.2, 0, 0.4); car.controls.brake = clamp((car.speed - v) * 0.1, 0, 0.1); car.controls.steer = 1; car.step(); if (i > 12000) { sum += car.om[2] / car.speed; n++; } }
  const kap = sum / n, hub = car.tel.hubs[1], R = quatToMat(car.q), d = [hub[0] - car.pos[0], hub[1] - car.pos[1]], x = d[0] * R[0] + d[1] * R[3], y = d[0] * R[1] + d[1] * R[4], be = Math.atan2(-car.vel[0] * R[3] + car.vel[1] * R[0], car.speed); return 2 * (Math.hypot(x + Math.sin(be) / kap / Math.cos(be), 1 / kap - y) + car.T[0].treadWidth / 2); }
// Force needed to keep the car rolling in neutral, newtons
export function roadLoad(car, list) { car.setSpeed((list[0] + 4) * MPH, 0); const out = []; let k = 0, w = 0, tw = 0; while (k < list.length) { straight(car); const v0 = car.speed; car.step(); const v = car.speed / MPH; if (Math.abs(v - list[k]) < 1.5) { w += v0 - car.speed; tw += DT; } if (v < list[k] - 1.5) { out.push(w / tw * car.mass * 1.02); w = tw = 0; k++; } } return out; }
