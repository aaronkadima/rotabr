# Design file format

A design is one JSON file. Lengths in metres, +Y up, +X to the nose, +Z to the car's right; the origin is the
ground under the middle of the car. `unit` converts to Spline units (50: 1 m = 50 units). The check
(`scripts/check.mjs`) validates everything below.

## Measuring from a side view

On a pure side view (pixels, y down): `tail` and `nose` x, the `ground` y under the tyres.

- `scale = (nose - tail) / length` px per metre; pick `length` from the class of car (city car 3.6 m, coupe 4.2 to
  4.6 m, GT 4.5 to 4.9 m) or from the tyre: a sports tyre is about 0.33 m in radius.
- A pixel point (px, py) is `x = (px - (tail + nose) / 2) / scale`, `height = (ground - py) / scale`.
- Read the tyre radius horizontally (widest dark row), not vertically: the arch's shadow and the floor contact
  both lie about the vertical extent.
- Read each feature line from a luminance column of the reference (one column per station): the top silhouette, the
  belt, the creases (a dark line where a facet turns away from the light, a bright one where it turns up) and the sill.
  Check the scale first on the tyre (its radius must match the design's), then trust these numbers over a judge.
- Widths are not in a side view: take them from the three-quarter views by proportion (a GT is 1.9 to 2.0 m wide,
  the track about 0.8 of the width).

## Fields

| Field | Meaning |
|---|---|
| `name`, `prefix` | the group's name; every object is named `<prefix> <part>` |
| `length`, `crown` | overall length; how much the deck centre rises above its edges (camber), m |
| `body.rows` | stations `[x, half, deck, shoulder, lower, bottom, deckHalf, lowerHalf, bottomHalf]`, x increasing from the tail to the nose |
| `bodyLayout` | section samples: corners `top, deckEdge, shoulder, lower, bottom`; `fillets` (m) round the deck edge and the shoulder crease (`chamfer: true` makes them flat facets instead: a crisp folded edge that catches a highlight line); `counts` samples per segment; `fc` samples per fillet |
| `cabin.rows` | greenhouse stations `[x, top, beltHalf, topHalf]`; `top` is the roof line (side profile); the belt sits on the deck, sunk by `cabinSink` |
| `cabinLayout`, `cabinCrown` | the same for the cabin: corners `top, roofEdge, belt` |
| `axles[]` | `x`, `hub` height, tyre `radius` and `width`, `halfTrack` (hub to centreline), `rimRadius`, optional `spokeWidth` (m, default 0.062), optional `dish` (m: deep-dish rim, polished lip and conical barrel down to spokes set that far in; 0.09 reads at 3/4 views), optional `darkBarrel` (with `dish`: fan-shaped spokes, a dark hub with five lug nuts and a polished centre cap, a near-black step from `faceTo` (default 0.64 of the rim radius) to `lipFrom` (default 0.8), then a polished lip dished into the step and rolled at the edge; the rim back opens so the brake disc shows between the spokes. Measure all three on the reference with a radial luminance profile: the example's wheel has the rim at 0.81 of the tyre radius, the face to 0.64 and the lip from 0.74); `opening`: `arch` (`clearance`) or `spat` (`height` of its lower edge, `clearance`, `corner` radius) |
| `panels` | `step` (m between rows; 0.01 keeps arch edges clean), `gap` (shut-line width), `lip` (return lip depth), `gasketInset`, `archLip`, `capMaterial` (nose and tail faces); `body[]` and `cabin[]` panel lists |
| `lamps[]` | recessed openings on the nose or tail face: `y`, `halfWidth`, `halfHeight` (the black band), `innerHalfHeight` (the opening), `material` of what fills it (a lamp emitter, or `gasket` for an intake or diffuser); optional `glow` (0..1: a halo of the lamp on its housing; with `look.<material>.core` (0..1), a hot near-white centre line, it reads as an LED strip in a dark panel: keep the opening thin, `innerHalfHeight` about 1 cm, in a tall housing), optional `slats` (horizontal bars across it) and `splitter` (`y`, `depth`, `thickness`, `halfWidth`, `inset`: a blade under the nose); `z` and `mirror: true` make a pair at +z and -z (`Rear Vent R`, `Rear Vent L`: two outboard vents, not one full-width slot); `bezel` (`width`, `depth`, optional `material`, default paint) stands a surround of body colour proud of the face round the housing, so the dark band reads recessed under a lip; only an emissive lamp gets a lens (over a vent the clear lens greyed the black). The check fails a lamp or bezel outside its end face (above the deck, wider than the face at its height) |
| `vents`, `louvres`, `handle` | side vent slots (heights on the lower flank; optional `blade` {`h`, `out`}: a body-coloured louvre under each slot, its top edge `out` m proud, so a slot reads as a cut with a lit lip), rear louvres over the canopy, door handles |
| `chin` | optional black blade under an undercut nose (raise `bottom` and `lower` over the last stations for the undercut): side profile `x0`, `x1` (top front corner), `tip`, `top`, `tipY`, `bottom`; `halfWidth` tapering to `frontHalf`; `fins`; `cover` {`x`, `y`, `halfWidth`, `material`}: a panel from the chin up to just under the nose, so the far wheel does not show through the undercut (in `paint` it is the fascia under the light bar); `intake` {`on`: `"chin"` or `"cover"`, `t`: [start, end] along that slope, `inset`, `depth` (m: on the cover, a recessed box: the fascia keeps a band above and below and cheeks at the sides, four dark walls close it), `finWidth`, `material` and `finMaterial` (a `trim` cavity with `paint` fins reads as a grille; black on black reads as a void)}: where the dark intake and its fins (dividers) sit |
| `materials` | `color`, `metalness`, `roughness` (physical), or `emissive: true`, optional `opacity` |
| `rearTray` | `true`: behind a rear spat, a floor between the sills and a bulkhead behind the wheel (object `Rear Undertray`), so the lower rear reads as a closed dark box and not as a blade hanging under the haunch |
| `studio` | floor and background colours, key light intensity and `keyPos`, `shadowRadius`, HDRI name (reflections of the layered materials), `bloom`, `fog` `[near, far]` (fades the floor into the background), editor camera azimuth and elevation, `contactShadow` `[length, width]` (m, a plane under the car that the shader turns into a soft shadow), `playCamera` `{ pos, at }` (m: the finish recipe recreates the `<prefix> Play Camera` there and makes it the Play camera; `at` must be the car's bounding-box centre, `[mid length, roof / 2, 0]`, because Play orbit pivots there: checked), `playControls` (Play-mode orbit: `{ rotate, zoom, pan, autoRotate }`) |
| `drive` | optional: the car drives in Play. `{ topSpeed (m/s, 45), accel (m/s2, 8), brake (12), steerMax (deg, 28: the lock the front arch is checked for), grip (lateral g, 1), squat and roll (deg per g, 0.7 and 1.6, capped by pitchMax 1.2 and rollMax 2), travel (m the body may come down on a wheel; default 80 % of the tightest arch clearance), chase (how fast the camera swings behind, 2.5), volume (0.2), marks { every, reach, size } (m, floor tape marks) }`. The finish recipe then groups each wheel as `<prefix> Hub <tag>` > `<prefix> Spin <tag>` (tags from the axles' initials: `FR`, `RL`...), the rest as `<prefix> Body`, puts the contact shadow in the car's group, adds `<prefix> Floor Marks` and turns Play's own camera controls off; the document adds a Drive button, keyboard driving, a drag-to-orbit camera and a synthesised engine |
| `shaders` | the shader document: `interior` (seat backs with `headrest`, dash, steering `wheel` ring, belt and far walls for the glass's fake interior, metres; `seats` `{ x, zc, halfWidth, hip, recline }` replaces the upright seat boxes with reclined backs, bolsters, headrests, cushions and a console, shaded by face; keep `look.glassSide.seat` well below `through` or they wash out; `wheel.rake` (deg) replaces the flat steering ring with a raked wheel of boxes (rim, spokes, hub, column, binnacle); `look.glassSide.door`, the trim below the belt, must stay clearly lighter than `seat` (0.13 against 0.05), or the wheel and seats vanish against it through the windshield), `look` (below) |

## Shader look

`look.studio` is what the paint and glass reflect: `wallLow` / `wallHigh` (the wall graded upward), `floor` (what
lower, tumbled-under faces reflect), `top` (top softbox strength: what the upper flanks of a tumblehome reflect in
a side view; 2 turns them white, 1 is a highlight), `rim` (horizon line), `rise` (how fast the wall brightens
upward), `strips` (long strip lights as `[R.y, width, strength]` bands: the highlight lines that cross the panels), `topFill` (extra light on up-facing paint, so the bonnet and deck read brighter than the sides; 0.3
washes them out, 0.15 separates them). `paint` and `paintHi` (lifted panels):
`tint`, `diffuse`, `reflect`, `rough` (softens the key light's highlight), `streak` (brushing contrast) and `brush`
(two streak frequencies in cycles per unit: keep them under ~2, higher ones alias into wood grain at viewing
distance). `glassSide`: `tint`, `through` (what shows through above the belt: 0.25 to 0.3 reads as tinted glass,
0.45 as no glass), `seat`, `door`, `headliner`. `shadow`: `half` (m, the footprint), `soft` (m), `strength`.

**PBR paint (opt-in).** `paint.mode: "pbr"` (and on `paintHi`) makes the panels a real metal: a node material with
`metal` (1), `rough` (0.45), `brushRough` (roughness streak, 0.03) and `env` (strength), lit by the scene's lights
and shadows and by its own studio, `look.env`: an HDR equirect baked in the document from `floor` [at the horizon,
straight down], `wall` [horizon, top], `rise`, `top` [strength, |x/y|, |z/y|] (overhead softbox, long along the car),
`key` {`dir`, `cos` (size), `k`}, `strips` [R.y, width, strength] and `blur` (mip levels per unit of roughness). Each
facet then reflects a different part of the studio, which the studio mode cannot do. It needs, in `studio`:
`hdriLighting: false` (the HDRI's scene lighting reaches custom materials as a coloured ambient: a blue preset turned
the tail cyan), a low `key` (0.15 to 0.2: the key's direct highlight blows out the upper flanks) and a `floor` colour
measured against the background at that key (it is not linear: measure, correct, measure). `look.metals`
{recipe material: {`tint`, `rough`, `metal`, `contrast`}} gives the other metal parts (rim lips, spokes, brake discs)
the same studio, since Spline's own metals go dull without the HDRI lighting. `contrast` raises the reflection to a
power: a polished lip needs it (1.8), or the evenly lit studio turns a sharp bright metal into one flat light band
that reads as a whitewall tyre; 3 turned it dark with only an edge highlight. Reference values: the example design's
`shaders.look`; a warm `tint` reads olive, a cool one silver: aim for mid-tones a touch warm (B - R about -2).

Tune these against the reference by numbers: the car's luminance percentiles (10, 50, 90) and the background's,
per view. Fix the background first, then the floor reflection (lower flank), then the top softbox (upper flank).
| `parts` | the recipe order; keep it |

## Panels

A panel is a range on a loft: `x0..x1` along the car and `s0..s1` across it. `s` counts section samples from the
top centre (0) down the right side; negative values mirror to the left side. Write `s` as a feature name with an
optional sign and offset, read as arithmetic: `"deckEdge"`, `"-deckEdge"` (left side), `"roofEdge+1.2"`,
`"-roofEdge+1.5"` (= -roofEdge + 1.5).

- `mirror: true` builds a right and a left copy (`Door R`, `Door L`).
- `slant0` / `slant1` `{ k, h }` makes that x border a line `x = x0 + k * (height - h)`: shut lines that lean (a door's
  rear edge leaning back has a negative `k`).
- Internal borders shrink by `gap / 2` and fold inward by `lip`; set `lip: 0` for trim that should not fold (sills),
  `gap: 0` for a base surface (the canopy), `lift` (m) to float glass over the canopy or to make a raised panel (a
  rear spat pod: 22 mm proud of the quarter panel, its edges folded back by the lip; the shader gives lifted paint
  panels a lighter tint so they read).
- `flat: true` makes a lifted panel a slab: its outer face becomes one vertical plane at its widest point (per column,
  so slanted edges keep their lean) and its return `lip` closes it back into the body (give it 0.1 m or more so the
  return stays hidden inside). A rear haunch pod offset along the normals keeps the flank's slope and reflection and
  does not read; the vertical slab with a top ledge does.
- `bevel` (m, with `lip`) turns the return into a flat chamfer facet with a crisp edge (a split-normal ring): the pod's
  top ledge catches a highlight line instead of a soft cushion.
- `wrap: { x, k, h, t }` (with `flat`) makes the slab one plane for the whole panel, folded along the slanted crease
  `x + k * (height - h)` into a rear facet that turns in by `t` per metre behind it: a pod that wraps round the tail
  corner, as on a wedge GT. Run the panel to the tail (`x0` = the body's first station) and taper the stations behind
  the same crease at the same rate: each width column (`half`, `lowerHalf`, `bottomHalf`) starts turning in where the
  crease crosses its height, with a station 2 cm ahead of that point and straight steps behind it, or the cubic rounds
  the fold over a whole station gap. The check fails a pod that sinks into the body or stands off it by more than
  its lip; behind the crease the lower line may stand out of the shoulder by the crease's slant (`t * k * height`).
  Each row of the panel gets a grid column on the crease, so the fold is one straight line, not a staircase.
- `tailBumper` (top level): `true` paints the tail face black below the top of its lowest lamp band (the diffuser), as
  `blackBelow` does for the nose; `{ height, tone }` sets that line (m) and a tone (0 black .. 1 titanium). A dark
  metal bumper (`tone` 0.45) keeps black vents set into it readable; at 0.3 they vanished into it.
- Glass with `material: "glassSide"` gets the see-through shader (seats and the far side of the car through it);
  `"glass"` stays dark (a rear window seen from behind: through `glassSide` it showed the light studio and read
  milky). Start side panes at `roofEdge+2` and stop the windshield and rear glass inside `roofEdge`, so the roof-edge
  fillet stays black: panes that wrap the roof edge leave no frame and the cabin reads as one clear bubble. Fit each
  pane's ends (`x0`, `x1`, `slant0`, `slant1`) on the cyan outline of the overlay; the gap between two panes is the
  pillar.

A panel spanning the centreline (`-deckEdge .. deckEdge`) is one mesh; side panels are mirrored pairs. Panels that
share a border share the surface there, so a gap is the only thing between them.

## Openings

The section is cut from its lower edge up to the opening's height at each x: an arch follows a circle of
`radius + clearance` around the hub; a spat is flat at `height` with rounded ends. Normals stay those of the
uncut surface, so the cut edge keeps the panel's shading. The tyre must clear an arch at full steering lock
(checked at 28 degrees) and stay at least 8 mm inside the skin under a spat.

## A car that drives (optional `drive` block)

Add `"drive": {}` (fields in design-format) and re-emit: `finish` builds wheel groups (`Hub`, `Spin`) and the body
group, and the document gains a Drive button (WASD or arrows, Space brake, R reset, M mute, Esc stop), a sprung
body with bump stops, an orbit/chase camera and an engine sound. The document is the camera's only driver: leave
`playControls` off. Over the bridge no key can be pressed: set `window.GT_AUTO = { throttle, steer, hand }` from a
temporary script, read the groups back with `findObjectByName`, grab frames, remove the script; then ask the user
to confirm steering, drag orbit and sound.

Adding motion to a vehicle built by hand, or one whose axle turns as a whole (a cart, a carriage, a trailer):

- **Tag every part before modelling**: sprung (rides with the body), unsprung (stays with the axles) or steered.
  One mesh, one tag; regroup by tag. A plate bolted to the body but meshed with an axle part slides on the body.
- **Give each moving group its pivot explicitly**: move the group to the pivot (axle centre, kingpin), then set its
  children back to their local offsets. A whole axle turning on a kingpin is one group, bolts and springs included;
  wheels outside it are rotated about the kingpin in code and take rotation (0, steer, -spin).
- **Measure what the drive reaches**: drag caps the speed below `topSpeed`; read speed, yaw and wheel angle from an
  autopilot run. Measure the frame time parked and moving: they differ (findings, Driving).
