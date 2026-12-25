# MouthLife in XR: plan (for the owner's review)

> **Superseded:** a VR edition has been built in `src/quest/` (`npm run build:quest`); see `docs/vr-plan.md`.

Status on `master` at `edfa1de`, 1 December 2026: **nothing XR-specific is built.** This is the
stage 1 scoping document asked for in [`xr-scoping-prompt.md`](xr-scoping-prompt.md). It is a
decision document, not a design. No code, no other file and no commit came with it.

How to read it:

- Every outside fact carries a source tag such as [M10]; the list is in section 16.
- **(guess)** marks my own estimate or inference. **(not verified)** marks something I looked for
  and could not confirm. Section 15 collects the open items.
- Research was done on the web on 1 December 2026. Most pages were read through a summarising
  reader, so check the exact wording on the live page before relying on a quote for a store or
  legal decision.
- The owner's steer for stage 1 was to think big. So there are two tracks: a **safe track** (what
  I would build) and an **ambitious track** (bigger ideas, each with its case and cost). Nothing
  that departs from an owner promise is assumed; each such idea is an option in section 8 and a
  question in section 14.

Where each numbered question of the prompt is answered:

| Question | Section |
|---|---|
| 1. What MouthLife is in XR; brushing at a sink; smallest version | 3 |
| 2. Architecture options; shared game logic; one path and a fallback | 1, 2 |
| 3. Requirements per store, as checklists | 12 |
| 4. Performance and art budgets | 6 |
| 5. Input, comfort and accessibility | 7 (and 4 for HYDRA-1's camera) |
| 6. Continuity: Sync Codes and the promises | 8 |
| 7. Languages and wording | 9 |
| Added by the owner: HYDRA-1 first person or third person | 4 |
| Added by the owner: think big | 5 |

---

## 1. Recommendation

**A mouth on your real table, seen from outside, steered by hand.** Bring MouthLife to headsets as
a mixed-reality tabletop game, and build it from the two editions that already exist rather than
in a third engine:

- **Quest 3 / 3S first, from the web edition.** Add a WebXR mode to `src/` (same TypeScript sim,
  same Three.js renderer), release it first as a link that opens in the Quest's browser, then
  package it as a PWA for the Meta Horizon Store.
- **Apple Vision Pro second, native.** A RealityKit app on `MouthLifeCore`, starting as a volume
  (a boxed 3D window that sits on a table) with look-and-pinch.
- **Android XR and Pico third, almost free.** The same web build runs in Chrome on Android XR and
  in the Pico browser.
- **Steam and Steam Frame: not now.**
- **Fallback:** if the 2-week spike shows the web build cannot hold 72 frames a second on a
  Quest 3S, or cannot start offline once installed, move the Quest edition to **Godot 4** with
  OpenXR and keep the native Vision Pro plan.

### Platform order, and why

| Order | Platform | How | Why here |
|---|---|---|---|
| 0 (this month, free) | Vision Pro and Android XR as a flat window | Nothing to build; check two listings | iPhone and iPad apps appear on Vision Pro unless the developer opts out [A6]. Phone apps on Play are listed for Android XR automatically unless the manifest requires a feature a headset lacks [O4]. MouthLife may already be there, or will be once Play production opens. |
| 1 | Meta Quest 3 / 3S | WebXR from `src/`, then a Horizon Store PWA | Meta is about 90% of mixed-reality headset shipments (IDC, Q2 2026) and 52% of all XR shipments (Counterpoint, Q3 2026) [M5][M6]. The cheapest headset on sale ($349.99) [M2]. The store takes packaged WebXR apps [M16]. |
| 2 | Apple Vision Pro | Native RealityKit on `MouthLifeCore` | The owner's strongest stack; a prestige listing. Small base: roughly 450,000 to 600,000 units ever sold (guess from press estimates) [A3], and 2.6% of mixed-reality shipments [M6]. No new hardware in 2026, and its successors are reported shelved until late 2028 at the earliest [A2]. |
| 3 | Android XR (Galaxy XR, XREAL AURA), Pico | The phase 1 web build, checked and tuned | Chrome on Android XR supports passthrough sessions and hands [O3]. Pico's browser supports WebXR and its store takes web apps [O6]. Tiny bases: Galaxy XR is not in IDC's or Counterpoint's top five; Pico is about 5% [M5]. |
| 3 | Meta VR Glasses (spring 2027) | Same Quest build | Announced at $1,299.99, same store and system, no controllers in the box, look-and-pinch by default; Meta says its store will show controller-free apps first to those owners [M3]. A hands-first design is ready for it. |
| 4 (later, if at all) | SteamVR, Steam Frame | Needs the fallback engine | 1.58% of Steam users have a headset, and 59% of those headsets are Quests we already reach [O7]. Steam Frame has no controller-free hand tracking and only black-and-white passthrough [O7], so the hands-first tabletop needs a second design. $100 that a free app never earns back [O7]. |

### Stack, and why

- **Quest: TypeScript + Three.js `WebGLRenderer` + WebXR, in the existing repository.**
  - The sim has no Three.js in it. Only 12 files under `src/engine/render` import Three.js, and
    `WorldSession.step(dt, input)` takes a plain command (`moveX`, `moveZ`, `scrubHeld`,
    `aimWorldPos`, three request flags). A hand on the table can fill that command; the rules do
    not change.
  - The Quest browser has what a tabletop game needs: passthrough sessions, 25-joint hands, plane
    detection, anchors, fixed foveation and frame-rate control [M19].
  - It keeps the house pattern: web technology on Android-family devices (as with Capacitor on
    phones), 100% native on Apple devices.
  - It is the fastest way to learn the truth. The spike can put Toronto on a real table in days,
    because the game already runs.
- **Vision Pro: Swift 6 + RealityKit + `MouthLifeCore`.**
  - `MouthLifeCore` imports only Foundation (plus `simd` and CoreGraphics in four files), so it
    drops into a visionOS target.
  - SceneKit cannot be used for this: on visionOS it draws "only in 2D views and textures" [A9],
    and Apple put SceneKit into maintenance in 2025 [A9]. The SceneKit render code (about 11,700
    lines in `MouthLifeApp/Render`) has to be rebuilt in RealityKit. That is the cost of phase 2,
    and also the first step away from a deprecated framework for the iPhone app (section 5, idea 7).
  - Safari on Vision Pro is not an option for the tabletop: it supports only fully closed-off
    sessions, not passthrough, and there is no web route into the visionOS App Store [A15].
- **No third engine in the safe track.** No engine reaches Quest, Android XR, Pico, Steam Frame and
  Vision Pro with hands and passthrough from one project today (section 2). A third engine would
  also mean a third copy of the sim to keep in step with the other two.

### What I am least sure of

These decide whether the recommendation stands. The spike (section 10) tests each one.

1. Whether the web renderer holds 72 frames a second in passthrough on a Quest 3S. The classic
   Three.js renderer draws everything once per eye [W1].
2. Whether a packaged PWA starts with no internet after its first run [M16] (not verified).
3. Whether Meta's age check, which an all-ages app must call, is available to a packaged web app
   (not verified; section 12).
4. Whether scrubbing by hand feels good for more than a minute or two. Both Meta and Apple warn
   that repeated, raised-arm gestures tire people [M24][A18].

---

## 2. Architecture options

Weeks are for one developer working with AI agents, to a first store release on the platforms
named, and are **guesses** (expect plus or minus half).

| | (a) WebXR from the web edition | (b) Unity + OpenXR, PolySpatial for visionOS | (c) Godot 4 + OpenXR, separate RealityKit app | (d) Fully native both sides | (e) Hybrid: (a) for Quest, native for Apple |
|---|---|---|---|---|---|
| **Reach** | Quest (browser and store) [M16]; Android XR Chrome [O3]; Pico browser and store [O6]. Vision Pro: closed-off VR only, no store [A15]. Steam Frame: beta only [O7]. | Quest, Android XR, Pico, Steam Frame (controllers only), Vision Pro [O8][A22]. The widest from one project. | Quest, Pico, Android XR, Steam Frame from one project [O8]. Vision Pro by the separate app (or Godot 4.8, still a release candidate [A23]). | Vision Pro and Quest only. | Quest, Android XR, Pico, Vision Pro. Not Steam. |
| **Reuses** | The whole sim, config, cities, skylines, finale maths, audio, translations and Sync Codes. Most of the renderer. **Not** the DOM screens (`src/ui`, about 10,000 lines): HTML is not shown inside a headset session, so menus and HUD are rebuilt as panels in the world. | No code directly. The sim is ported to C#, or the TypeScript sim runs inside Unity through Puerts [W4]. Shaders are redrawn in Shader Graph; on Vision Pro's RealityKit mode hand-written shaders, post-processing and VFX Graph are not supported [A22]. | No code directly. The sim is ported, or reached through a scripting bridge (GodotJS is "still under testing" [W4]). Shaders rewritten in Godot's language. | Apple: `MouthLifeCore` as it is. Quest: Meta Spatial SDK is Kotlin, still 0.14 and not a game engine [M21]; the other route is OpenXR with a hand-built Vulkan renderer [M21]. | Each side reuses its own edition: (a) on Quest, `MouthLifeCore` on Apple. |
| **Performance** | The weakest. No multiview on the classic renderer, so each draw call is sent twice [W1]; JavaScript pauses; hand tracking at the browser's rate. Meta's own engineer: WebGPU "will most likely not make your experience faster" [W1]. | Strong. Native, single-pass stereo, Meta's full toolset. | Strong. Native Vulkan mobile renderer. | Strongest on Apple. On Quest, as good as the renderer one person can write. | Web limits on Quest; best possible on Apple. |
| **Cost to first release (guess)** | 9 to 11 weeks. No licences. | 16 to 24 weeks. Unity Personal is free under $200,000 a year; Vision Pro needs Unity Pro at $2,310 a seat a year [O8][A22]. | 14 to 20 weeks for Quest, plus 8 to 12 for Vision Pro. Free (MIT) [O8]. | Apple 8 to 12 weeks. Quest 24 weeks or more. | 9 to 11 weeks for Quest, then 8 to 12 for Vision Pro. |
| **Upkeep** | Low. It is the web edition with one more way of showing it; fixes to rules arrive for free. | High. A third codebase, a paid seat, engine and package updates, and a third sim to keep in step. | High. A third codebase and sim. Few confirmed Quest store titles are made in Godot (one found: "The Museum of All Things") [O8]. | Very high on the Quest side. | Low to medium. Two editions, as today, each with one more presentation. |
| **Verdict** | Best first step, with real risks. | The fallback if the widest reach from one project ever becomes the goal. | The fallback for Quest if (a) fails its gates. | Not credible for one developer on Quest. | **Recommended.** |

### Why Godot rather than Unity as the fallback

- Free, MIT, no account and no seat: closest to this project's habits (zero third-party packages
  on Apple, MIT repository).
