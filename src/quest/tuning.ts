// Headset-dependent start values for MouthLife VR (docs/vr-sprint-plan.md A1).
// Every value that needs headset verification lives here with its name, unit, safe range, and one-line
// reason. In dev and test builds (`TEST_HOOKS`), `?tune=strokeCm:5,pinchCloseCm:1.8` overrides them in
// place, clamped to their safe range; the shipping build drops all `?tune` parsing.

export interface TuningEntry<K extends string = string> {
  readonly name: K;
  value: number;
  readonly default: number;
  readonly range: readonly [min: number, max: number];
  readonly unit: string;
  readonly reason: string;
}

interface RawSpec {
  readonly default: number;
  readonly range: readonly [number, number];
  readonly unit: string;
  readonly reason: string;
}

function makeEntry<K extends string>(name: K, spec: RawSpec): TuningEntry<K> {
  return {
    name,
    value: spec.default,
    default: spec.default,
    range: spec.range,
    unit: spec.unit,
    reason: spec.reason,
  };
}

function defineTuning<T extends Record<string, RawSpec>>(specs: T): { readonly [K in keyof T & string]: TuningEntry<K> } {
  const out = {} as { [K in keyof T & string]: TuningEntry<K> };
  for (const key of Object.keys(specs) as (keyof T & string)[]) {
    out[key] = makeEntry(key, specs[key]);
  }
  return out;
}

