# Test report: 2026 BMW M2 CS

Made by `node tests.js`. 52 pass, 2 more than 5% away from the published figure, 0 fail, 2 without a published figure.
Data file: 51 published or measured values, 41 worked out, 245 estimated.

## Against road tests and BMW

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| Launch control engages with the steps in the manual | holds 2761 rpm against the brakes | engages | - | PASS |  |
| 0-60 mph, launch control | 3.3 s | 3.3 s | -0.0% | PASS | Car and Driver. FITTED: rear tyre grip was chosen for this |
| 0-100 mph | 7.2 s | 7 s | +2.3% | PASS | Car and Driver |
| Quarter mile | 11.2 s | 11.3 s | -0.4% | PASS | Car and Driver |
| Speed at the quarter mile | 126.9 mph | 128 mph | -0.9% | PASS | Car and Driver |
| Quarter mile | 11.2 s | 11.4 s | -1.3% | PASS | Edmunds |
| Speed at the quarter mile | 126.9 mph | 126.1 mph | +0.6% | PASS | Edmunds |
| Quarter mile | 11.2 s | 11.2 s | +0.4% | PASS | MotorTrend |
| Speed at the quarter mile | 126.9 mph | 127.1 mph | -0.2% | PASS | MotorTrend |
| 0-60 mph, launch control | 3.3 s | 3.8 s | -13.2% | MISS | Edmunds. The published tests disagree with each other by 15%, so no car could match both |
| 0-100 km/h, launch control, timed from the first movement | 3.5 s | 3.8 s | -7.1% | MISS | Car and Driver was quicker than this claim, Edmunds was not; BMW does not say how it was timed |
| 0-200 km/h without launch control, DSC on | 11.6 s | 11.7 s | -0.9% | PASS | BMW's claim |
| 80-120 km/h in fifth | 3.2 s | 3.4 s | -4.7% | PASS | BMW's 50 to 75 mph claim; the gear is not stated, fifth assumed |
| 80-120 km/h in fifth | 3.2 s | 3.1 s | +4.5% | PASS | fastestlaps.com, test not named. FITTED: turbo response was chosen for the in-gear times |
| 60-100 km/h in fourth | 2.5 s | 2.5 s | +1.5% | PASS | fastestlaps.com, test not named. FITTED: turbo response was chosen for the in-gear times |
| 80-120 km/h in sixth | 5.9 s | 6.1 s | -3.8% | PASS | fastestlaps.com, test not named. FITTED: turbo response was chosen for the in-gear times |
| 70-0 mph | 149 ft | 155 ft | -3.8% | PASS | Car and Driver. FITTED: front tyre grip was chosen for these stops |
| 100-0 mph | 303 ft | 291 ft | +4.0% | PASS | Car and Driver |
| 60-0 mph | 110 ft | 110 ft | +0.2% | PASS | Edmunds |
| Cornering, 300 ft skidpad | 1.07 g | 1.05 g | +1.6% | PASS | Car and Driver. FITTED: sideways grip was chosen for the skidpads |
| Cornering, 200 ft skidpad | 1.07 g | 1.07 g | -0.1% | PASS | Edmunds |
| Mild understeer that grows towards the limit | 1.5 deg/g at the road wheels between 0.15 and 0.5 g | positive and moderate | - | PASS |  |
| Top speed, held by the limiter | 188.6 mph | 188 mph | +0.3% | PASS | BMW. Reached in gear 7, with the limiter cutting 8% of the power |
| Turning circle | 11.7 m | 11.9 m | -1.4% | PASS | BMW. Steering lock was derived from this |
| Weight on the front wheels, car alone | 53.0 % | 53 % | 0.0% | PASS | Input, checked for consistency |

## Drive modes

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| Full throttle in a second-gear bend | biggest slide: DSC ON 4°, MDM 12°, DSC OFF 90° | ON < MDM < OFF, only OFF spins | - | PASS |  |
| M Traction Control 10, 5, 1, 0: more wheelspin at each step down | 1.5, 3.0, 11.2, 29.6 m/s of wheelspin | rising | - | PASS | Owner's manual: 10 is most support, 0 is none |
| Engine EFFICIENT, SPORT, SPORT PLUS: more drive from the same 40% pedal | 162 N m, 554 N m, 620 N m | rising | - | PASS |  |
| Drivelogic 1, 2, 3: quicker changes, drive never fully lost | 331 ms (least drive 2596 N m), 219 ms (least drive 2467 N m), 158 ms (least drive 2183 N m) | falling | - | PASS |  |
| Chassis COMFORT, SPORT, SPORT PLUS: firmer on a rough road | harsh shaking 0.038, 0.040, 0.045 g, slow body movement 0.052, 0.049, 0.048 g at 40 mph | harshness rises, body movement falls | - | PASS |  |
| Brake COMFORT, SPORT: more braking from the same pedal | 0.65 g, 0.82 g | rising | - | PASS | Manual: SPORT is more sensitive |
| Steering COMFORT, SPORT: more effort | 3.0 N m, 4.2 N m | rising | - | PASS | Manual: SPORT has high steering forces |