- Project files are text, which suits working with AI agents.
- Godot 4.7 lists Quest, Pico, Android XR and Steam Frame, and calls the last two "production-ready" [O8].
- The honest weakness: the track record on the Quest store is thin [O8], and Meta's best samples
  (mixed-reality utilities, hand interaction kits) are made for Unity first. If Godot fails its
  own first-week check, Unity is next. Unity would also open the Unity for Humanity grant
  (a $600,000 pool for 10 winners in 2026; it requires a Unity project) [P3].

### Shared game logic

| | Reuse `MouthLifeCore` (Swift) | Reuse the TypeScript sim | Port to C++ or Rust |
|---|---|---|---|
| **On Apple (Vision Pro)** | Direct. The natural choice. | Possible only inside a JavaScript engine without a JIT (guess); pointless next to Swift. | Works, but replaces tested Swift for no gain. |
| **On Quest in a browser** | Not possible without compiling to WebAssembly (not explored). | Direct. The natural choice. | Would need WebAssembly bindings; no gain. |
| **On Quest in an engine** | Swift's Android SDK is official since Swift 6.3 and targets the Quest's chip type [A21]. Risks: the Swift runtime with Foundation is about 60 MB [A21]; the Java bridge (swift-java) is pre-1.0 [A21]; `simd` is an Apple library and would need replacing (guess); nobody was found shipping Swift on a Quest (not verified). | Puerts in Unity is mature; GodotJS is not yet [W4]. | The usual answer in engines. A third copy of about 20,000 lines of rules (guess: the core minus generated tables and text) to keep in step. |
| **Upkeep** | One sim per edition, as today. | One sim per edition, as today. | Three sims, or a rewrite of both tested ones. |

