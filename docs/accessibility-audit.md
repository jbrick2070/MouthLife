# Accessibility audit, 13 December 2026

A code-reading audit of every MouthLife edition, with independent Opus reviews of each. Nothing here was checked with a real screen reader or on a real device unless it says so.

## Store declarations

| Store | What can be declared | MouthLife today |
|---|---|---|
| Apple App Store (iOS, iPadOS, macOS) | Accessibility Nutrition Labels: VoiceOver, Voice Control, Larger Text, Dark Interface, Differentiate Without Color Alone, Sufficient Contrast, Reduced Motion, Captions, Audio Descriptions. A label may be claimed only if the app's common tasks work with it. | **Declare:** Dark Interface, Reduced Motion, Sufficient Contrast, Differentiate Without Color Alone (the last three after the fixes below ship). **Do not declare:** VoiceOver, Voice Control (a game round needs sight and continuous steering), Larger Text (fixed sizes, capped Dynamic Type; the Mac has no text-size setting), Captions (no dialogue or video; the voice coach's one-word cues are already on screen), Audio Descriptions (the city finales are undescribed cutscenes). |
| Microsoft Store (Windows) | The "tested to meet accessibility guidelines" product declaration; the Accessible Games Initiative feature tags apply to Xbox games only for now. | Leave the declaration unchecked until controller menus work everywhere and Narrator, Magnifier and High Contrast have been checked on a real Windows PC (text size and High Contrast styles are now built). |
| Google Play (Android, Wear OS) | No Apple-style labels. The Wear OS quality guidelines (WO-V1 text size, WO-V2 48 dp targets, WO-V14 12 sp text) apply in review. Whether Play still offers listing accessibility tags is unconfirmed (the two reviews disagreed); check in Play Console. | Nothing to declare. |
| Meta Horizon Store (Quest) | No accessibility field. Comfort level, player modes and supported controllers are declared, and the required checks Tracking.2 and Input.7 test what is declared. | Declare controllers only (no hand tracking) until hand play is built. |

## Fixed on 13 December

- **Apple:** Launch Rescue uses dark text on coral (white measured 2.8–4.1:1). The week strip's empty-day ring is raised above 3:1. The Home hint gets a solid card. The rinse cheek pills mark done with a checkmark. Reduce Motion now also stills the colony beacons, sugar crystals and relay beacons, fades the score screen and the Home toast instead of sliding or scaling them, and turns the onboarding page springs off.
- **Web, Android, Windows:** a Text Size setting (Standard, Large, Larger), Ctrl + / Ctrl − / Ctrl 0 zoom on Windows again, Windows High Contrast support, Less Camera Motion now covers every reduced-motion style, a separate Vibration switch (Less Camera Motion no longer turns haptics off), haptic pulses in the 2-Min Brush, empty week days drawn as a 3:1 ring, the 3D view labelled for screen readers, the drag-only thumb pad and decorative emoji hidden from them. The web's Launch Rescue button is white on rose red, about 4.7–6.3:1, so it stays.
- **Wear OS:** fitted text never shrinks below 12 sp or 0.6 of its size (long words wrap instead), with TalkBack on and the app in front the voice coach leaves the quarter number to TalkBack's announcement so it is spoken once (with the wrist down the coach still says it), and the animation setting applies mid-session (the camera zoom snaps when animations are off).
- **Quest:** hand tracking is no longer requested (putting the controllers down froze the game). With no controller the run pauses and asks for the controllers.

## Still open, by size

| Edition | Gap | Size |
|---|---|---|
| Web, Android, Windows | Controller navigation in every menu and the 2-Min Brush (the Windows listing promises Xbox controller play) | M–L |
| Web, Android, Windows | Assist options: a longer or no Pulp Rescue clock, game speed, stronger aim help | M |
| Web, Android, Windows | Voice coach volume and speech rate separate from effects | S |
| Web, Android, Windows | Longer toasts and a recent-messages list; colour-blind palettes; in-app mono | S–M |
| Apple | Larger Text: move fixed sizes to text styles, raise the Dynamic Type cap to AX3, add a Mac text-size setting | M |
| Apple, web | A way to play a round without sight (auto-steer to the next dirty zone), which VoiceOver, Voice Control and switch access all need | L |
| Quest | An in-headset comfort menu (Gentle speed, Porthole, snap angle, Reduce Motion), left-handed swap and a scrub toggle, haptics, a visual germ-approach cue, pause and volume in VR, table height, text size | S–M each |
| Wear OS | Let the running face follow the system text size (the Apple Watch keeps fixed sizes too, so this needs the owner's decision) | M |

## Already strong

Reduced Motion on the Apple, web, Android and Windows editions (follows the system live, plus Less Camera Motion; Quest and Wear OS follow only the system setting); a dark interface throughout; screen-reader labels, live regions and focus handling in menus and the 2-Min Brush; full keyboard and controller rebinding with hold, toggle or automatic scrub; pause anywhere; on-screen words for every spoken cue; the watch's TalkBack semantics, 48 dp targets, crown scrolling and distinct haptic patterns.
