# MouthLife VR: follow-up brief (round 2)

The owner read your first design and made these decisions. Revise your design to fit them. The
repository copy is at the same path as before
(`/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/ml-latest`).
Do not write code and do not change any repository file.

## Owner decisions

1. **A standalone Quest app.** Its own Horizon Store listing, separate from the phone, Mac, web
   and Windows apps, with most of the same features. **No Sync Codes** and no progress link to the
   other apps: one save on the headset. It is still built from the web code in `src/` (WebXR)
   unless the trial forces the native fallback. Drop any design that depends on progress or rewards
   coming from the phone or watch.
2. **Every city, and more to come.** The first release has all the cities in `src/worlds/` (not
   Toronto only), and the owner may add new cities later. Your tabletop and cockpit must work for
   every city's layout (start point, travel direction, gap direction, wall plan, finale), and a new
   city must work in VR without bespoke VR work. Say what a city needs to provide (if anything) for
   VR, and what the cockpit does in tight or unusual layouts.
3. **Brushing and flossing on the headset, as practice on a virtual mouth.** Not real teeth with
   the headset on. Design **flossing practice** in the same detail as brushing (neither of you
   designed it): guiding floss between teeth, the C-shape around each tooth, below the gumline,
   what controllers and hands can really do, and how it follows the brushing coach's order
   (brush, the 45-second floss step, rinse; `src/config/brushCoach.ts`).
4. **Practice can earn rewards inside the Quest app's own save,** because nothing leaves the
   headset and it cannot touch real brushing records. It must be honestly named practice. Design
   what it earns and how that connects to the city game, without making practice feel like a chore
   or punishing anyone.
5. **No separate Windows PC VR app** for now.

## What to deliver

A revised design document in Markdown, complete on its own (not a diff), about 4,000 to 6,000
words, keeping your first document's eight sections and adding:

- a section on **all cities and adding new ones** (with a short table: each current city and how
  the tabletop and cockpit handle it);
- a section on **flossing practice**;
- a section on **the practice reward loop** in the standalone save;
- a revised **first-release scope** list and a revised **two-week trial**.

Update your questions for the owner to the ones still open. Mark guesses as (guess).