**Recommendation:** keep both sims where they are and write no third one. The repository already
keeps them in step with generated files and shared checksums (`cartridge-native.ts`,
`skyline-native.ts`, the finale and stardust fixtures), and the XR editions inherit that for
free. Only the heavy drawing code (shaders, the stardust kernel, the surface texture) has to be
rewritten per renderer, and that is true on every path [W4].

**If the fallback is taken:** spend its first day trying `MouthLifeCore` built with Swift's Android
SDK behind Godot's native extension interface (not verified that this works). If it does not, port
the sim to C++ and check it against the existing fixtures in `tests/fixtures`.

---

## 3. What MouthLife is in XR

### Which experiences are worth it

| Experience | Worth it? | In what form |
|---|---|---|
| **City stages as a tabletop game** | **Yes. This is the product.** | The 64 x 32 field at about 1.5 to 2 cm a unit is a board roughly 1 m wide and half a metre deep (guess), on a real table in passthrough, about 1 m away and a little below eye level, where Meta recommends placing things [M24]. Today's camera sits south, looks north and never turns; on a table the player's head is the camera, so that rule carries over unchanged. |
| **The finale** | **Yes. The showpiece.** | Sparks rise from the table towards the real ceiling; the city's sign forms in the room; the Starlight Sparkle arrives over the board and its stardust parts round a real hand (today a finger does this on a phone). The 30 s and 72 s timings and songs stay exactly as they are. |
| **Home (the companion mouth)** | **Yes, as the hub.** | The 14 + 14 crown arch floats at chest height. Rubbing a crown plays its glass-harp note; the five cities sit beside it as small models to pick. |
| **A walk-in, room-scale mouth for learning** | **Partly.** | In the safe track: a **giant mouth you stand or sit in front of**, not one you walk through. It names teeth (the 32-tooth chart and Spot Quiz already exist) and hosts brushing practice. A true walk-in mouth is ambitious idea 5: it needs a clear 2 m square, and both Apple and Google bound how far a player may wander in a closed-off scene (about 1.5 m and 2 m) [A18][O4]. |
| **The brushing coach at the sink** | **No.** | See below. Replaced by practice on the giant mouth, and by sending the player to their phone or watch for the real brush. |
| Apple Health, widgets, the watch, reminders, the daily brush rewards | No | They belong to the real brush, which stays on the phone and the watch. |

