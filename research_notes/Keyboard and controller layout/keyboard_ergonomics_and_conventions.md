# Keyboard Action-Key Placement, WASD Ergonomics, and Ability-Binding Conventions

Context for the report writer: top-down action game on Mac and Windows. Current bindings are WASD or arrows to move, hold Space to scrub (continuous primary), E for Floss (frequent one-shot, aimed), Q for Surge (charged), R for Scan (cooldown reveal), and Esc to pause. On the mouse, click-drag steers and scrubs and right-click flosses. Hands-on play shows that **both E and Q are hard to press while holding WASD**. The owner also proposed a two-handed keyboard scheme: WASD moves and the right hand uses the arrow keys for the four actions, as in The Binding of Isaac.

Source quality: there are no controlled HCI studies of WASD finger reach. The ergonomics evidence is vendor glossaries, journalism, developer blogs and forum consensus, labelled as such below. Game bindings come from the official Riot support page and Apple's shortcut page where possible. Everything else is from third-party control guides, which sometimes disagree, and those conflicts are noted.

## 1. Home position for WASD, and which keys can be pressed without lifting a movement finger

### Takeaway
The usual grip is ring on A, middle on W/S, index on D, thumb on Space, and pinky on Shift/Ctrl (also Tab/Caps). Only thumb keys and pinky keys can be pressed while all four movement keys stay under their fingers. Q and E (also R, F, Z, X, C, 1-4) need the index, middle or ring finger to leave a movement key, which interrupts that direction. That matches the owner's report on both E and Q.

