# BMW M2 CS driving simulator

A physics-based simulator of the 2026 BMW M2 CS (G87) that runs in a browser from static files. There is no build step and no sound.

## Put it on GitHub Pages

1. Unzip the file. Everything is at the top level; keep it that way.
2. On GitHub, create a repository, choose **Add file > Upload files**, drag in all the unzipped files and commit. If you are replacing the older simulator, delete its files first, so nothing from the Beetle or Huayra stays behind.
3. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, then branch **main** and folder **/ (root)**, and save.
4. After a minute or two the address on that page is live. Open it on a computer or an iPhone held sideways.

Opening `index.html` by double-clicking does not work, because browsers block it. To try it at home, run `python3 -m http.server` in the folder and open `http://localhost:8000`.

## First drive

Press **W**. The engine starts, the parking brake lets go and the car pulls away in D. The tyres start at 25 °C and grip less until they warm up. Watch their temperature and pressure on the dashboard (press **V** for the driver's seat).

## Keyboard

| Key | Action |
|---|---|
| W or Up, S or Down | Throttle, brake |
| A, D or Left, Right | Steer. Let go and your hands bring the wheel back to straight |
| H | Parking brake. On the move it brakes all four wheels, as the car's button does |
| F | Start button |
| M | Automatic (D) or sequential (S) |
| E, Q | Paddles in S. In D they move the selector along P R N D |
| 1 to 8, N, R | Choose a gear, neutral, reverse |
| O | M Setup menu: every drive setting |
| U | SETUP, M1, M2 |
| S and W together | Launch control, see below |
| Z, [ and ] | Cruise control on or off, speed down, speed up |
| X | Next page of the control display |
| L, B | Lights (off, side, low, automatic), high beam |
| , and . and J | Left, right, hazard |
| C, G | Day or night; test lanes and hill |
| V, T, P | Camera, readout, data panel |
| Y | Autodrive |
| Drag, right-drag, mouse wheel | Turn, slide and zoom the camera |
| Backspace, K | Back to the middle, key list |

**Phone:** hold it sideways. Throttle and brake are sliding pads. The steering strip works from wherever you touch it.

**Launch control**, as in the owner's manual: DSC OFF, sequential mode, first gear, shift program 3, warm engine. Press **U** until M2, press **M**, hold **S** and **W** together, wait two seconds, let go of **S**. If something is missing, the screen says what.

## Drive settings

The menu has the real car's settings: Engine (EFFICIENT, SPORT, SPORT PLUS), Drivelogic 1 to 3, Chassis, Steering, Brake, DSC (ON, MDM, OFF), M Traction Control 0 to 10 and M Mode (ROAD, SPORT, TRACK). M1 and M2 can be overwritten with your own mix. The names and what each one does come from BMW's manual. **How strongly each acts is an estimate**, because BMW does not publish its software.

Assistance: ABS with brake-force distribution, stability control, M Dynamic Mode, traction control, active M differential, adaptive dampers, brake assist, drive-off assistant, Automatic Hold, cruise control, and forward collision braking for the drums and walls. Not included: lane keeping, blind-spot and parking systems, and following another car, because there are no other cars or lanes to work with yet.

## Dashboard

The instrument cluster, control display and head-up display show what the simulation is doing: speed, engine speed, gear, boost, torque, power, petrol, range, oil and coolant temperature, tyre pressures and temperatures, brake temperatures, g-force and lap time. The yellow and red zones start lower while the oil is cold. The three mirrors show the view behind. The design of the screens is my own, laid out like BMW's.

## Lamps

LED lamps, on and off within a millisecond. Daytime strips dim when the low beam comes on. The strip turns amber on the side you indicate. The beams turn into bends, and a cornering lamp lights the inside at low speed. Brake lamps flash in an emergency stop above 31 mph, then the hazard lights come on. Automatic headlamps follow day and night. Which piece is which lamp was read off the 3D model; brightness follows the UN limits as I recall them, not measurements of this car.

## New in the physics

Kept from before: 1000 steps a second, six-degree-of-freedom body, separate suspension, wheel and tyre for each corner, tyre temperature, turbochargers, bush flex, body twist, ISO 8608 test roads.

Added:

- **Torque converter and planetary gearbox**: it creeps, multiplies torque from rest, locks up, and hands drive from one clutch to the next without a gap.
- **Springy half shafts**, so the drive line winds up and springs back.
- **Front struts and side-view geometry**: anti-dive, anti-lift and anti-squat now come from the suspension.
- **Tyre air**: pressure rises with temperature and changes stiffness and grip.
- **Variable-ratio steering** and speed-dependent assistance.
- **Dampers** that react to body movement.
- **Petrol** is burnt and the car gets lighter. Oil and coolant heat up. Brake pads fade and hot discs glow.
- **Hills and side slopes.**

## How close is it?

`test-report.md` has every result. Compared with published figures:

| | Simulator | Published |
|---|---|---|
| 0-60 mph, launch control, one-foot rollout | 3.3 s | 3.3 s Car and Driver; 3.8 s Edmunds; 3.7 s BMW |
| 0-100 mph | 7.2 s | 7.0 s Car and Driver |
| Quarter mile | 11.2 s at 127 mph | 11.2 to 11.4 s at 126 to 128 mph (three magazines) |
| 70-0, 100-0 mph | 149, 303 ft | 155, 291 ft Car and Driver |
| 60-0 mph | 110 ft | 110 ft Edmunds; under 100 ft MotorTrend, ceramic brakes |
| Skidpad, 300 ft and 200 ft | 1.07, 1.07 g | 1.05 g Car and Driver, 1.07 g Edmunds |
| Top speed | 188.6 mph | 188 mph, limited |

**Read this honestly.** Tyre grip was chosen to match the 0-60, braking and skidpad figures, and turbo response to match in-gear times, so those rows show a good fit, not a prediction. The 0-100 mph and quarter-mile rows are the better test: they follow mostly from BMW's power, gear ratios, weight and drag. The magazines disagree by 15% on 0-60, so no single car could match them all. The Car and Driver figures were read second-hand, not in the original article.

## What is still unrealistic

1. **Tyres.** Michelin publishes no data for the Cup 2. Stiffness and temperature behaviour are estimates. Tyres do not wear.
2. **Suspension.** Spring rates are measured ones for the standard M2; BMW says the CS differs but not by how much. Damper, anti-roll bar and link positions are estimates.
3. **Control software.** Every threshold for DSC, MDM, traction control and the differential is an estimate.
4. **Aerodynamics.** Drag is the standard M2's. Lift is one unsourced figure, split by guess.
5. **Weight.** Only the total and the 53:47 split are published. Centre of gravity height and inertia are estimates.
6. **Steering feel.** A keyboard or phone gives none.
7. **Crashes.** Walls and drums stop the car, but nothing bends.
8. **Not checked by a driver.** Nobody has compared this with a real M2 CS on the road.

`m2cs-data.json` lists every figure with unit, source and status: measured, derived or estimated. More than two thirds are estimates. You can edit a value and reload.

## Joining it to the winter road

The physics is ready for that landscape. `road.js` has a class `Terrain` that accepts any height function:

```js
import { Terrain } from './road.js';
import * as W from './world.js'; // from the winter road demo
const road = new Terrain((x, y) => W.height(-y, -x));
const car = new Car(data, { road, wallHalf: 1e7, obstacles });
```

Axes: the simulator uses x forward, y left, z up; the winter road uses x right, y up, z back. I ran the car round the whole 6.7 km loop this way, without graphics, at about 45 mph. It stayed within 15 cm of its lane line and needed about 3% of one processor core. Still to do when merging: solid trees and barriers (pass them as `obstacles`), potholes with sharp edges, lower grip on verges (`Terrain` takes a `grip` function), the car's lamps in that scene's lighting, and one shared camera.

## Files

- Pages: `index.html`, `style.css`
- Screen: `main.js` (controls, cameras, scenery), `car.js` (takes the 3D model apart), `screens.js` (dashboard), `lamps.js` (how lamps are drawn), `trackview.js` (circuit and its cameras)
- Behaviour: `physics.js`, `electronics.js`, `driver.js`, `autopilot.js`, `road.js`, `lights.js`, `pads.js` (wheels and controllers)
- Data and tests: `m2cs-data.json`, `tests.js`, `figures.js`, `test-report.md`. With Node.js 18 or later, `node tests.js` repeats every test in about three minutes
- Model: `m2cs.glb` (15 MB; GitHub's upload page takes files up to 25 MB)
- Library: `three.module.min.js`, `GLTFLoader.js`, `BufferGeometryUtils.js` (three.js 0.170.0), `three-LICENSE.txt`, `package.json`

## Credits and licence

Car model: "2026 BMW M2 CS" by Ddiaz Design, https://sketchfab.com/3d-models/2026-bmw-m2-cs-c1d48a2fad5146948f9297d38aaf0df9, licensed CC BY-NC-SA 4.0 (http://creativecommons.org/licenses/by-nc-sa/4.0/). The licence requires this credit, does not allow commercial use, and applies to adapted versions too. The file is unchanged; the simulator separates wheels, discs, lamps, mirrors, screens and steering wheel when it loads.

This is a hobby project with no connection to BMW. three.js: MIT licence, see `three-LICENSE.txt`.