### Wearing a headset while brushing at a sink

It is impractical, against both makers' safety advice, and pointless.

- **Water.** Apple tells owners to keep Vision Pro away from "sinks, bathtubs, shower stalls", and
  not to use it around mirrors [A7]. Meta: "Do not let your Meta Quest get wet" [M25]. Neither
  device has a water rating that I could find (not verified).
- **Attention.** Meta: take the headset off "in any physical-world situation that requires
  attention or coordination" [M25].
- **Seeing.** Through a Quest 3's cameras, things closer than about half a metre look distorted
  (a 2023 review; later updates improved it) [M29]. A toothbrush is used at zero distance.
- **Tracking.** The brushing hand is at the mouth, below and behind the cameras. Meta's own design
  advice is not to ask for gestures closer than 10 cm to the headset [M24]. The app could not see
  the brushing it claims to coach.
- **The mirror.** A player cannot see their own mouth; the mirror shows a person in a headset.
- **Age.** Quest accounts start at 10 and Vision Pro at 13 [M22][A7], so the youngest brushers
  could not use it anyway.

**What replaces it:** *Practice.* Away from the sink, with a dry hand, the player brushes the giant
mouth: the 45-degree angle at the gum line, the four quadrants in the coach's order, the three
surfaces. Plaque comes off where the bristles really pass. Then the app says, in effect: now do
it for real with your phone or watch. Two rules keep this honest:

1. **Practice is never counted as a brush.** No daily brush slot, no Apple Health record, no
   brushing reward. Otherwise a game session would be written into a health record.