## Driver assistance and safety systems

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| ABS: full brake from 67 mph while steering | with ABS no wheel locks, moves 5.2 m aside and stops in 42 m; without, locks for 2.8 s, 0.5 m aside, 49 m | steers while braking | - | PASS |  |
| DSC: double lane change at 49 mph, lifting off | biggest slide 3.5° with DSC, 4.1° without | under control | - | PASS |  |
| Forward collision mitigation: a drum ahead, driver does nothing | 30 km/h: warns at 18 m, gentle braking is enough, stops 3.0 m short; 50 km/h: warns at 27 m, full braking at 5 m, stops 1.0 m short; 80 km/h: warns at 49 m, full braking at 26 m, stops 5.2 m short. Off in TRACK, where it hits | stops short; off in TRACK | - | PASS | Manual: TRACK switches it off |
| Cruise control at 90 km/h over hills up to 8% | within 1.7 km/h, ends when the brake is touched | holds its speed | - | PASS |  |
| Hill start on 25%: drive-off assistant, Automatic Hold | rolls after 2.5 s; with Automatic Hold it stays | holds for about 2 s | - | PASS | Owner's manual |
| Parking brake button held at 56 mph | stops in 30 m on all four wheels without locking | brakes through the ABS unit | - | PASS |  |

## Physics

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| Step size: same 8 s drive at 1000 and 2000 steps a second | ends 0 cm, 0 cm from the run with 4000 | within 50 cm | - | PASS |  |
| Slopes of 5, 12 and 20%: parked, then let go | rolls at 0.34 of 0.49 m/s², rolls at 0.99 of 1.17 m/s², rolls at 1.72 of 1.92 m/s²; parked it moves under 1 mm | g sin(slope) less rolling resistance | - | PASS |  |
| Parked for 60 s, engine idling | moves under 0.1 mm, idles at 720 rpm | no creep or jitter | - | PASS |  |
| Start button | fires in 0.6 s | starts and idles | - | PASS |  |
| Creeps in D without throttle, as a converter does | 5.5 km/h | walking pace | - | PASS |  |
| Turbo lag: light throttle to 1.2 bar at 2200 rpm in fourth | 2.23 s | none | - | NO REF | No figure found |
| Tyre temperature changes grip and pressure | 60-0 mph in 39.3 m at 5 °C and 2.04 bar, 33.8 m at 80 °C and 2.86 bar, 38.2 m at 150 °C | longest when cold or overheated | - | PASS |  |
| Brakes heat up over eight stops from 134 mph | front discs reach 533 °C | hundreds of degrees; pads fade above 480 | - | PASS |  |
| Petrol at a steady 70 mph | 7.7 L/100 km, 30 mpg US | none | - | NO REF | EPA highway 23 mpg is a driving cycle, not a steady speed |
| Hitting the wall at 179 mph stops the car | stops inside the wall | no numerical failure | - | PASS |  |
| Five minutes of random pedals, steering and modes | engine stopped for 0.0 s | no failure, no stall | - | PASS |  |
| All 11 test lanes and the hill at their suggested speed | completed upright, on line | completed | - | PASS |  |

## Lamps

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| Low beam: dark above the cut-off, bright below | toward oncoming eyes (B50L) 77 cd, 50 m ahead, right (50R) 41081 cd, 75 m, right (75R) 37252 cd | limits as recalled from UN R149, class C | - | PASS |  |
| LEDs: daytime lights with the engine on, dimmed when the headlamps come on, all within 5 ms | day 900 cd, with headlamps 60 cd | UN R48 behaviour | - | PASS |  |
| Indicator turns the white strip on that side amber | strip goes out white, flashes amber 90 times a minute | as on the real lamp | - | PASS |  |
| Emergency stop: brake lamps flash | 4.5 flashes a second above 31 mph | about 4 a second (UN R48) | - | PASS |  |
| Adaptive headlamps: the beams turn into a left bend and the left cornering lamp comes on | beams turned 15.0° | turns into the bend | - | PASS | Owner's manual |

## Autodrive

| Test | Simulator | Reference | Error | Result | Source or note |
|---|---|---|---|---|---|
| Two laps on three layouts of drums | drums hit 0, never more than 1.3 m off its line, best lap 205.1 s, top 296 km/h | no contact | - | PASS |  |

## Further results

- Without launch control and with DSC on, from idle: 0-60 mph 4.1 s, 0-100 km/h 4.3 s, quarter mile 12.0 s at 126 mph.
- User-submitted times on fastestlaps.com, whose test is not named: 0-50 km/h 1.7 s (simulator with one-foot rollout 1.4), 0-80 km/h 2.9 s (simulator with one-foot rollout 2.6), 0-100 km/h 3.7 s (simulator with one-foot rollout 3.5), 0-130 km/h 5.2 s (simulator with one-foot rollout 5.0), 0-160 km/h 7.1 s (simulator with one-foot rollout 7.1), 0-200 km/h 10.7 s (simulator with one-foot rollout 10.8), 0-250 km/h 18.3 s (simulator with one-foot rollout 18.2).
- Body roll 2.9 deg per g. Outside front wheel at the limit leans 0.0 deg from the road, inside front -2.1.
- Peak upward acceleration on each lane: Road class A (very good) 0.08 g; Road class B (good) 0.12 g; Road class C (average) 0.19 g; Road class D (poor) 0.28 g; Speed humps 0.35 g; Washboard, both wheels 0.23 g; Washboard, left and right opposed 0.04 g; Potholes 0.49 g; Twist blocks 0.11 g; Belgian pavé 0.10 g; Manhole covers 0.06 g; Hill 0.28 g.
