# Headset day (Q4): items desk QA couldn't settle

- G1: whether the binnacle struts bother you with the widest brush fan (Bass upgrade plus overdrive).
  It overlaps them in 12 of 18 desk rows. Fixing it needs moving the cards, which the Q3a placement
  doesn't allow.
- G1: effective MSAA samples on the headset (IWER shows only the canvas's own AA).
- G1: halos and the star antenna read well when you glance up (5.5° star).
- Q3c / G4: audio is audible and comfortable in an immersive session, and resumes after the
  system menu or taking the headset off.
- Frame times at street level on the Quest 3S (13.9 ms at 72 Hz).
- G1: the struts' sight-line test was relaxed to "inside the brush column, no lower than the goal frame's top edge" (the goal strut starts 0.15 m in from the corner at that edge). Glance down at the bristles and check the struts never sit in the way.
- G2: searchlight beams and beacons read as soft light, not wires (desk fix pending in the G2 fix round).

## From G2 fix round (739d94a)
- Searchlight beam width: tip 2.4 units is ~90 px at 20 px/deg; soft cones or too broad? (tip 2.0 is the lowest keeping the 8 px gate with margin)
- Beacon core over bright sky saturates to white; ring reads pink-purple, not red.
- District glow: additive layer over ~40% of the eye looking north (was opaque boards) — frame timing.
- Horizon at dirty (mint/teal) vs sealed (pale blue) dial; the opaque foot haze band must not read as tape.

## From G3 (852933c)
- Twin-lobe headlamp pool lift and cooler off-pool ambient contrast across dark (Tokyo/Aurora) and bright (Toronto/Accra) cities on the Quest 3S display.
- District gate scale (`1.6x`, `1.248 m` pillar clearance) when driving through at Cruise and Full.
- Ambient mote density, rising clean-bubble visibility, and five-point glint sparkle comfort in stereo at 72 Hz.
- Perceived scale and framing of all five hero landmarks from the cab seat (especially Accra's `27.9°` canoe and Station Aurora's hovering satellite).

## From Q3c (ea5fbb0)
- Real Quest system-menu (`visible-blurred`), headset-off (`hidden`), and Quest recenter (`reset`) comfort fade and neutral-gate recovery at 72 Hz.
- Perceived comfort of Gentle (`3.5`), Cruise (`4.5`), Full (`9.2`) drive speeds, tight-space Full→Cruise easing, and amber hood cap pip (`jewel-cap`) visibility.

## From G4 (42e8e19)
- Audio audibility, mix comfort (`master 0.6`, `music 0.35`, `sfx 0.64`), and seamless resume after Quest system menu (`visible-blurred`) or taking the headset off (`hidden`) without requiring a fresh user gesture.
- Scrub swish vs. newly-cleaned plaque chime distinction on dirty biofilm vs. clean enamel passes.
- Head-relative germ approach stereo panning when turning your head while the cab stays fixed.
- Right-thumbstick click mute ergonomics and 1.5 s `"Sound muted"` / `"Sound on"` dash confirmation readability.
- Tuft plaque-load flex/tint, scrub flecks, lever rattle, and 5 hood synergy lights readability at 72 Hz.
- 4-sector solid/dashed colony ring contrast over clean white enamel, thin district light column glanceability, lifted mint-white binnacle goal needle tracking, and 68 px 2-line goal text reading comfort.