2. **No health claims.** The evidence that headset practice improves real brushing is thin: one
   2026 trial with 30 adults found better plaque scores two weeks after VR instruction than after
   a hygienist's instruction [D1]; the strongest results with children used a real brush in the
   hand with on-screen guidance, in small short pilots [D2][D4]; a 2026 review of 38 studies found
   mostly positive but short-term results [D3]. Meta forbids content claiming to treat or prevent
   a disease [M23]; Apple reviews health claims more strictly [A5]. The words are "practise" and
   "learn", never "improves your brushing".

### Is anyone else doing this?

A search of the Quest store found dental apps for professionals and students (Dentaverse,
RS-Dental, a dental-fear research app, a dentist role-play game) and **no consumer tooth-brushing
game** on Quest or Vision Pro [D5]. That was two searches, not a full survey (not verified).

### The smallest version that still feels like MouthLife

Call it **First City**. It is the phase 1a release (section 11).

- Toronto, the teaching city, on your table in passthrough, with its skyline lighting up as each
  district gets clean.
- HYDRA-1 steered by a hand on the table or by a thumbstick; Floss, Surge and Scan.
- The zone bar and the one-goal line, on a small panel at the back edge of the board.
- The 30-second finale over the table, with the city's own song, and the Starlight Sparkle's first
  piece with its stardust.
- The score, and a Sync Code box so progress from a phone arrives and leaves.
- All eight languages.
- No brush timer, no practice mode yet, no other cities, no Home arch.

What makes it MouthLife and not a tech demo: the scrubbing that turns enamel clean, the skyline
that answers, the same finale beats, the same music, the same save.

---

## 4. HYDRA-1's camera: in the cockpit, or outside

The owner's idea: first person in the cockpit, third person outside, and a question about best
practice. Short answer: **outside, on the table, is the default. Offer the cockpit as a choice the
player makes on purpose. Ship a small "cockpit window" first.**

### Best practice for each view

**Third person on a table (the world stays still; the head is the only camera).**

- This is the one arrangement both stores define as low-motion. Meta: "Generally, apps that have
  fixed camera position will be classified" as Comfortable [M12]. Apple: answer "no high motion"
  if "the virtual camera in your app doesn't move without the user moving their head or body" [A17].
- Both judge the camera, not the vehicle. Apple: "Assess only the motion of the user's viewpoint
  as a virtual camera, not the motion of a user-controlled character or vehicle" [A17]. So
  HYDRA-1's 0.22 s zip and its knock-back cost nothing: they happen on the table.
- Precedent: all 14 fixed tabletop or diorama games checked on the Quest store on 1 December 2026
  are rated Comfortable, among them Moss, Demeo, Toy Trains, Puzzling Places, LEGO Bricktales and
  Slot Car VR [C3]. Polyarc on Moss: a "fixed-camera positioning where we focused on comfort" [C6].