export const TUNING = defineTuning({
  // G2: plaque give (thin, crack, lift, wet) and triplanar cab paint relief
  giveThin: {
    default: 0.35,
    range: [0, 0.8],
    unit: 'share',
    reason: 'Share of plaque density thinned near the cab seat at full brush bite.',
  },
  giveCrackLo: {
    default: 0.15,
    range: [0.02, 0.4],
    unit: 'height',
    reason: 'Lower plaque-film height threshold where micro-cracks begin.',
  },
  giveCrackHi: {
    default: 0.5,
    range: [0.25, 0.9],
    unit: 'height',
    reason: 'Upper plaque-film height threshold where micro-cracks end.',
  },
  giveLiftM: {
    default: 1.2,
    range: [0.2, 3.0],
    unit: 'm',
    reason: 'Radius in metres around the cab seat over which plaque lifts and thins during a bite.',
  },
  giveWetSec: {
    default: 1.0,
    range: [0.1, 2.4],
    unit: 's',
    reason: 'Duration in seconds after a stroke during which freshly cleaned enamel shines wet.',
  },
  cabReliefTileM: {
    default: 0.12,
    range: [0.04, 0.4],
    unit: 'm',
    reason: 'Triplanar repeat size in metres for Tatami cab paint micro-relief.',
  },
  cabReliefGloss: {
    default: 0.35,
    range: [0, 1.0],
    unit: 'strength',
    reason: 'Micro-relief normal perturbation strength on gloss cab paint.',
  },
  cabReliefSatin: {
    default: 0.5,
    range: [0, 1.0],
    unit: 'strength',
    reason: 'Micro-relief normal perturbation strength on satin metal cab parts.',
  },
  cabReliefRubber: {
    default: 0.6,
    range: [0, 1.0],
    unit: 'strength',
    reason: 'Micro-relief normal perturbation strength on rubber cab parts.',
  },
  // G4: Meshy 3D germs, sugar, and colonies (NOTE-models.md §3)
  germModelScale: {
    default: 0.82,
    range: [0.5, 1.2],
    unit: 'scale',
    reason: 'Scale factor on vr_germ (radius 0.55 * 0.82 ≈ 0.45 play radius).',
  },
  germNearFadeGoneM: {
    default: 1.15,
    range: [0.5, 2.0],
    unit: 'm',
    reason: 'Flat distance in metres at which a germ model has shrunk away into the street.',
  },
  germNearFadeWholeM: {
    default: 1.65,
    range: [1.4, 3.5],
    unit: 'm',
    reason: 'Flat distance in metres at which a germ model is whole: the brush pushes germs out to 2.2 m from HYDRA-1, and one that is overrun is still whole while it pops.',
  },
  germDetailInM: {
    default: 5.0,
    range: [2.0, 9.0],
    unit: 'm',
    reason: 'Distance in metres inside which up to 2 nearest germs switch to the 4,000-tri full copy.',
  },
  germDetailOutM: {
    default: 6.0,
    range: [2.5, 10.0],
    unit: 'm',
    reason: 'Hysteresis distance in metres outside which a full germ switches back to the light copy.',
  },
  germFaceYawDeg: {
    default: 35,
    range: [0, 60],
    unit: 'deg',
    reason: 'Maximum yaw toward the player eye so rolling wheel germs show their face.',
  },
  germHeadingRateDegS: {
    default: 240,
    range: [60, 720],
    unit: 'deg/s',
    reason: 'Maximum yaw smoothing rate for germ wheel heading.',
  },
  germMaxSpinRps: {
    default: 1.5,
    range: [0.5, 4.0],
    unit: 'turns/s',
    reason: 'Cap on drawn germ wheel spin to prevent tread flicker.',
  },
  germStunSquash: {
    default: 0.85,
    range: [0.6, 1.0],
    unit: 'ratio',
    reason: 'Vertical squash factor applied before roll when a germ is stunned.',
  },
  germStunLeanDeg: {
    default: 12,
    range: [0, 30],
    unit: 'deg',
    reason: 'Sideways lean angle for stunned germs.',
  },
  germRimStrength: {
    default: 0.35,
    range: [0, 1.0],
    unit: 'strength',
    reason: 'Rim highlight strength on G4 entity models.',
  },
  germBlinkEverySec: {
    default: 3.2,
    range: [1.0, 8.0],
    unit: 's',
    reason: 'Interval between calm one-germ-at-a-time blinks.',
  },
  germBlinkDurSec: {
    default: 0.14,
    range: [0.05, 0.35],
    unit: 's',
    reason: 'Duration of a single germ blink.',
  },
  // H4: ghost glove headset placement (batch-1 QA)
  coachGhostSweepX: {
    default: 0.26,
    range: [0.1, 0.45],
    unit: 'm',
    reason: 'Horizontal cab offset for the sweep ghost glove beside the scrub lever.',
  },
  coachGhostSweepY: {
    default: -0.34,
    range: [-0.55, -0.1],
    unit: 'm',
    reason: 'Vertical cab offset for the sweep ghost glove.',
  },
  coachGhostSweepZ: {
    default: -0.46,
    range: [-0.7, -0.2],
    unit: 'm',
    reason: 'Forward cab offset for the sweep ghost glove.',
  },
  coachGhostDashZ: {
    default: -0.5,
    range: [-0.75, -0.25],
    unit: 'm',
    reason: 'Forward cab offset for the scan/surge ghost glove in front of the dash.',
  },
  // H2: Home in orbit & Reach comfort setting
  homeGlobeRadiusM: {
    default: 0.32,
    range: [0.2, 0.48],
    unit: 'm',
    reason: 'Radius of the selectable Earth globe in Home.',
  },
  homeGlobeDistM: {
    default: 0.65,
    range: [0.45, 0.95],
    unit: 'm',
    reason: 'Normal distance from the viewer to the centre of the Home globe.',
  },
  homePinHitRadiusM: {
    default: 0.035,
    range: [0.02, 0.06],
    unit: 'm',
    reason: 'Ray hit sphere radius around each city pin on the Home globe.',
  },
  reachNearM: {
    default: 0.5,
    range: [0.38, 0.65],
    unit: 'm',
    reason: 'Distance for cards, globe, and crystal when Reach comfort is set to Near.',
  },
  // H3: Prologue enamel crystal
  prologueCrystalDistM: {
    default: 0.55,
    range: [0.38, 0.85],
    unit: 'm',
    reason: 'Distance ahead of the viewer where the prologue enamel crystal floats.',
  },
  prologueCrystalRadiusM: {
    default: 0.075,
    range: [0.04, 0.14],
    unit: 'm',
    reason: 'Half-size (radius) of the floating enamel crystal (~15 cm across).',
  },
  prologueGrabRadiusM: {
    default: 0.08,
    range: [0.04, 0.16],
    unit: 'm',
    reason: 'Hand/controller grab radius around the enamel crystal.',
  },
  prologueSampleSpanM: {
    default: 0.5,
    range: [0.3, 0.8],
    unit: 'm',
    reason: 'Horizontal span of the 5 Mohs hardness samples on Beat 2.',
  },
  // I1: Home trophy shelf
  shelfGrabCm: {
    default: 12,
    range: [6, 22],
    unit: 'cm',
    reason: 'Grip radius around each earned star on the Home trophy shelf.',
  },
  // A7: frame rate request
  targetFrameRateHz: {
    default: 72,
    range: [60, 120],
    unit: 'Hz',
    reason: 'Preferred Quest 3S refresh rate requested via updateTargetFrameRate.',
  },
  // B3: visible pointing rays & hover tick
  leadRayOpacity: {
    default: 0.86,
    range: [0.3, 1.0],
    unit: 'alpha',
    reason: 'Opacity of the leading pointing hand ray on cards and Home.',
  },
  secondaryRayOpacity: {
    default: 0.34,
    range: [0.1, 0.8],
    unit: 'alpha',
    reason: 'Opacity of non-leading pointing hand rays on cards and Home.',
  },
  leadRayWidthM: {
    default: 0.0042,
    range: [0.0015, 0.012],
    unit: 'm',
    reason: 'Ribbon thickness of the leading pointing hand ray in headset metres.',
  },
  secondaryRayWidthM: {
    default: 0.003,
    range: [0.001, 0.01],
    unit: 'm',
    reason: 'Ribbon thickness of non-leading pointing hand rays in headset metres.',
  },
  defaultRayLengthM: {
    default: 1.8,
    range: [0.6, 4.0],
    unit: 'm',
    reason: 'Fallback reach of a pointing ray in headset metres when it misses a surface.',
  },
  hoverTickStrength: {
    default: 0.12,
    range: [0.02, 0.5],
    unit: 'gain',
    reason: 'Haptic actuator strength for the light hover tick when a ray enters a new target.',
  },
  hoverTickDurationMs: {
    default: 16,
    range: [5, 50],
    unit: 'ms',
    reason: 'Haptic actuator pulse duration for the light hover tick on target change.',
  },
  // C2: score-card star reveal cadence (< 3 Hz flash ceiling)
  victoryFirstStarSec: {
    default: 0.18,
    range: [0.05, 0.6],
    unit: 's',
    reason: 'Delay after the Victory score card opens before the first earned star lands.',
  },
  victoryStarStepSec: {
    default: 0.36,
    range: [0.34, 0.8],
    unit: 's',
    reason: 'Interval between earned stars landing on the Victory card (>= 0.34 s stays under 3 Hz).',
  },
  // C3: first-run pause instruction window
  firstRunPauseDelaySec: {
    default: 2.0,
    range: [0.5, 10.0],
    unit: 's',
    reason: 'Active play delay in the first run before showing the dash line explaining how to pause.',
  },
  firstRunPauseHoldSec: {
    default: 6.0,
    range: [2.0, 20.0],
    unit: 's',
    reason: 'Duration for which the first-run pause instruction line stays on the dash.',
  },
  // C4: graphics quality scales
  standardScale: {
    default: 1.0,
    range: [0.8, 1.0],
    unit: 'scale',
    reason: 'WebXR framebuffer scale factor for Standard graphics quality on Quest.',
  },
  highScale: {
    default: 1.2,
    range: [1.0, 1.5],
    unit: 'scale',
    reason: 'WebXR framebuffer scale factor for High graphics quality on stronger devices.',
  },
  // C6: cockpit caption strip placement and base text size
  captionBelowDeg: {
    default: 9.2,
    range: [6.0, 16.0],
    unit: 'deg',
    reason: 'Pitch below horizon for the caption strip: right above the goal needle\'s dial on the cockpit dash.',
  },
  captionTextPx: {
    default: 52,
    range: [46, 68],
    unit: 'px',
    reason: 'Base font size in pixels on the 1024x128 cockpit caption strip.',
  },
  // B4 / D6: seat height adjustment step
  seatHeightStepM: {
    default: 0.05,
    range: [0.01, 0.1],
    unit: 'm',
    reason: 'Step size in metres when cycling the cockpit seat height offset.',
  },
  // D2: tracked hands
  pinchCloseCm: {
    default: 1.5,
    range: [0.5, 3.0],
    unit: 'cm',
    reason: 'Thumb-to-index distance below which a tracked-hand pinch closes.',
  },
  pinchOpenCm: {
    default: 3.0,
    range: [1.8, 6.0],
    unit: 'cm',
    reason: 'Thumb-to-index distance above which a tracked-hand pinch opens.',
  },
  palmToHeadDeg: {
    default: 45,
    range: [15, 75],
    unit: 'deg',
    reason: 'Max palm-to-head angle within which pinches yield to the Quest system gesture.',
  },
  handLostLetGoSec: {
    default: 0.15,
    range: [0.05, 0.5],
    unit: 's',
    reason: 'Grace period before an untracked hand lets go and fades out its glove.',
  },
  grabCloseCm: {
    default: 6,
    range: [3.5, 10],
    unit: 'cm',
    reason: 'Max middle/ring/pinky tip distance to palm centre below which a tracked-hand grab closes.',
  },
  grabOpenCm: {
    default: 8,
    range: [5, 14],
    unit: 'cm',
    reason: 'Max middle/ring/pinky tip distance to palm centre above which a tracked-hand grab opens.',
  },
  oneEuroMinCutoffHz: {
    default: 1.5,
    range: [0.3, 6],
    unit: 'Hz',
    reason: 'One-Euro filter baseline cutoff frequency for steady tracked hand joints.',
  },
  oneEuroBeta: {
    default: 4.0,
    range: [0, 15],
    unit: '1/m',
    reason: 'One-Euro filter speed slope that reduces lag during fast tracked hand movement.',
  },
  // D3: fingertip & controller-tip poke, dash buttons, and reachable cards
  pokeNearM: {
    default: 0.05,
    range: [0.02, 0.12],
    unit: 'm',
    reason: 'Front-side distance within which a poked button lights up as near.',
  },
  pokeReleaseM: {
    default: 0.012,
    range: [0.004, 0.03],
    unit: 'm',
    reason: 'Front-side pull-back distance that releases a pressed poke button.',
  },
  pokeRearmM: {
    default: 0.03,
    range: [0.015, 0.08],
    unit: 'm',
    reason: 'Front-side pull-back distance required to re-arm a poke button after release.',
  },
  pokeControllerTipM: {
    default: 0.08,
    range: [0.03, 0.16],
    unit: 'm',
    reason: 'Forward offset from controller grip pose to the virtual poke tip.',
  },
  cardReachM: {
    default: 0.65,
    range: [0.45, 0.9],
    unit: 'm',
    reason: 'Distance at which overlay cards open within fingertip reach when hands are in use.',
  },
  cardReachLeaveSec: {
    default: 0.45,
    range: [0.1, 1.5],
    unit: 's',
    reason: 'Delay after hand tracking drops before cab overlay cards move back from reach distance.',
  },
  dashButtonY: {
    default: -0.488,
    range: [-0.54, -0.44],
    unit: 'm',
    reason: 'Vertical placement of physical dash buttons in cab metres below the calibrated eye.',
  },
  dashButtonZ: {
    default: -0.31,
    range: [-0.38, -0.27],
    unit: 'm',
    reason: 'Forward depth of physical dash buttons on the cab shelf in metres.',
  },
  dashButtonRadiusM: {
    default: 0.026,
    range: [0.018, 0.036],
    unit: 'm',
    reason: 'Tactile cap radius of each physical dash button in metres (build-time cab geometry).',
  },
  dashButtonOuterX: {
    default: 0.23,
    range: [0.19, 0.28],
    unit: 'm',
    reason: 'Lateral offset of outer dash buttons (Pause/Map) in cab metres (build-time cab geometry).',
  },
  dashButtonInnerX: {
    default: 0.14,
    range: [0.11, 0.17],
    unit: 'm',
    reason: 'Lateral offset of inner dash buttons (Dye/Surge) in cab metres (build-time cab geometry).',
  },
  // D4: virtual stick & lever grab
  stickGrabCm: {
    default: 10,
    range: [4, 25],
    unit: 'cm',
    reason: 'Distance within which closing a grip or grab snaps onto the virtual stick or lever.',
  },
  stickFullTiltCm: {
    default: 6,
    range: [2, 15],
    unit: 'cm',
    reason: 'Hand travel from the grab origin that reaches full virtual stick tilt.',
  },
  stickDeadZoneCm: {
    default: 1,
    range: [0.2, 4],
    unit: 'cm',
    reason: 'Hand travel dead zone around the grab origin before the virtual stick tilts.',
  },
  gripNotchStrength: {
    default: 0.28,
    range: [0.05, 0.8],
    unit: 'gain',
    reason: 'Haptic actuator strength for the virtual stick/lever grab, full-tilt, and release notches.',
  },
  gripNotchMs: {
    default: 22,
    range: [6, 60],
    unit: 'ms',
    reason: 'Haptic actuator pulse duration for virtual stick/lever grab notches.',
  },
  stickFullTiltRearm: {
    default: 0.85,
    range: [0.65, 0.95],
    unit: 'norm',
    reason: 'Normalized tilt below which the virtual stick full-tilt haptic notch rearms.',
  },
  gloveSnapLiftM: {
    default: 0.012,
    range: [0, 0.03],
    unit: 'm',
    reason: 'Vertical palm lift above a control grip pivot when a pilot glove snaps onto a held stick or lever.',
  },
  // D5: wrist panel & full hand play
  wristShowSec: {
    default: 0.3,
    range: [0.05, 1.5],
    unit: 's',
    reason: 'Continuous time the steering inner wrist must face the eyes (within palmToHeadDeg) before the wrist panel opens.',
  },
  wristOffDeg: {
    default: 60,
    range: [46, 110],
    unit: 'deg',
    reason: 'Inner-wrist angle from the eyes past which an open wrist panel closes (hysteresis above palmToHeadDeg prevents flicker).',
  },
  quickPinchSec: {
    default: 0.25,
    range: [0.08, 0.6],
    unit: 's',
    reason: 'Maximum tool-hand pinch duration that fires Floss on release when a gap is offered.',
  },
  stickTwistDeg: {
    default: 30,
    range: [12, 60],
    unit: 'deg',
    reason: 'Roll angle of the held stick hand past which twisting the stick turns the cab.',
  },
  wristPanelLiftM: {
    default: 0.075,
    range: [0.02, 0.12],
    unit: 'm',
    reason: 'Offset of the wrist panel along the inner-wrist normal in metres so it clears the pilot glove fingertips.',
  },
  // E2: 3D placed spatial audio
  pannerRefDistance: {
    default: 1,
    range: [0.25, 4],
    unit: 'm',
    reason: 'Reference distance in metres where a 3D placed sound begins inverse-distance attenuation.',
  },
  pannerMaxDistance: {
    default: 60,
    range: [15, 150],
    unit: 'm',
    reason: 'Maximum attenuation distance in metres for 3D placed sounds.',
  },
  pannerRolloff: {
    default: 1,
    range: [0.25, 3],
    unit: 'factor',
    reason: 'Inverse-distance rolloff factor for 3D placed sounds.',
  },
  placedReverbScale: {
    default: 0.35,
    range: [0, 1],
    unit: 'gain',
    reason: 'Trim gain applied to shared reverb sends for 3D placed sounds so spatial cues stay crisp.',
  },
  placedDelayScale: {
    default: 0.2,
    range: [0, 1],
    unit: 'gain',
    reason: 'Trim gain applied to shared tape delay sends for 3D placed sounds.',
  },
  // E3: mix clarity (caption cue ducking)
  captionDuckSec: {
    default: 1.2,
    range: [0.3, 3.0],
    unit: 's',
    reason: 'Duration in seconds to duck music under a captioned gameplay event so cues read clearly over songs.',
  },
  // E4: cockpit engine hum, button tick, and brush bite pitch
  cockpitHumBaseHz: {
    default: 55,
    range: [30, 120],
    unit: 'Hz',
    reason: 'Idle cockpit engine hum fundamental frequency in Hz.',
  },
  cockpitHumSpanHz: {
    default: 40,
    range: [0, 100],
    unit: 'Hz',
    reason: 'Additional cockpit hum pitch rise in Hz at full cab drive speed.',
  },
  cockpitHumMinGain: {
    default: 0.012,
    range: [0, 0.08],
    unit: 'gain',
    reason: 'Quiet cockpit engine hum gain at idle.',
  },
  cockpitHumMaxGain: {
    default: 0.03,
    range: [0, 0.12],
    unit: 'gain',
    reason: 'Cockpit engine hum gain at full cab drive speed.',
  },
  cockpitTickHz: {
    default: 1800,
    range: [600, 4000],
    unit: 'Hz',
    reason: 'Short tactile UI and dash button click tone frequency in Hz.',
  },
  cockpitTickMs: {
    default: 25,
    range: [8, 80],
    unit: 'ms',
    reason: 'Duration of the short tactile UI and dash button click in milliseconds.',
  },
  cockpitTickGain: {
    default: 0.05,
    range: [0, 0.2],
    unit: 'gain',
    reason: 'Peak gain of the tactile UI and dash button click into the effects bus.',
  },
  brushBiteDepth: {
    default: 1.0,
    range: [0, 2.0],
    unit: 'scale',
    reason: 'Scale on the up-to-300 Hz brush filter rise driven by active plaque removal bite.',
  },
  // F2: hand brush strokes
  brushStillSpeedMps: {
    default: 0.04,
    range: [0.01, 0.2],
    unit: 'm/s',
    reason: 'Hand speed below which the brushing hand counts as paused at rest.',
  },
  brushStillStopSec: {
    default: 0.15,
    range: [0.05, 0.5],
    unit: 's',
    reason: 'Time the hand must stay still before brush speed begins easing down.',
  },
  boomSwayGain: {
    default: 1.5,
    range: [0.3, 4.0],
    unit: 'scale',
    reason: 'Multiplier mapping hand stroke motion to cockpit boom sway.',
  },
  strokeCm: {
    default: 4,
    range: [1.5, 15],
    unit: 'cm',
    reason: 'Minimum linear hand travel before a direction reversal counts as a brush stroke.',
  },
  strokeReverseDot: {
    default: -0.4,
    range: [-0.95, -0.1],
    unit: 'dot',
    reason: 'Dot-product ceiling below which a hand direction reversal counts as a brush stroke.',
  },
  circleStrokeCm: {
    default: 12,
    range: [4, 30],
    unit: 'cm',
    reason: 'Curved hand path length over 180 degrees that counts as a circular brush stroke.',
  },
  circleTurnDeg: {
    default: 180,
    range: [90, 360],
    unit: 'deg',
    reason: 'Cumulative turn angle required for a curved path to count as a circular brush stroke.',
  },
  circleWindowSec: {
    default: 0.5,
    range: [0.2, 1.5],
    unit: 's',
    reason: 'Time window within which a 180-degree circular path counts as a brush stroke.',
  },
  fullBrushStrokesPerSec: {
    default: 2,
    range: [0.5, 5],
    unit: '1/s',
    reason: 'Stroke cadence at or above which hand brushing reaches full brushSpeed.',
  },
  fullBrushSpeed: {
    default: 2.0,
    range: [0.5, 5.0],
    unit: 'u/s',
    reason: 'Simulation brushSpeed delivered at full hand-brushing stroke cadence.',
  },
  brushEaseOutSec: {
    default: 0.3,
    range: [0.1, 1.2],
    unit: 's',
    reason: 'Ease-out time over which hand brushSpeed decays back to zero.',
  },
  boomSwayMaxM: {
    default: 0.35,
    range: [0, 0.75],
    unit: 'm',
    reason: 'Maximum cockpit boom sway following the brushing hand.',
  },
  // F3: floss pull gesture
  flossHandsStartCm: {
    default: 20,
    range: [8, 40],
    unit: 'cm',
    reason: 'Max distance between closed hands to start a two-handed floss pull.',
  },
  flossPullApartCm: {
    default: 25,
    range: [10, 60],
    unit: 'cm',
    reason: 'Two-handed pull-apart distance required to trigger a floss cast.',
  },
  flossPullMaxSec: {
    default: 1.2,
    range: [0.4, 3.0],
    unit: 's',
    reason: 'Time window within which a floss pull gesture must finish.',
  },
  flossOneHandPullCm: {
    default: 20,
    range: [8, 50],
    unit: 'cm',
    reason: 'One-handed pull-back distance required to trigger a floss cast.',
  },
  flossOneHandPushCancelCm: {
    default: 8,
    range: [3, 20],
    unit: 'cm',
    reason: 'Outward push distance that cancels an active one-handed floss pull.',
  },
  flossDirLockCm: {
    default: 2,
    range: [0.5, 6],
    unit: 'cm',
    reason: 'Minimum hand separation before locking the two-handed floss pull axis.',
  },
  flossCrossCheckCm: {
    default: 3,
    range: [1, 8],
    unit: 'cm',
    reason: 'Minimum separation before checking whether pulling hands crossed past each other.',
  },
  // F4: rinse pour gesture
  pourHandsMaxCm: {
    default: 25,
    range: [10, 50],
    unit: 'cm',
    reason: 'Max distance between hands during a two-handed Surge pour gesture.',
  },
  pourTiltDeg: {
    default: 60,
    range: [30, 85],
    unit: 'deg',
    reason: 'Hand tilt angle past which a Surge pour gesture activates.',
  },
  pourHoldSec: {
    default: 0.4,
    range: [0.15, 1.2],
    unit: 's',
    reason: 'Hold duration at pour tilt required to fire Surge.',
  },
  pourLevelRearmDeg: {
    default: 35,
    range: [10, 50],
    unit: 'deg',
    reason: 'Max hand tilt angle that counts as level to re-arm a Surge pour.',
  },
  // F5: scrub foam and patch glints
  lastBitFraction: {
    default: 0.05,
    range: [0.01, 0.2],
    unit: 'ratio',
    reason: 'Remaining fraction of a zone seal bar that triggers soft last-bit patch glints.',
  },
  lastBitGlintSec: {
    default: 0.5,
    range: [0.34, 2.0],
    unit: 's',
    reason: 'Minimum interval between last-bit patch glints (>= 0.34 s stays under 3 Hz).',
  },
  foamStrokeMaxPerSec: {
    default: 6,
    range: [1, 12],
    unit: '1/s',
    reason: 'Maximum rising foam bursts emitted per second on good brush strokes.',
  },
  // F6: VR mission clocks
  rescueDurationSec: {
    default: 120,
    range: [60, 240],
    unit: 's',
    reason: 'VR Pulp Rescue countdown duration.',
  },
  vrParTimeScale: {
    default: 1.15,
    range: [1.0, 2.0],
    unit: 'scale',
    reason: 'Multiplier applied to flat cartridge parTimeSec for VR cities.',
  },
  // I2: Acid Rush
  acidRushSipSec: {
    default: 18,
    range: [8, 40],
    unit: 's',
    reason: 'Acid Rush sweet sip interval in campaign cities other than Tokyo.',
  },
  acidRushTokyoSipSec: {
    default: 12,
    range: [6, 30],
    unit: 's',
    reason: 'Acid Rush sweet sip interval in Tokyo.',
  },
  acidRushExtraSugars: {
    default: 2,
    range: [0, 6],
    unit: 'count',
    reason: 'Extra sugar crystals spawned in Acid Rush mode.',
  },
  acidRushParScale: {
    default: 1.0,
    range: [0.7, 1.5],
    unit: 'scale',
    reason: 'Multiplier on VR par time for Acid Rush mode.',
  },
  // I3: Flow chain
  flowStepSec: {
    default: 1.0,
    range: [0.4, 3.0],
    unit: 's',
    reason: 'Active plaque-removal duration that adds one step to the Flow chain.',
  },
  flowGapSec: {
    default: 1.5,
    range: [0.5, 4.0],
    unit: 's',
    reason: 'Grace gap without plaque removal before the Flow chain ends softly.',
  },
  flowWarmFullSteps: {
    default: 12,
    range: [4, 30],
    unit: 'steps',
    reason: 'Flow chain length that reaches full music-filter warmth.',
  },
  flowWarmEaseSec: {
    default: 1.2,
    range: [0.3, 4.0],
    unit: 's',
    reason: 'Easing time constant for Flow music warmth rise and soft release.',
  },
  // J1: Look and pinch (transient-pointer on Vision Pro)
  pinchTapMaxSec: {
    default: 0.25,
    range: [0.1, 0.5],
    unit: 's',
    reason: 'Maximum pinch duration to fire Floss on an offered gap.',
  },
  pinchMoveCm: {
    default: 3,
    range: [1, 8],
    unit: 'cm',
    reason: 'Hand travel before a free pinch steers or cancels a gap tap.',
  },
  // G1: 3D street city placement offsets behind the rearmost building
  cityBeamsBehindM: {
    default: 1.0,
    range: [0.5, 10.0],
    unit: 'u',
    reason: 'Distance in cartridge units that searchlight feet stand behind the rearmost 3D city building.',
  },
  citySkyGlowBehindM: {
    default: 8.0,
    range: [2.0, 20.0],
    unit: 'u',
    reason: 'Distance in cartridge units that district sky glow stands behind the rearmost 3D city building.',
  },
});