### Cited Findings
- Common placement: index on D (it "can also reach E, F and R"), middle on W and S, ring on A, pinky on Shift and Ctrl, thumb on Space. Placement varies by person. — [Acer Community KB: What are the WASD keys?](https://community.acer.com/en/kb/articles/17098-how-to-use-the-wasd-keys-for-gaming); also [GeeksforGeeks: What Are the WASD Keys?](https://www.geeksforgeeks.org/wasd-keys/) and [Lenovo glossary: WASD](https://www.lenovo.com/sg/en/glossary/wasd/) (vendor glossaries, not ergonomics research)
- The pinky and thumb "can naturally rest on Shift, Ctrl, and the Spacebar." Some players put the ring finger on W/S, or swap the middle finger between W and S. — same Acer, GeeksforGeeks and Lenovo pages; forum variants at [Straight Dope: which fingers do you use with WASD?](https://boards.straightdope.com/t/pc-gamers-which-fingers-do-you-use-with-wasd/386644?page=2)
- PC Gamer ran a 2020s feature on a writer discovering they had been "WASDing wrong", which shows that finger placement varies widely even among experienced players. The article body could not be retrieved, so its specific claims are unverified. — [PC Gamer: I've somehow been WASDing wrong my whole life](https://www.pcgamer.com/ive-somehow-been-wasding-wrong-my-whole-life/)
- ESDF trade-off: moving to ESDF puts the pinky on A and frees Q/W/A for binds within easy reach, but makes Shift/Ctrl a pinky stretch. With WASD, "the shift and control keys tend to fall directly under the pinky." — [Dot Esports: WASD vs ESDF pros and cons](https://dotesports.com/general/news/wasd-vs-esdf-pros-and-cons); [Voltcave: ESDF](https://voltcave.com/esdf/) (vendor blog); [Physics Forums thread](https://physicsforums.com/threads/why-do-some-pc-gamers-prefer-esdf-controls-over-wasd.785440); [keyboard.io community](https://community.keyboard.io/t/wasd-vs-esdf-for-mouse-movement-keys/129)
- Developer blog (2010): the pinky is the weakest finger. W and X are "the weakest keys" for binding because forward movement is almost always held. Avoid the Windows key, Alt+Tab and Alt+F4 as game bindings. — [Game Developer blog, Curtis Turner: ASDF vs WASD/ESDF/Arrow Keys](https://gamedeveloper.com/business/asdf-quot-touch-typing-quot-vs-wasd-esdf-qwes-arrow-keys-control-sticks)
- macOS: Command-Q quits the current app, Command-W closes the front window, Command-H hides the app, Command-M minimises, Command-Tab switches apps, and Command-Space opens Spotlight. Control-Space switches input source. Control-Up Arrow opens Mission Control and Control-Down Arrow shows all windows of the front app. Pressing Command twice can open Type to Siri. — [Apple Support: Mac keyboard shortcuts](https://support.apple.com/en-us/102650)

### Inferences
- Reach map for the standard grip:
  - **Thumb, no movement finger lifts:** Space. Left Alt/Option and left Cmd/Win are physically reachable, but see the hazards below.
  - **Pinky, no movement finger lifts:** Left Shift, Left Ctrl, Tab, Caps Lock. Shift and Ctrl are the most comfortable. Tab and Caps need a short pinky reach.
  - **Needs a movement finger to leave its key:**
    - Q: ring leaves A, or the pinky stretches up and over.
    - E and R: index leaves D, or the middle finger leaves W.
    - F: index leaves D.
    - Z, X, C: ring, middle or index drop down.
    - 1-4: a long reach up.
- E sits directly above D, and the index finger is the one holding D. So every Floss press either drops rightward movement or borrows the middle finger from W/S. Q behaves the same way on the A side. Both are bad fits for a **frequent** action, which is consistent with the owner's report. They are acceptable for **rare** actions, where a short movement interruption doesn't matter.
- **Mac-specific hazard: never bind a gameplay action to left Cmd, even though it is the natural thumb key next to Space.**
  - Cmd+Q quits the app and Cmd+W closes the window. A player holding W who taps Cmd could close the game.
  - Cmd+Tab and Cmd+Space take focus away from the game.
  - Option/Alt is safer on Mac but sits further from the thumb's rest point. On Windows, Alt+Tab and Alt+F4 are the matching hazards.
- **Mac Ctrl plus arrows conflict:** if Ctrl is an action key, a player moving with the arrow keys who holds Ctrl and presses Up or Down triggers Mission Control or App Exposé, per Apple. So Ctrl is fine as an ability key for WASD movers but risky for arrow movers. The game can't intercept these system shortcuts without the player changing System Settings (inference; not verified for full-screen Metal apps).
- Shift is the safest pinky key on both platforms. Ctrl is the second choice: it's safe with WASD, but has the arrow-key conflict above and the Mac Ctrl-click = right-click convention.

### Gaps
- No peer-reviewed study of finger reach or travel time for WASD-adjacent keys was found. All placement claims are convention or opinion.
- Windows Sticky Keys (pressing Shift five times opens a prompt) is a known hazard for rapid Shift tapping, but no official source was retrieved this session. Check Microsoft's documentation before citing it.
- Not verified: whether MacBook keyboards (half-height up/down arrows, Fn/Globe key in the bottom-left corner where desktop keyboards have Ctrl) change pinky reach to Ctrl. On Apple laptop and Magic Keyboard layouts, the bottom-left key is Fn/Globe and Control is one key to the right. Confirm against an Apple layout image.

## 2. How comparable games bind a held primary action plus two or three abilities

### Takeaway
Mouse-and-keyboard action games almost always put the primary action and the most frequent secondary on **left and right mouse buttons**. The next most frequent action goes on **Space or Shift** (thumb or pinky). **Q, E and R are kept for the less frequent abilities** such as cooldowns, ultimates and consumables. When Riot added WASD movement to League of Legends, it moved the most frequent abilities off Q and W onto right-click and Shift. That is direct precedent for the owner's problem.

### Cited Findings
- **League of Legends, classic point-and-click:** right-click moves and attacks, Q/W/E/R are abilities, D/F are summoner spells, and 4 is the trinket. — [League Wiki: Controls and Hotkeys](https://wiki.leagueoflegends.com/en-us/Controls_and_Hotkeys); [Dot Esports: best LoL hotkeys](https://dotesports.com/league-of-legends/news/best-hotkeys-and-keybindings-for-league-of-legends)
- **League of Legends, Keyboard (WASD) input scheme, official defaults:**
  - Left-click is confirm cast. Ability 1 moves to **right-click** and Ability 2 to **Shift**. Ability 3 stays on E and the Ultimate on R.
  - Summoner 1 moves to Q, Summoner 2 is F, C cancels a cast, and WASD moves.
  - Riot says the scheme exists so new players can use controls they know from other games. Bindings are independent per scheme.
  - Source: [Riot Support: League of Legends Keyboard (WASD) Input FAQ](https://support.riotgames.com/en-us/league-of-legends/gameplay/league-of-legends-keyboard-wasd-input-faq) (page dated May 4, 2026). The wiki also notes the Q ability moved to right-click and W to Left Shift. — [League Wiki: Directional Movement](https://wiki.leagueoflegends.com/en-us/Controls_and_Hotkeys/Directional_Movement)
- **Overwatch 2:** left mouse is primary fire and right mouse is secondary fire. Ability 1 is **Left Shift**, Ability 2 is E, and the Ultimate (the rarest, meter-gated action) is Q. Space jumps and Ctrl crouches. — [GameNGuides: Overwatch 2 controls](https://www.gamenguides.com/overwatch-2-controls-and-shortcuts-guide); [TutorialTactic: Overwatch shortcuts](https://tutorialtactic.com/blog/overwatch-2016-shortcuts/)
- **Hades / Hades II:** Attack is left mouse and Dash is Space. In Hades II, Special is right mouse and Cast is Q. Guides and the fan wiki recommend putting Special on right mouse and Cast on "a more accessible key" in the original game, where Special defaulted to Q. — [Hades Wiki (Fandom): Controls](https://hades.fandom.com/wiki/Controls) (search snippet; page fetch blocked); [Hades II Fextralife: Controls](https://hades2.wiki.fextralife.com/Controls); [Deltia's Gaming: Hades 2 best keyboard controls](https://deltiasgaming.com/?p=356362). Conflict: no source gave Hades 1's Cast default clearly.
- **Enter the Gungeon:** left mouse shoots, **right mouse dodge-rolls** (with a direction held), R reloads, Q uses a Blank, and Space uses the active item. Conflict: ludo.guide lists roll on Space/Shift and active item on Q, which may be a different preset or version. — [Magic Game World: Gungeon controls](https://www.magicgameworld.com/enter-the-gungeon-pc-controls-key-bindings/); [Yekbot](https://www.yekbot.com/enter-the-gungeon-controls-key-bindings-settings/); [ludo.guide](https://www.ludo.guide/guide/enter-the-gungeon/getting-started/controls-ui); [Gungeon wiki: Dodge Roll](https://enterthegungeon.wiki.gg/wiki/Dodge_Roll_(Move))
- **Hotline Miami (1 and 2):** WASD moves, left click attacks, right click picks up or throws, middle click locks on, and **holding Shift** free-aims. In HM2, Space executes downed enemies. Laptop players complain that lock-on needs a middle mouse button. — [ludo.guide HM1](https://www.ludo.guide/guide/hotline-miami/command-action); [ludo.guide HM2](https://www.ludo.guide/guide/hotline-miami-2-wrong-number/command-action); [eTeknix review](https://eteknix.com/hotline-miami-pc-review/3); [itch.io comment](https://itch.io/post/10003152)
- **Path of Exile 2 (WASD movement added):**
  - Left, middle and right mouse are Skills 1-3. Space dodge-rolls. Further skills go on Q, E, R (plus C/V per Game8, or Q-W-E-R-T per another guide). Holding Ctrl opens a secondary bar.
  - Guides warn that a high-priority skill on W while using WASD causes accidental movement.
  - A forum player argues that more than about three skills "directly interferes with movement" under WASD.
  - Sources: [Game8](https://game8.co/games/Path-of-Exile-2/archives/491563); [Switchblade Gaming](https://www.switchbladegaming.com/path-of-exile-2/keybinds-guide-3/); [Magic Game World](https://www.magicgameworld.com/?p=119296); [Steam discussion](https://steamcommunity.com/app/2694490/discussions/0/598514132636928618). Guides conflict on the exact letters.
- **Diablo IV:** at its 2019 BlizzCon reveal, the primary skill was on left mouse, with remappable slots. That is a preview, not confirmed shipped defaults. — [TechSpot](https://www.techspot.com/news/84193-blizzard-has-ui-tweaks-diablo-iv-including-expanded.html)
- **The Binding of Isaac (Rebirth/Repentance):**
  - WASD moves and arrows shoot in the pressed direction.
  - Space uses the active item, E places a bomb, and Q uses a pill or card. Holding Ctrl drops a trinket.
  - Holding R restarts. Rebinding is only available from the main menu.
  - Sources: [StrategyWiki: Repentance Controls](https://strategywiki.org/wiki/The_Binding_of_Isaac:_Repentance/Controls); [TutorialTactic: Isaac shortcuts](https://tutorialtactic.com/blog/binding-of-isaac-rebirth-shortcuts/); [G2A guide](https://www.g2a.com/news/features/the-binding-of-isaac-rebirth-keyboard-or-controller-controls-guide/)
- **Brotato (survivors-like):** weapons fire automatically, the player mostly just moves, and manual aim is optional. — [EarlyGuides: Brotato combat](https://earlyguides.com/brotato/combat); [Steam discussion](https://steamcommunity.com/app/1942280/discussions/0/3488628040293015672)

### Inferences
- **Frequency-to-key pattern across these games**, from most to least frequent:
  1. Primary held or spammed action: left mouse.
  2. Most frequent secondary: right mouse (Hades II Special, Gungeon roll, League WASD Ability 1, Overwatch secondary).
  3. Next: Space or Shift (Hades dash, Overwatch Ability 1, League WASD Ability 2, Hotline Miami aim).
  4. Then E, then R or Q for cooldowns, ultimates and consumables (Overwatch ultimate on Q, Isaac pill on Q, Gungeon blank on Q).
- **Games that keep frequent actions off Q and E:** Hades (attack LMB, dash Space, special RMB), Enter the Gungeon (shoot LMB, roll RMB), Hotline Miami (all mouse plus Shift/Space), League WASD (top two abilities on RMB and Shift), and Brotato (auto-attack). Overwatch and Isaac put only rare or meter-gated actions on Q.
- **Mapped onto this game:**
  - Floss (frequent, aimed, one-shot) fits the "right mouse plus Shift/Space" tier. It already has right-click. The open question is its keyboard key, and precedent points to **Shift** (League WASD and Overwatch both put a frequent ability there).
  - Surge (charged) and Scan (cooldown) are the infrequent tier, where Q/E/R is conventional and acceptable.
  - Scrub on held Space matches Space as the thumb's held key. Hades and Gungeon instead put the primary on left mouse and use Space for a burst action. This game already has left-click-drag scrubbing for mouse players.

### Gaps
- Minecraft, Apex Legends, Stardew Valley, Vampire Survivors and Dota 2 defaults were not retrieved this session, so don't cite their bindings from these notes. Commonly known but unverified here: Apex tactical on Q and ultimate on Z, Minecraft LMB/RMB with Space jump, Shift sneak and Ctrl sprint, Vampire Survivors movement only.
- No official Hades 1 control documentation was retrieved. The fandom page returned HTTP 402.
- The PC Gamer article on PoE 2's WASD rework could not be read past its headline.

## 3. Keyboard-only and arrow-key schemes, including the owner's "WASD moves, arrows act" proposal

### Takeaway
There are two keyboard-only conventions:
- **Arrows move, Z/X/C act** (Celeste).
- **WASD moves, arrows act** (Isaac and itch twin-stick shooters).

In the second scheme, the arrows are almost always **four directions of one held action** (shoot up, down, left or right), not four different abilities. Isaac keeps its other actions (bomb, item, pill) on E, Space and Q. No source was found for a game that maps four *distinct* abilities to the four arrows.

### Cited Findings
- **Celeste:** arrows move, C jumps, X dashes, Z grabs. Z also jumps by default per a commenter. Some players expect Z for jump. Controls are rebindable under Accessibility. — [itch.io post](https://itch.io/post/1241795); [itch.io post](https://itch.io/post/6021855); [Celeste v1.4.0.0 changelog](https://maddymakesgamesinc.itch.io/celeste/devlog/237097/v1400-changelog); [speedrun.com binding guide](https://www.speedrun.com/celeste/guides/02hpu). One guide suggests WASD plus J/K/Space as an alternative. — [Magic Game World](https://www.magicgameworld.com/?p=147653)
- **Isaac:** WASD moves, arrows shoot in the pressed direction (held to keep firing), and E/Space/Q handle bomb, active item and pill. — [StrategyWiki](https://strategywiki.org/wiki/The_Binding_of_Isaac:_Repentance/Controls); [TutorialTactic](https://tutorialtactic.com/blog/binding-of-isaac-rebirth-shortcuts/)
- **Small itch.io twin-stick games** use "WASD to move, arrow keys to shoot." One player wished the two were swapped, so handedness preference varies. — [Neon Shooter (itch.io)](https://flaming910.itch.io/twin-stick-shooter); [itch.io comment](https://itch.io/post/6528365); other games instead offer "WASD or arrows" for movement with mouse aim ([Akimbo](https://moonspod.itch.io/akimbo)). Keyboard-only aiming is reported as "really hard" in a one-stick shooter. — [One Stick Shooter](https://cerosware.itch.io/one-stick-shooter)
- **Overwatch laptop players** discuss remapping for laptops without a mouse. — [Blizzard forums: best OW2 keybindings on laptop](https://us.forums.blizzard.com/en/overwatch/t/best-overwatch-2-keybindings-on-laptop/860429)
- **Rebinding conflicts:** in PoE 2, a skill bound to a movement key under WASD causes accidental repositioning. — [Switchblade Gaming](https://www.switchbladegaming.com/path-of-exile-2/keybinds-guide-3/)
- **macOS:** Control-Up opens Mission Control and Control-Down opens App Exposé. — [Apple Support](https://support.apple.com/en-us/102650)

### Inferences
- **Evaluating "WASD moves, arrows = scrub / Floss / Surge / Scan":**
  - **Pros:**
    - No movement finger ever lifts, because the right hand does all actions.
    - Four keys under four right-hand fingers in an inverted T are easy to learn.
    - It works without a mouse, which suits laptops.
  - **Cons:**
    1. It departs from the genre's arrow semantics, where arrows mean direction (Isaac fire direction, Celeste and Gungeon-style movement). Players may press Left expecting leftward Floss.
    2. Arrows can no longer be an alternate *movement* scheme in the same preset. Arrow movers, often left-handed or laptop players, need a separate preset, for example arrows move plus Z/X/C/V or right-hand keys for actions.
    3. The right hand leaves the mouse, so it is a mouse-free preset, not a replacement for mouse play.
    4. Holding scrub on an arrow ties up one right-hand finger. The inverted-T grip (index on Left, middle on Down/Up, ring on Right) leaves Up and Down shared by the middle finger, like W/S. So holding Down for scrub while tapping Up for another action uses the same finger. Put the held action on the key the hand can hold while still reaching the others. Left or Right under index or ring is better than Up or Down.
    5. Floss is *aimed*. With arrows as action keys, aim must come from movement direction or auto-target, since there is no mouse.
- **Conventional alternative that keeps fingers on WASD:**
  - Thumb holds Space for scrub.
  - Pinky taps Shift for Floss (precedent: League WASD Ability 2, Overwatch Ability 1).
  - Q or E for Surge, and R (or E) for Scan, since these are infrequent.
  - Mouse unchanged: left-drag scrubs, right-click flosses.
- Option for charged Surge: hold-to-charge on a pinky key (Ctrl or Tab) avoids holding Q with a finger that is also needed for A. Ctrl has the Mac arrow-mover conflict noted above.
- Laptop variant: same as above. Laptops have no extra mouse buttons, so the mouse needs to stay optional (keyboard covers everything). Avoid middle-click, as the Hotline Miami laptop complaints show. Never use Cmd or Fn as action keys on Mac.

### Gaps
- No usability study or postmortem comparing "arrows as ability keys" with "arrows as aim" was found.
- No data on how many players use arrows rather than WASD for movement.
- MacBook arrow-key size (half-height up/down) and its effect on holding an arrow for long periods was not verified with an Apple source.

## 4. Hold versus press for a continuous action, and repeated-press fatigue

### Takeaway
Accessibility guidelines say to **avoid required holds, or offer a toggle**, and to **avoid repeated presses**. Genre convention is that a continuous primary action is held (Isaac arrows, mouse fire), while Brotato-style auto-attack removes the input entirely. For scrub on Space: offer hold as the default, with a toggle or auto option in settings, and never require mashing.

### Cited Findings
- Game Accessibility Guidelines:
  - Intermediate: "Avoid / provide alternatives to requiring buttons to be held down" and "Avoid repeated inputs (button-mashing/quick time events)."
  - Basic: "Allow controls to be remapped / reconfigured" and "Ensure controls are as simple as possible, or provide a simpler alternative."
  - Also "Ensure that all key actions can be carried out by digital controls," "Ensure that multiple simultaneous actions (eg. click/drag or swipe) are not required" (supplementary only), and "Support more than one input device."
  - Source: [Game Accessibility Guidelines: full list](https://gameaccessibilityguidelines.com/full-list/)
- Precedents for continuous actions:
  - Isaac fires continuously while an arrow is held. — [StrategyWiki](https://strategywiki.org/wiki/The_Binding_of_Isaac:_Repentance/Controls)
  - Brotato auto-fires, so the player only moves, with optional manual aim. — [EarlyGuides](https://earlyguides.com/brotato/combat); [Steam discussion](https://steamcommunity.com/app/1942280/discussions/0/3488628040293015672)
  - Hotline Miami uses a *held* Shift for free aim. — [ludo.guide HM1](https://www.ludo.guide/guide/hotline-miami/command-action)
- League locks the input scheme early in a match, and bindings can be set per champion or globally. That shows a major game treating scheme presets as player-selectable. — [Riot Support](https://support.riotgames.com/en-us/league-of-legends/gameplay/league-of-legends-keyboard-wasd-input-faq)

### Inferences
- **Held Space for scrub** is ergonomically sound: the thumb's resting key is held while the four fingers move. The guideline asks for an alternative, though: a "toggle scrub" or "auto-scrub while moving" setting.
- **Click-drag** as the only mouse path would conflict with the "no simultaneous actions required" guideline, but the keyboard path satisfies it.
- **Floss as a frequent one-shot** risks repeated-press fatigue if spammed. Consider letting a held key repeat at the action's natural rate, which turns mashing into holding. That is still subject to the hold guideline, so offer both.
- **Charged Surge** (hold to charge, release to fire) is a required hold. Offer a tap-to-start, tap-to-release alternative.
- **Remapping:** any default should be fully remappable (a Basic-tier guideline), and Isaac's "rebind only from main menu" limitation is a known pain point to avoid.

### Gaps
- No quantitative data (RSI risk, fatigue curves) on holding the spacebar versus toggling for game sessions of this length was found.
- No developer postmortem or GDC talk specific to hold-versus-toggle for a primary action was retrieved.
