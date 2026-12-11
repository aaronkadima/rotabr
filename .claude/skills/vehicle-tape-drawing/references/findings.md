# Findings: why the rules exist

Each note is a trap met while building the example car (a 4.55 m wedge GT) in Spline through the MCP: what it
looked like, what caused it, and the rule or option that now handles it. Numbers are calibration values.

## The method

The classic tape-drawing method of car design: hard points in metres, a station table along the length, a
shape-preserving cubic between stations, openings cut from the lower edge, then shut lines over a recessed gasket,
recessed lamps, tyres with a sidewall and a rounded shoulder, glazing in a thick surround. The skill adds named
crease samples (so panels are ranges), slanted shut lines, spats, a section cache sized for the sandbox, generated
recipes and an offline check.

## The Spline bridge

- **Loop budget.** `run_code` counts every loop pass in a call and stops at 1,000,000. Rebuilding sections per
  vertex was refused; caching them on a 5 mm grid keeps the heaviest call near 450k, within a millimetre.
- **Recipe size.** The sandbox keeps nothing between calls, so every recipe carries its code. It carries only the
  functions its builders reach and the design keys they read; packing two parts per call sends the library once.
- **Partial rebuilds.** Removing objects by a name prefix catches neighbours (`GT Wheel ` also matches the wheel
  liners). `emit --only` removes exactly the names it rebuilds, with the same builders, then regroups.
- **Material assets.** `color()` on a part linked to a shared asset recolours the asset (one tinted tyre turned all
  four). A recipe reuses an existing asset by name, so a new colour in the design needs `deleteMaterial` first.
- **Read-after-write.** A read in the same call as a write returns the old value; read in the next call.
- **Captures.** A private capture clips everything closer than about 65 units (a tyre looks shredded, a wing
  vanishes): shoot from 150 units or more before calling geometry broken. About 8 captures per task, then refused
  for a while; Play only renders, and its document only boots, when something captures it.
- **Play captures.** `stop()` and `play()` as two calls, then one capture. A capture right after an edit can be
  mid-load (a black cabin while the glass compiles): take a second one. The canvas can change size between runs:
  compare crops framed on the car, not pixel positions.
- **The live document.** Each `edit_html_content` restarts Play. Minimal edits computed from the emitted file keep a
  change to a few lines; equal lengths of the live and emitted documents confirm they match.
- **Play camera.** Its field of view cannot be set from `run_code`; a camera farther away, cropped, gives a flatter
  perspective. Orbit pivots on the camera's view ray at the editor view's distance when the camera was added (3 m
  beside the car until `finish` framed the car first; now within 0.5 cm of its centre).

## Shape

- **Interpolation.** Catmull-Rom tangents bulged the roof 24.5 mm above its stations; the monotone cubic cannot
  overshoot. The check's mutation test swaps them back.
- **Measure with the tyres.** Scale the reference on a tyre radius, then read the luminance columns: body 5 to 8 cm
  too tall made correct wheels look small. When a critic asks for bigger wheels, measure first.
- **A raised pod.** A panel lifted along the normals keeps the flank's slope and its reflection, and does not read.
  A vertical slab (`flat`) with a hidden return reads at once; a `bevel` gives its top a crisp chamfer.
- **Folds in plan.** When the side overlay matches and the rear still reads like a soft tube, the shape is wrong in
  plan: on a wedge GT the pod's slanted rear edge is a crease, and behind it pod and body turn in as one plane
  (about 18 degrees) to a crisp tail corner. `wrap` folds the pod; the stations taper behind the same crease; each
  row gets a grid column on the crease, or the fold renders as a staircase.
- **Undercut nose.** Raising the last stations' lower lines makes the undercut; the far wheel then shows under the
  light bar unless a closing panel (`chin.cover`) seals it. An intake reads as an opening only as a recessed box with
  a dark grey cavity and body-coloured fins; pure black swallows the dividers.
- **A blade under the haunch.** A sill whose bottom line rises behind a spat leaves a skin with nothing behind it;
  `rearTray` closes it into a dark box. Found by tinting the candidates in Play, after a guessed fix changed nothing.

## Glass and cabin

- **Frames make a greenhouse.** Panes that wrap the roof edge leave no frame, and the cabin reads as one clear
  bubble. Start side panes at `roofEdge+2`, keep the windshield and rear glass inside `roofEdge`, fit pane ends on the
  overlay's glass outlines: an opaque roof, pillars and frames appear.
- **See-through glass.** Opaque dark glass is a black block; flat light grey looks empty. A ray-cast fake interior
  (seats, dash, the far door below the belt, the studio above it) reads as real glass at no geometry cost. `through`
  0.40 puts the glass near 71 % of the background, as on the reference; 0.44 reads as no glass.
- **A rear window seen from behind** shows the light studio through the far windows and reads milky; the dark
  `glass` material reads right. Tint the part that is actually bright before tuning its neighbour.