export type TuningName = keyof typeof TUNING;
export type TuningValues = { [K in TuningName]: number };

/** Restores every TUNING entry to its default start value. */
export function resetTuning(target: typeof TUNING = TUNING): void {
  for (const key of Object.keys(target) as TuningName[]) {
    target[key].value = target[key].default;
  }
}

/** Snapshot of current numeric values across all TUNING entries (for test hooks and diagnostics). */
export function tuningSnapshot(target: typeof TUNING = TUNING): TuningValues {
  const out = {} as TuningValues;
  for (const key of Object.keys(target) as TuningName[]) {
    out[key] = target[key].value;
  }
  return out;
}

/** Writes one number into the table, held to its safe range; says which of the two it could not accept. */
function putTuning(target: typeof TUNING, name: string, value: number): 'name' | 'value' | null {
  if (!Object.prototype.hasOwnProperty.call(target, name)) return 'name';
  if (!Number.isFinite(value)) return 'value';
  const entry = target[name as TuningName];
  const [min, max] = entry.range;
  entry.value = Math.min(max, Math.max(min, value));
  return null;
}

/** Keeps the paired settings the right way round, whichever of a pair was changed. */
function applyTuningRules(target: typeof TUNING): void {
  if (target.pinchOpenCm.value < target.pinchCloseCm.value + 0.2) {
    target.pinchOpenCm.value = Math.min(target.pinchOpenCm.range[1], target.pinchCloseCm.value + 0.2);
  }
  if (target.grabOpenCm.value < target.grabCloseCm.value + 0.5) {
    target.grabOpenCm.value = Math.min(target.grabOpenCm.range[1], target.grabCloseCm.value + 0.5);
  }
  if (target.pokeRearmM.value < target.pokeReleaseM.value + 0.005) {
    target.pokeRearmM.value = Math.min(target.pokeRearmM.range[1], target.pokeReleaseM.value + 0.005);
  }
  if (target.stickFullTiltCm.value < target.stickDeadZoneCm.value + 0.5) {
    target.stickFullTiltCm.value = Math.min(target.stickFullTiltCm.range[1], target.stickDeadZoneCm.value + 0.5);
  }
  if (target.secondaryRayOpacity.value >= target.leadRayOpacity.value - 0.05) {
    target.secondaryRayOpacity.value = Math.max(
      target.secondaryRayOpacity.range[0],
      target.leadRayOpacity.value - 0.05,
    );
  }
}

