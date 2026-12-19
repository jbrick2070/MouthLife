# The scene standard

The owner, 2026-12-18: "there should be a standard: this is our scene, the center of the scene at such and such time frame
is x, and focus on that." It holds on every platform: web, Android, Windows, iPhone, iPad and Mac.

## The rules

1. **One subject at a time.** Every moment of a show has one named subject. Everything else supports it.
2. **In the middle of the free space.** The free space is the screen without the words, buttons and safe areas. The
   subject's middle is at its middle, not at the screen's.
3. **It fills it.** The subject is as large as the free space allows, on every screen shape. A large empty area above or
   below it is a fault.
4. **A change of subject is quick.** While the camera turns from one to the next something lit is in the middle: never
   more than half a second with nothing there.
5. **Real 3D close up.** What the camera comes close to is a full model, not a flat drawing or a light copy.
6. **Checked by a test** that measures it on a phone and a tablet held upright, on a computer, and on a phone held
   sideways, and looked at in pictures of each before it ships. With Reduce Motion the same subjects are shown as still
   views with cuts.

## The cosmic opening

| Beat | Subject | Where | Checked by |
|---|---|---|---|
| 1 | The crystal | Middle of the free space: above the card, or beside it on a phone held sideways | `brushCamera.test.ts`, `BrushCameraTests.swift` |
| 2 | The hardness line-up | The same | The same |
| 3 | Fluorapatite | The same | The same |
| 4 | The Earth | The same | The same |

## A city's ending

Show time in seconds. The flight comes before 0, in seconds too, when the city's models are there (not at the low quality
level, where the show starts at 0 with the flat drawing).

| Time | Subject | Where | Checked by |
|---|---|---|---|
| -12.5 to -7.9 | First landmark, flown round | Middle | `finaleTour.test.ts` |
| -7.9 to -3.3 | Second landmark, the other way round | Middle | The same |
| -3.3 to 1.3 | Third landmark | Middle | The same |
| 1.3 to 5.5 | Fourth landmark | Middle | The same |
| 5.5 to 7 | The ship, on the way to the skyline | Near the middle | Looked at |
| 7 to 13.5 | The whole skyline, passing | Middle of the lower half, the fireworks in the sky over it | `finaleFraming.test.ts` |
| 14 to 16.5 | The city's sign | Middle | The same (its width on an upright phone); its place looked at |
| 16.5 to 19.5 | The prize piece | Middle | Looked at |
| 19.5 to 22 | The Starlight Sparkle, taking the piece | Middle | Looked at |
| 22 to 26 | The mountain and the ship climbing it | Middle, the summit in the top third | `finaleFraming.test.ts` (an upright phone) |
| 26 to 30 | The ring of teeth, and through it | Middle | The same (an upright phone, from side to side) |

| City | The four landmarks |
|---|---|
| Toronto | Streetcar, City Hall, stadium, CN Tower |
| New Orleans | Riverboat, French Quarter townhouse, trumpet, cathedral |
| Tokyo | Pagoda, round neon building, art deco tower, Tokyo Tower |
| Accra | Lighthouse, lodge, memorial, Black Star Gate |
| Station Aurora | Module, astronaut, cupola, Skylab |

## The grand ending

No test measures these yet; they are looked at.

| Time | Subject | Where |
|---|---|---|
| 0 to 8 | The Starlight Sparkle, taking its five pieces | Middle |
| 8 to 12 | The finished tooth | Middle |
| 12 to 52 | Each city in turn, with the tooth over it | The city in the lower half, the tooth in the upper |
| 52 to 72 | The tooth's face, and the hug | Middle |

## Adding or changing a scene

Write its row here first: time, subject, where. Then set the camera, add the measurement to the test named in the row, and
look at pictures of it on each screen shape.