- **Interior contrast.** Upright seat boxes read as a skyline; reclined oriented boxes shaded by face read as seats,
  about 5x darker than `through`. A steering wheel seen through the windshield sits against the door trim: trim 0.13
  against seats 0.05, or it vanishes.

## Wheels

- **Dark face, polished lip.** An all-polished dish reads as a silver disc. A dark barrel and face inside the lip,
  with a near-black ring between them, make a wide lip read as a rim (measured on the reference: lip from 0.74 of the
  rim radius, face to 0.64).
- **Polished is contrast.** A brighter, sharper lip in an evenly lit studio shows one flat tone: a whitewall. A power
  on the reflection (`look.metals.*.contrast`) gives dark reflections and bright streaks: 1.8 for the example, 3 too
  dark.
- **Track.** The spat skin (tyre 8 mm inside) and the 30 mm proud limit bound the track: a flush look comes from the
  body, not wider wheels.

## Lamps and tail

- **An LED bar.** A flat emissive bar reads as red paint. A thin opening (about 1 cm) in a tall dark housing, a hot
  core, a halo plane (`glow`) and bloom 0.4 read as an LED strip.
- **A tail face is bands.** Titanium lip, recessed lamp band, titanium band, dark bumper with outboard vents. A
  `bezel` stands a body-coloured surround proud of the lamp; mirrored lamps make the vent pair; `tailBumper` sets the
  bumper line and tone (0.45: black vents stay readable). Only emissive lamps get a lens: over a vent it greys the
  black. The check fails a lamp or bezel outside its end face.

## Shading and studio

- **Custom materials get no environment reflections**: a metallic one reads black. The paint reflects a studio
  baked into a half-float texture (WebGPU does not filter 32-bit float textures), sampled through its mip chain as
  the material's `envNode`. `lights = false` drops that environment too; tame highlights with the lights.
- **Reflections in a scene** (measured on a hover racer in a desert-to-river track, 2026-12): a custom node
  material (`createCustomMaterial`) gets no environment map, so steel and lacquer showed no reflection at all. The
  fix draws it in the emissive: the reflected view vector feeds the scene's own sky function above the horizon, a
  ground colour (the current biome) below, a soft band at the horizon; roughness blurs it toward the hemisphere
  average; Schlick Fresnel weights it; a GGX sun glint in the sun colour, capped, adds the highlight. Metallic paint
  is a clearcoat whose F0 is tinted by the paint colour (tint share ~0.6, gain ~1.8), masked off where the paint's
  chroma is low (chips, bare metal, rust) and where dirt lies. Steel bands then mirrored the sky (blue over the
  river), the paint got a sheen. Shipped as variants R0 (the previous build exactly) to R3 for A/B in Play; the
  material is built after the sky and biome block, whose uniforms it reads. Its lab hook first failed: `getTexture`
  on a part whose original material was replaced returns nothing, so the first build keeps the texture handle.
- **The HDRI's scene lighting reaches custom materials** as a coloured ambient (a tail turned cyan), though its
  reflections do not: `studio.hdriLighting: false`, and `look.metals` for Spline's own metal parts, which go dull
  without it. Found by swapping the suspect material between frames of one Play run, after three guesses.
- **White upper flanks** are a highlight, not exposure: the half vector between an overhead key and a side camera
  lies close to the tumblehome normal. A low key (about 0.15), a top softbox at 1.0, steeper upper flanks.
- **Floor against background** is not linear in the key light (fog, tone mapping): measure, correct, measure.
- **Brushing.** Streak noise above the pixel rate aliases into wood grain: 0.5 and 1.5 cycles per unit read as
  brushed metal. Streaks keyed on `z` for up-facing normals and `y` for side-facing ones run along the car.
- **Tune by numbers.** Luminance percentiles of car and background against the reference per view give each
  studio value in one step; eyeballing swings between flat and harsh.
- **Grounding.** The key light's shadow alone leaves the car floating; a soft contact-shadow plane grounds it.
- **Car space.** Shaders that read world positions leave the interior, lamp cores and shadow behind a moving car.
  The meshes are baked in car coordinates, so `positionLocal` is car space; only the glass rays need the car's pose.

## Driving

- **Grip.** Without a lateral grip limit the bicycle model turns 190 degrees in 1.5 s (6 g); `drive.grip` 1 g.
- **Suspension.** A body pitching about its centre put a tyre through the bonnet (3.6 degrees is 8 cm at the axle
  for a 2.5 cm arch gap). Bump stops lift the body by whatever exceeds each wheel's travel (80 % of the tightest
  clearance); pitch and roll are capped (1.2 and 2 degrees). Check animated parts against the static clearances.
- **Chase camera.** Easing the camera's world position lets a fast car catch it up and leave the frame; easing the
  orbit offset around the car keeps the framing. At speed, pull the camera back, not in: a chase camera that came
  closer and lower at speed let a 10 m vehicle cover the frame (rest 21 m behind and 3.6 m up, full speed 24 m
  behind and 3.4 m up, 2 m to the side for a three-quarter read worked). Lines, shake and parallax sell the speed.