- **The camera must not follow the vehicle.** Third-person games whose camera travels with the
  character (Lucky's Tale, Human Fall Flat VR) are rated Moderate [C3]. Keep the whole field in
  view, as today.
- Its known weakness is a bent neck from looking down [C6]. Let the player raise, tilt and resize
  the board. Expect about half of players to sit [M24].

**First person in the cockpit (the world moves past the player).**

- Seeing movement the body does not feel is what causes sickness [M24]. The worst kinds are
  speeding up and slowing down, smooth turning, sideways movement, camera shake, and movement the
  player did not start [C1][M24][A18]. HYDRA-1 has all of them: it turns as it steers, the zip is
  a sudden dash, knock-back moves it against the player's will, and today's web camera adds shake,
  a tilt and a zoom punch on big moments (`SceneManager`).
- By Apple's written rule a smoothly steered first-person view is high motion [A17].
- A cockpit helps, but only partly. Meta suggests cabins and cockpits "to naturally obscure parts
  of the environment" [M24], and Apple suggests "a stationary frame of reference" [A18]. In a
  Purdue study a fixed nose in view added 94 seconds of comfort in a slow scene but 2 seconds on
  a roller coaster [C2]; a 2021 racing-game study found no significant benefit from three such
  aids [C2].
- On the Quest store, 11 cockpit and vehicle games checked rate themselves 3 Comfortable,
  6 Moderate, 2 Intense; almost all are played seated [C3].
- Susceptibility to motion sickness peaks at 9 to 10 years of age [C5]. The youngest players the
  platform allows are the likeliest to feel ill.

### Recommendation

1. **Default: third person, on the table.** It is today's camera rule, the comfortable rating on
   both stores, and right for a first session. Meta's advice to developers: "Motion sickness in
   the first 30 seconds creates a lasting negative association" [M30].
2. **Ship a "cockpit window" in the first store release if the spike likes it.** A small screen
   floating above the board shows HYDRA-1's own view, like the monitor of a model-plane pilot.
   The moving picture fills a small part of the view and the still room surrounds it, which is
   one of the comfort techniques in Oculus's own research notes ("window into the moving world")
   [M24]. It gives the cockpit thrill without moving the player. Cost: about 1 week (guess), plus
   the cost of drawing the scene a second time at low resolution.
3. **Offer "Ride inside HYDRA-1" as a mode chosen on purpose (ambitious idea 4).** Closed-off
   VR, seated, the city at a scale where the skyline towers overhead. Both stores rate the default
   experience (Meta: "we're judging the default experience" [M26]; Apple: "use the default
   configuration" [A17]), so an optional ride should keep the Comfortable listing. That rests on
   one sentence from each store (not verified how either polices optional modes). One shipped
   example: Mini Motor Racing X offers top-down and in-car views and is rated Comfortable [C4].
4. **A switch, yes; but in the Comfort settings, with a plain notice, never a first-run choice.**

### What a cockpit mode needs

| Need | How | Source |
|---|---|---|
| A speed people can stomach | 9.2 units a second is fine on a table. In a cockpit, set the scale so it is about 2 to 3 metres a second (one unit about 0.3 m), which makes the city about 19 m x 10 m around the player (guess). Meta's pages suggest walking and running speeds of 3 and 6 mph in one place and 4 to 6 m/s in another. | [M24] |
| Steady speed | No easing in and out: instant steps between stopped and moving. "Instantaneous accelerations are more comfortable than gradual accelerations." | [C1] |
| Turning | Snap turns of 30 or 45 degrees by default; smooth turning as an opt-in. The sim steers along world axes today, so the cockpit needs its own steering that turns with the vehicle and then feeds the same `moveX` / `moveZ`. | [M24] |
| A vignette | Darken the edges of the view while turning, moving and changing speed; on by default. | [M24] |
| A level horizon | No roll or pitch. The field is nearly flat; the camera must ignore the small rise and fall of the ground (`sampleTerrainHeight`). Apple counts roll or pitch over 10 degrees as high motion. | [A17][C8] |
| The zip | A quick fade and a new position (a "blink"), or a very short constant-speed move with a full vignette. A study of such dashes found no more sickness than teleporting. | [C7][A18] |
| Knock-back | The camera never moves for it. Show the hit on the cockpit (flash, sound, a buzz in the controller). | [C1] |
| No shake | Drop the camera shake, tilt and zoom punch altogether in every XR view. | [C1] |
| Seated, short | Seated play; rides of 2 to 3 minutes with a natural stop at each sealed zone (guess). | [M24] |
| A clear way out | One press returns to the table, at any moment. | [M24] |

### In the spike

All three views are built and compared on a Quest 3 and a 3S: the table, the cockpit window, and
the full cockpit ride with the comfort kit above (section 10, day 5).

---

## 5. Two tracks

### The safe track

The recommendation of section 1, in the phases of section 11: the tabletop cities, the finale
over the table, the Home arch, practice on the giant mouth, eight languages, Sync Codes; Quest
first, Vision Pro second, Android XR and Pico third. Every owner promise is kept as it stands,
with two points that need the owner's ruling because the platform forces them (section 8:
starting offline, and Meta's age check).

### The ambitious track

Each idea can be added after phase 1 without undoing it. Weeks and money are guesses.

| # | Idea | Who it serves | Evidence for its worth | Cost | Main risks | How the spike proves it |
|---|---|---|---|---|---|---|
| 1 | **The show fills the room.** The finale leaves the table: fireworks to the ceiling, the mountain climb as a column of crystal from floor to ceiling, the ending's sky replacing the room for its last scene. | Everyone; it is the moment people will film and share. | Mixed-reality miniature games are an established, comfortably rated genre [C3]. Apple and Meta both advise saving full immersion for special moments [A18]. | 3 to 4 weeks on top of the table finale. | Performance with large see-through effects; the closed-off last scene must be optional. | Day 6: sparks to the ceiling on a 3S, frame rate measured. |
| 2 | **Practice with a real feeling in the hand.** Hold a controller as the brush handle (it buzzes on contact); later, on Vision Pro, a real dry toothbrush with a printed clip that the headset tracks. | Families learning technique; dental outreach. | The best results with children used a real brush in the hand [D2][D4]. Quest has no general object tracking [P2]; visionOS 27 improved tracking of hand-held objects and Apple suggests a printed marker [A19]. | Controller version 2 to 3 weeks. Tracked real brush 4 to 6 weeks, Vision Pro only. | A toothbrush is thin and shiny, hard to track (guess). No health claims may be made. | Day 4: half a day with a controller as the handle; ask testers which they prefer. |
| 3 | **Play together.** (a) Pass and play: take turns by zone, one headset, no network: 1 week. (b) A phone or tablet as second player on the same Wi-Fi: 4 to 6 weeks. (c) Two headsets, one table: 6 to 10 weeks. | Families and classrooms; teens, who Meta says are the most active Quest users and prefer playing with others [M8]. | Shipped games pair a headset with phones on local Wi-Fi (Puppet Fever, WREST Versus, Acron) [P1]. | See left. (b) and (c) are not possible in a browser without a server, so they need the fallback engine or a small relay. | Meta's shared anchors need the internet and send room data to Meta [M27]: a departure from "nothing leaves the device". Declaring co-op may require a reporting form [M27] (not verified for same-room play). | Desk check only in the spike; (a) can be tried with testers for free. |
| 4 | **Ride inside HYDRA-1.** The full cockpit mode of section 4. | Players who want the thrill; older players; a strong trailer. | Cockpit games are a staple, mostly rated Moderate [C3]. | 3 to 5 weeks. | Sickness, most of all in the youngest players [C5]. | Day 5: compared directly with the table. |
| 5 | **A mouth you can walk into.** A 3-metre mouth around the player: teeth named as you touch them, the acid curve after a snack shown across a wall of enamel, the five host cities' history on plaques. | Classrooms, museums, dental schools, the charity link (SmileOnU). | XR hygiene teaching is mostly positive in a 2026 review [D3]. But Meta stopped selling its schools and business service in February 2026 [M31], so do not plan on a schools channel. | 3 to 4 weeks on top of the giant mouth. | Needs clear floor space; platform age floors keep out younger pupils. | Not in the spike. Decide after phase 1. |
| 6 | **One engine for everything (Unity or Godot), replacing the plan above.** | Reach: adds Steam Frame and any future headset. | No engine covers all five targets with hands and passthrough today [O8][A22][A23]. | 16 to 24 weeks and a third sim. | The largest upkeep; the least reuse. | Day 8 to 9: the native comparison shows what an engine would buy. |
| 7 | **One new renderer for every Apple device.** Build the Vision Pro renderer so the iPhone, iPad and Mac app can move to it from SceneKit later. | The Apple edition's future. | SceneKit is deprecated and in maintenance [A9]. The Vision Pro pieces (`ShaderGraphMaterial`, `LowLevelMesh`, `LowLevelTexture`) also exist on iOS 18 and macOS 15 [A10]. | 10 to 16 weeks beyond phase 2. | It would raise the iPhone app's minimum from iOS 17 to 18, and must prove 120 Hz with no per-frame allocations. | Not in the spike. Decide after phase 2a. |
| 8 | **Be ready for Meta's VR Glasses on day one** (spring 2027). | A new, older, seated, hands-first audience, as Meta describes it [M8]. | Meta says the store will favour controller-free apps for these owners [M3]. | Near zero if phase 1 is hands-first; the device is $1,299.99 to test on [M3]. | The device's narrower view (70 degrees) may crop a 1 m board (guess). | Design choice, not a spike item. |
| 9 | **Funding or a study partner.** A dental school runs a small study of practice mode; or a grant pays for hardware. | The project's costs and credibility. | Unity for Humanity (Unity projects only) [P3]; US health-research small-business grants of about $314,000 for a first phase, for US small businesses [P3]. | Owner's time. | Grants bring obligations; a study brings data handling, which the app does not do today. | None. A question for the owner. |

<!-- CONTINUE -->