/** Changes one setting while the page runs (test builds only); an error string, or null when applied. */
export function setTuning(name: string, value: number, target: typeof TUNING = TUNING): string | null {
  const refused = putTuning(target, name, value);
  if (refused === 'name') return `Unknown tuning name: ${name}`;
  if (refused === 'value') return `Invalid tuning value for ${name}: ${value}`;
  applyTuningRules(target);
  return null;
}

/**
 * Parses `?tune=strokeCm:5,pinchCloseCm:1.8` from a location search string (test builds only).
 * Applies valid overrides clamped to each entry's safe range, and returns an error string when any
 * name is unknown or any entry is malformed (null when clean).
 */
export function applyTuneSearch(search: string, target: typeof TUNING = TUNING): string | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const groups = params.getAll('tune');
  if (groups.length === 0) return null;
  const errors: string[] = [];
  for (const group of groups) {
    if (!group.trim()) continue;
    for (const rawPart of group.split(',')) {
      const part = rawPart.trim();
      if (!part) continue;
      const colon = part.indexOf(':');
      if (colon <= 0) {
        if (!Object.prototype.hasOwnProperty.call(target, part)) {
          errors.push(`Unknown ?tune name: ${part}`);
        } else {
          errors.push(`Invalid ?tune entry: ${part}`);
        }
        continue;
      }
      const key = part.slice(0, colon).trim();
      const rawValue = part.slice(colon + 1).trim();
      if (!Object.prototype.hasOwnProperty.call(target, key)) {
        errors.push(`Unknown ?tune name: ${key}`);
        continue;
      }
      if (rawValue === '') {
        errors.push(`Invalid ?tune value for ${key}`);
        continue;
      }
      if (putTuning(target, key, Number(rawValue))) errors.push(`Invalid ?tune value for ${key}: ${rawValue}`);
    }
  }
  applyTuningRules(target);
  return errors.length > 0 ? errors.join('; ') : null;
}