- **Verification.** No key can be pressed over the bridge: an autopilot hook (`window.GT_AUTO`) drives it, the groups
  are read back, and a person confirms keys, drag orbit and sound. A frame taken the instant the car stops shows the
  camera still easing: measure, or wait 0.8 s.
- **Sprung, unsprung, steered.** A drive pass on a vehicle that was modelled as one still object found six parts
  in the wrong group: corner plates and side steps that stayed with the axle while the body bounced, a hand lever
  split from its seat, bolts that did not turn with their axle. Each was a mesh that mixed two roles, or a part
  filed by where it sits, not by what it is bolted to. Tag at the parts list; never mix two tags in one mesh.
- **Pivots.** A group made by grouping a selection has its pivot wherever the bridge puts it. Move the group to
  the pivot, then give its children their local offsets back, and read both in the next call.
- **A whole axle on a kingpin.** One group for the axle and what turns with it; the wheels keep their own groups
  (they also spin), are rotated about the kingpin in code, and take rotation (0, steer, -spin): with Spline's XYZ
  order the yaw applies after the spin, so the wheel stays a vertical disc.
- **Top speed.** With `drag` 0.25 and an acceleration that tapers with speed, a top speed set to 11 m/s settled at
  7.5. Check the speed an autopilot run reaches, or lower the drag.
- **Moving costs more than parked.** Three shadow-casting point lights carried by the vehicle cost nothing parked
  (16.7 ms) and 1.5 to 3 ms per frame once it moved (18 to 19.5 ms, dropped frames). Updating six more objects per
  frame over the bridge cost nothing measurable. Measure parked and moving separately, change one thing per run.
- **Objects made while driving.** `createObject` took about 0.18 s per object: strips laid behind the wheels one
  at a time fell behind above 7 m/s and left gaps. Make the pool at load, parked out of sight, and only move it.
- **Effects carried by the vehicle** (dirt, thrown particles) are computed in the mesh's own space and driven by
  uniforms written from the drive loop (speed, time, distance, yaw): they turn with a wheel and cost no bridge
  call. A particle system is one mesh of collapsed quads opened toward the camera in `positionNode`.
- **An effect that does not show.** Render its mask in a loud colour at full opacity before changing anything: one
  capture tells "not drawn" from "drawn but too small, too dark or hidden". Two guessed causes were wrong here.
- **Grain along a beam.** A box whose UVs come from world axes carries a directional texture across two of its
  four long faces. Swap the UVs of those faces so v always runs along the longest axis.

## Measuring before judging

Judges (a fresh model call that sees only the images) rank renders well and estimate sizes badly: they moved by a
point between near-identical renders and asked for proportions the overlay disproved. Measured numbers decide
proportions; judges are useful for materials, light and missing details. Give them crops and one question.

## Known limits

- Driving by hand (keys, drag orbit, sound) is confirmed by a person, not by the checks.
- One car class is built from this library; the layouts allow others (city car, pickup), none ships yet.
- Against its reference the example still differs in the wheel face (spokes reach 55 % of the wheel), the windshield
  base (no cowl strip), the interior tone through the glass, a tall rear bumper and a softer nose.

## When it goes wrong

Bulge between stations -> a station row is off (overlay). Tyre through the body -> `halfTrack`/`width` (check). No
dark lines at doors -> gasket missing or `panels.gap` 0. Car reads black -> rule 2. Glass a black block or absent ->
`glassSide` parts missing (re-emit) or `glassSide.through` too dark/bright. Cabin reads as a clear bubble -> panes
wrap the roof edge: start them at `roofEdge+2`, rear glass only between the pillars. Rear reads like a tube ->
`wrap` the haunch pod and taper the stations behind its crease. Fold shows as a staircase -> re-emit (each row gets
a crease column). Vents grey -> a lens over an opening (only emissive lamps get one). Wheel lip a whitewall ->
`contrast` (rule 9). Raised pod does not read -> `flat: true`. Upper flanks white or a cyan tail -> rule 2. Brushing
like wood grain -> lower `brush` frequencies. Car floats -> `contactShadow`. Interior or shadow left behind while
driving -> a shader reads `positionWorld` (use `positionLocal`). Spins on the spot -> lower `drive.grip`. A fitting slides on the
body when it bounces -> it is meshed or grouped with the axles (tags). Slower only while moving -> shadow-casting
point lights. Wood grain or brushing runs across a beam -> its UVs follow world axes, not its length. "Loop budget
exceeded" -> rule 1. Part in the wrong colour after a test -> rule 4. A flap or plate reads as a line, a plank or
a black face from one camera, or the pair of them is not symmetric -> parts kit, flat parts and pairs. A towed sled or
trailer swings when the reference shows it following rigidly -> parts kit, towed body.
