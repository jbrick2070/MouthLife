# MouthLife wording review: Gemini 4 Neon (30 November 2026)

Benchmarked against Apple's iOS 27.2 and watchOS 27.2 translations, Apple's Human Interface Guidelines, and the store pages of Apple Health, Fitness, Mindfulness and four toothbrush apps. **Outcome:** a change shipped only where Claude Opus agreed (directly, after Neon replied, or as a reworded version Neon accepted); all disputes were settled that way, so no tie-break was needed. The tables below are Neon's first proposals. Each language was capped at 35 changes (English 40), so more may exist. A script confirmed that every row below quotes a real string; the meaning of the translations has not been checked by a native speaker.

**Known problem:** the English proposal for the Apple Health caption adds "Set by a grown-up", but that switch has no grown-up question. Drop that phrase.


## English (8 errors, 30 changes)

| Type | Now | Proposed | Why |
|---|---|---|---|
| wrong | Next Scale | Next | Shown as the primary button on beats 1–3 of the first-launch intro (dying stars, hardness scale, acid paradox), where "Scale" makes no sense on beats 1 and 3. |
| wrong | Needs {0} Brush Stamps, or clear the world before it | Needs {0} Habit Stamps, or finish the city before it | Uses two inconsistent terms on a single-line Home caption: "Brush Stamps" instead of "Habit Stamps", and "world" instead of "city". |
| wrong | TAP TO RESUME | Resume | Says "TAP" even on Mac (where users click), shouts in all caps, and adds unnecessary words to a button that already shows a play icon. |
| wrong | For grown-ups: a gentle nudge at these times. | Sends a gentle morning and evening reminder. Set by a grown-up. | Shown below the Brush Reminders toggle even when reminders are off and the time pickers are hidden, leaving "at these times" referring to nothing on screen. |
| wrong | PROCEDURAL AVAUDIOENGINE SYNTH | Sound | Exposes an internal Apple framework name (AVAudioEngine) and developer jargon in all caps as a visible Settings section header, clashing with the Title Case "Brushing" header above it. |
| wrong | For grown-ups: each brush is saved to Health. | Saves each brush to Apple Health. Set by a grown-up. | States "each brush is saved" as fact even when the Apple Health switch is off; phrasing it as what the setting does when turned on fixes the contradiction and names "Apple Health" consistently. |
| wrong | Upgrades unlock when you earn Brush-Along Habit Stamps or clear worlds. You can also buy them with Fluoride Ions. | Upgrades unlock when you earn Habit Stamps from 2-Min Brush or finish cities. You can also unlock them with Fluoride Ions. | Uses retired "Brush-Along" and inconsistent "worlds" (instead of "cities"), and "buy them" can sound like in-app purchases in a free, zero-IAP Kids app. |
| wrong | 🤝 Volunteer on a Clinic | 🤝 Volunteer at a Clinic | Grammatical error in English ("on a Clinic" instead of "at a Clinic"); the adjacent charity link in CharityInfo.swift already uses "Volunteer at a Clinic". |
| awkward | 🪥 2 min Brush • Pick | 🪥 2-Min Brush • Floss | Standardizes the primary Home button to "2-Min Brush" (matching Settings, How to Play, and the intro card) and replaces unclear "Pick" with "Floss", which is immediately understood and works for both floss picks and string floss. Update the matching un-emojied constant in BrushCoachSystem.swift / brushCoach.ts as well. |
| awkward | 🪥 2 min Brush • Pick • Rinse | 🪥 2-Min Brush • Floss • Rinse | Matches the rinse-off Home hero button, fixes inconsistent "2 min" casing/hyphenation, and replaces ambiguous "Pick" with "Floss". Update the matching constant in BrushCoachSystem.swift / brushCoach.ts as well. |
| awkward | Time Your Real Brush | Brush Your Real Teeth | "Real Brush" sounds like timing a physical toothbrush object rather than brushing your teeth; "Brush Your Real Teeth" is verb-led, immediately clear to a 6-year-old, and matches the body text underneath. |
| awkward | Dive Into Your Arch | Get Started | "Arch" is dental jargon unfamiliar to young readers, and this button finishes the first-launch intro to open Home rather than starting a city dive. |
| awkward | Claim +{0} F⁻ Bask | Claim +{0} Ions | Combines a chemical ion symbol ("F⁻") and cryptic noun "Bask" on a top-bar Home button; "Claim +{0} Ions" is shorter, plain, and matches the currency name. |
| awkward | ⚠️ Sticky treat acid! • Brush-Along or Dive to heal | ⚠️ Treat acid! • 2-Min Brush or Dive to clean | Uses the retired feature name "Brush-Along" instead of "2-Min Brush", and "clean" is clearer and more accurate than "heal" for washing away acid. |
| awkward | 🫧 Rub {0} sugar splat{1} off the 3D teeth — or Brush-Along / Dive to clear! | 🫧 Rub {0} sugar spot{1} off the teeth, or use 2-Min Brush or Dive! | Replaces retired "Brush-Along" with "2-Min Brush", drops tech jargon "3D", and aligns "sugar spot{1}" with "Sugar spots polished!" on Home. |
| awkward | Arch Hub | Home | "Arch" is dental jargon and "Hub" clashes with the guide's "Home screen" and "Welcome home"; pairing the house icon with "Home" is universal and clear for ages 6+. |
| awkward | 🦷 Fresh Mint Smooth Bask! +{0} F⁻{1} | 🦷 Great job! +{0} Fluoride Ions{1} | "Fresh Mint Smooth Bask!" is confusing game jargon at the main post-brush celebration, and "F⁻" is a chemistry symbol unfamiliar to kids; "Great job!" is warm, immediate, and Apple-standard. |
| awkward | 💜 Fluoride Rinse Seal! +{0} F⁻ • Spit out, no water for 30 min! | 💜 Rinse done! +{0} Ions • Spit out and skip water for 30 minutes. | "Fluoride Rinse Seal!" is clunky compound jargon, "F⁻" is a chemistry symbol, and writing the 30-minute instruction as a complete calm sentence reads more clearly for kids and parents. |
| awkward | ASMR Scrub & Glass-Harp SFX | Sound Effects | "ASMR", "Glass-Harp", and "SFX" are jargon and overly clever for a Settings volume slider; "Sound Effects" is immediately clear to ages 6 through adults. |
| awkward | HOST PROFILE | Profile | "Host" refers to the five city characters in the game, not the player, and all caps is inconsistent with the "Brushing" section header in Settings. |
| awkward | Skin Tone Swatch | Skin Tone | "Swatch" is design-tool jargon unnecessary when picking a player skin tone; "Skin Tone" is already in the string table and is cleaner. |
| awkward | Save & ML2: Sync | Sync & Backup | Exposes the internal serialization prefix "ML2:" (with a stray colon) in a visible sheet title; "Sync & Backup" is plain and immediately clear. |
| awkward | Paste Clipboard | Paste | "Paste Clipboard" is unidiomatic English (you paste from the clipboard); a single clear verb matches standard Apple button labels. |
| awkward | Only for brushers aged 6 and up. | Only for ages 6 and up. | "Brushers aged 6 and up" sounds stiff in U.S. English and differs from "ages 6 and up" on the Settings toggle right behind this Grown-Up Gate. |
| style | 🌱 Good try! +{0} F⁻ • Brush the whole 2 minutes to earn a Habit Stamp. | 🌱 Good try! +{0} Ions • Brush for a full 2 minutes to earn a Habit Stamp. | Replaces the chemistry symbol "F⁻" with plain "Ions" and adopts Apple's natural phrasing "for a full 2 minutes" while preserving the kind, non-punitive tone. |
| style | Time to brush! 🦷 | Time to brush! | Trailing emoji adds visual clutter on Lock Screen and Apple Watch notifications and is spoken awkwardly by Siri Announce Notifications and VoiceOver ("tooth"). |
| style | Time to brush before bed! 🌙 | Time to brush before bed! | Removes the trailing moon emoji so the reminder stays clean on iPhone and Apple Watch and reads naturally aloud with Siri and VoiceOver. |
| style | Notifications are off for MouthLife. A grown-up can allow them in Settings. | Notifications are off. A grown-up can turn them on in Settings. | Removes the redundant app name inside Settings and uses Apple's standard phrasing "turn on" rather than "allow" for a Settings switch. |
| style | Health access is off. A grown-up can turn it on in Settings → Privacy & Security → Health → MouthLife. | Health access is off. A grown-up can turn it on in Settings > Privacy & Security > Health > MouthLife. | Apple's own iOS Settings paths use ">" rather than "→" between navigation levels. |
| style | Not now | Not Now | Used as the dismiss button on the Grown-Up Gate, Apple Health alert, Sync Restore sheet, and How to Play offer; Title Case matches sibling buttons like "Yes, Save to Health" and "Done". |

## Spanish (12 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | 🪥 2 min Brush • Pick | 🪥 2 min: Cepilla • Limpia | 🪥 2 min: Cepilla • Hilo | On Home's hero button, 'Pick' (floss pick) was translated as generic 'Limpia', hiding the flossing step. |
| wrong | 🪥 2 min Brush • Pick • Rinse | 🪥 2 min: Cepilla • Limpia • Enjuaga | 🪥 2 min: Cepilla • Hilo • Enjuaga | Same mistranslation of 'Pick' as 'Limpia' on Home's hero button when rinse is enabled; 'Hilo' is clearer and shorter. |
| wrong | Pick | Palillo | Con mango | In the 2-Min Brush [Pick \| String] floss toggle, bare 'Palillo' means a wooden toothpick rather than a floss pick; 'Con mango' pairs clearly with 'Hilo' and stays compact. |
| wrong | 🪥 2m Brush | 🪥 Cepillado 2m | 🪥 Cepilla 2 min | '2m' reads as 2 meters in Spanish; 'Cepilla 2 min' uses an action verb and proper time unit in the same character budget. |
| wrong | Turn drag-to-steer on or off | Activar o desactivar arrastrar para girar | Activar o desactivar guiar al arrastrar | Mistranslates 'steer' as 'girar' (rotate the view) instead of 'guiar' (steer HYDRA-1); conflicts with 'Guiar con el dedo' and 'Guiar: SÍ/NO'. |
| wrong | Escape | Escapar | Esc | Keyboard key name mistranslated as the verb 'to flee/escape'; on Spanish keyboards the key is 'Esc'. |
| wrong | Space | Space | Espacio | Left untranslated in English, inconsistent with 'WASD + Clic/Espacio: Cepillar'. |
| wrong | Pause / Resume (Space) | Pausar / Reanudar (Space) | Pausar / Reanudar (Espacio) | Untranslated English key name '(Space)' in the 2-Min Brush / stage shortcut label. |
| wrong | Pause pacer (Space) | Pausar guía (Space) | Pausar temporizador (Espacio) | Untranslated '(Space)' and inconsistent 'guía' instead of 'temporizador' for the brushing timer. |
| wrong | Resume pacer (Space) | Reanudar guía (Space) | Reanudar temporizador (Espacio) | Untranslated '(Space)' and inconsistent 'guía' instead of 'temporizador'. |
| wrong | Saliva Stasis | Saliva estancada | Saliva en calma | 'Estancada' connotes foul/stagnant water, contradicting MouthLife's gentle, protective offline stasis mechanic. |
| wrong | Clean the pulp room to 85% before time runs out. If time runs out, the tooth gets a safe patch. You never lose it. | Limpia la cámara de la pulpa hasta un 85% antes de que acabe el tiempo. Si se acaba, el diente recibe un punto seguro. Nunca lo pierdes. | Limpia la cámara de la pulpa hasta el 85% antes de que acabe el tiempo. Si se acaba, el diente recibe un parche protector. Nunca lo pierdes. | Mistranslates 'safe patch' as 'un punto seguro' ('a safe dot/point') instead of the glossary term 'parche protector' used on the rescue result banners. |
| awkward | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | El progreso, los sellos de cepillado y los ajustes se guardan solo en este dispositivo. El código de sincronización o el archivo de copia se crean en el dispositivo, y solo tú puedes copiarlos a tus otros dispositivos. Un adulto puede borrar todos los datos guardados en cualquier momento con “Borrar progreso”. En el iPhone, un adulto puede elegir guardar cada cepillado en Apple Salud; MouthLife nunca lee datos de salud. | El progreso, los sellos de hábito y los ajustes se guardan solo en este dispositivo. El código de enlace o el archivo de copia se crean en el dispositivo, y solo tú puedes copiarlos a tus otros dispositivos. Un adulto puede borrar todos los datos guardados en cualquier momento con “Borrar progreso”. En el iPhone, un adulto puede elegir guardar cada cepillado en Apple Salud; MouthLife nunca lee datos de salud. | Privacy Policy breaks consistency with Settings and glossary by calling Habit Stamps 'sellos de cepillado' and Sync Code 'código de sincronización'. |
| awkward | ☁️ Have a Sync Code? | ☁️ ¿Tienes un código de sincronización? | ☁️ ¿Tienes un código de enlace? | Inconsistent with glossary ('Código de enlace') and the other 11 Sync Code strings in Settings. |
| awkward | Have a Sync Code? | ¿Tienes un código de sincronización? | ¿Tienes un código de enlace? | Inconsistent with glossary ('Código de enlace') and surrounding Settings labels. |
| awkward | Paste the Sync Code from your other phone or computer to bring your progress here. | Pega el código de sincronización de tu otro teléfono o computadora para traer tu progreso aquí. | Pega el código de enlace de tu otro teléfono o computadora para traer tu progreso aquí. | Inconsistent with glossary ('Código de enlace') and the Import/Copy buttons on the same screen. |
| awkward | Copied ML2: Sync Code to clipboard! | ¡ML2: Código de enlace copiado al portapapeles! | ¡Código de enlace ML2 copiado al portapapeles! | Awkward leading 'ML2:' splits the Spanish sentence; matches the already-fixed checkmark twin '✓ ¡Código de enlace ML2 copiado al portapapeles!'. |
| awkward | Copy Current ML2: Code | Copiar código ML2: actual | Copiar código ML2 actual | Stray colon mid-phrase breaks reading flow on a Settings button. |
| awkward | Save & ML2: Sync | Guardar y enlazar ML2: | Guardar y enlazar ML2 | Dangling trailing colon looks like an unfinished label in a Settings header. |
| awkward | Reduced Shake: OFF | Menos vibración: NO | Menos vibración: DESACTIVADO | Mismatches its ON pair ('✓ Menos vibración: ACTIVADO') in Settings. |
| awkward | Only for brushers aged 6 and up. | Solo si quien se cepilla tiene 6 años o más. | Solo a partir de 6 años. | Unnecessarily wordy on the Settings rinse toggle; 'Solo a partir de 6 años.' is concise, clear and idiomatic. |
| awkward | Tap timer to Pause or Resume | Toca el reloj para pausar o seguir | Toca el temporizador para pausar o reanudar | Uses 'reloj' ('clock/watch') and 'seguir' instead of 'temporizador' and Apple's 'reanudar'. |
| awkward | Time Your Real Brush | Mide tu cepillado real | Cronometra tu cepillado real | 'Mide' sounds like measuring physical length; 'Cronometra' clearly conveys timing a 2-minute brush and matches existing copy. |
| awkward | 🦷 100% MIRROR-SMOOTH BASK RESTORED! | 🦷 ¡100% BRILLO SUAVE DE ESPEJO RESTAURADO! | 🦷 ¡BRILLO DE ESPEJO AL 100% RESTAURADO! | '100% BRILLO SUAVE DE ESPEJO' is a literal word-order calque from English. |
| awkward | 🦷 Closer to Zip | 🦷 Acércate para usar Lanzahilo | 🦷 Acércate más | 30 characters vs 16 in English; too long for the compact stage action button. |
| awkward | Gum Comfort {0}% • Sweep Gently | Encías cómodas {0}% • Cepilla suavemente | Cuidado de encías {0}% • Cepilla suave | 'Encías cómodas' ('comfortable gums') is a literal calque; 'Cuidado de encías' is natural Spanish and slightly shorter. |
| awkward | {0}x Synergy! | ¡Sinergia {0}x! | ¡Combo {0}x! | 'Sinergia' is corporate/academic jargon for ages 6+; 'Combo' is plain and already used in 'Cepillado suave y combos'. |
| style | ▶ Resume | ▶ Continuar | ▶ Reanudar | Inconsistent with 'Resume' ('Reanudar') and 'Resume Game' ('Reanudar juego') and Apple's iOS/watchOS term. |
| style | ▶ TAP TO RESUME | ▶ TOCA PARA CONTINUAR | ▶ TOCA PARA REANUDAR | Aligns the paused 2-Min Brush pill with Apple's 'Reanudar' and the rest of the app. |
| style | TAP TO RESUME | TOCA PARA CONTINUAR | TOCA PARA REANUDAR | Aligns the paused 2-Min Brush button with Apple's 'Reanudar'. |
| style | MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health. | MouthLife puede guardar cada cepillado en Apple Salud como «Cepillado de dientes». Solo añade cepillados y nunca lee nada de Salud. | MouthLife puede guardar cada cepillado en Apple Salud como “Cepillado de dientes”. Solo añade cepillados y nunca lee nada de Salud. | Only string in es.json using guillemets «…»; Apple iOS Spanish and the rest of es.json use curly double quotes “…” |
| style | For grown-ups: ages 6 and up. Follow the label. | Nota para adultos: solo a partir de 6 años. Sigue las indicaciones de la etiqueta. | Para adultos: a partir de 6 años. Sigue las indicaciones de la etiqueta. | Matches the 'Para adultos:' prefix used on all other grown-up Settings rows and removes redundant 'Nota' / 'solo'. |
| style | Welcome home | Bienvenido a casa | De vuelta en casa | Replaces masculine-only 'Bienvenido' with warm, gender-inclusive phrasing. |
| style | 🤝 Volunteer at a Clinic | 🤝 Sé voluntario en una clínica | 🤝 Colabora en una clínica | Replaces gendered 'voluntario' with concise, gender-inclusive wording. |
| style | Fire Fluoride Surge to seal final district! | ¡Lanza el Impulso de flúor para sellar el último distrito! | ¡Lanza el Impulso de flúor para sellar la última zona! | Matches 'zona' used across the stage HUD and zone bar instead of switching to 'distrito'. |

## French (17 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | {0} Treat | {0} Soigner | {0} Friandise | Mistranslates noun 'Treat' (a snack/sweet on Home) as medical verb 'Soigner' ('to heal'); the adjacent key already uses 'Friandise'. |
| wrong | Pick | Choisir | Porte-fil | In the 2-Min Brush [Pick \| String] floss toggle, 'Pick' (floss pick) was mistranslated as verb 'Choisir' ('to choose'); matches 'Porte-fil dentaire' and BrushCoachSystem. |
| wrong | Escape | S'échapper | Échap | Keyboard key name mistranslated as verb 'to flee/escape'; on French keyboards the key is 'Échap'. |
| wrong | 🪥 2 min Brush • Pick | 🪥 2 min Brosser • Nettoyer | 🪥 2 min Brosser • Fil | On Home's hero button, 'Pick' (floss pick) was translated as generic 'Nettoyer', hiding the floss step; 'Fil' is accurate and 5 chars shorter. |
| wrong | 🪥 2 min Brush • Pick • Rinse | 🪥 2 min Brosser • Nettoyer • Rincer | 🪥 2 min Brosser • Fil • Rincer | Same mistranslation of 'Pick' as 'Nettoyer' on Home's hero button when rinse is enabled. |
| wrong | 🪥 2m Brush | 🪥 Brosser 2m | 🪥 Brosser 2 min | In French, '2m' means 2 meters, never 2 minutes. |
| wrong | D{0} Plaque | Plaque J{0} | Plaque zone {0} | Mistranslates 'D{0}' (District/Zone {0}) as 'J{0}' ('Jour' = Day); 'Plaque zone {0}' is clear for ages 6+ and consistent with 'zone'. |
| wrong | 🚀 Dive {0} of 5 | 🚀 Plonger {0} sur 5 | 🚀 Plongée {0} sur 5 | Ungrammatical infinitive verb 'Plonger' before a counter; requires noun 'Plongée', matching 'Plongée terminée'. |
| wrong | Dive {0} of 5 | Plonger {0} sur 5 | Plongée {0} sur 5 | Same ungrammatical infinitive before counter; requires noun 'Plongée'. |
| wrong | Clean the pulp room to 85% before time runs out. If time runs out, the tooth gets a safe patch. You never lose it. | Nettoie la chambre de la pulpe à 85% avant la fin du temps. Si le temps est écoulé, la dent reçoit un coin sûr. Tu ne la perds jamais. | Nettoie la chambre de la pulpe à 85 % avant la fin du temps. Si le temps est écoulé, la dent reçoit un pansement protecteur. Tu ne la perds jamais. | Mistranslates 'safe patch' as 'un coin sûr' ('a safe corner') instead of glossary term 'pansement protecteur'. |
| wrong | The charity pages are optional and open only after a grown-up answers a question. MouthLife is not affiliated with these charities, takes no fee and never handles donations; each website has its own policies. | Les pages des associations sont facultatives et ne s'ouvrent qu'après la réponse d'un adulte à une question. MouthLife n'est affilié à aucune de ces associations, ne prend aucun frais et ne gère jamais de dons ; chaque site a ses propres règles. | Les pages des associations sont facultatives et ne s’ouvrent qu’après la réponse d’un adulte à une question. MouthLife n’est affilié à aucune de ces associations, ne prend aucuns frais et ne gère jamais de dons ; chaque site a ses propres règles. | Grammar error: 'frais' is always plural in French ('aucuns frais', as already written in the other charity disclaimer). |
| wrong | LI | IB | IL | Dental chart abbreviation error: 'LI' (Lateral Incisor / Incisive latérale) was mistranslated as 'IB'. |
| wrong | Pause / Resume (Space) | Pause / Reprendre (Space) | Pause / Reprendre (Espace) | Untranslated English key name '(Space)', inconsistent with 'Space' -> 'Espace'. |
| wrong | Pause pacer (Space) | Pause du minuteur (Space) | Pause du minuteur (Espace) | Untranslated English key name '(Space)'. |
| wrong | Resume pacer (Space) | Reprendre le minuteur (Space) | Reprendre le minuteur (Espace) | Untranslated English key name '(Space)'. |
| wrong | 🕹️ Drag on the tooth (or WASD + Space) to scrub • E / 🧵 Floss cleans the narrow gaps! | 🕹️ Glisse sur la dent (ou WASD + Space) pour frotter • E / 🧵 Le fil dentaire nettoie les petits espaces ! | 🕹️ Glisse sur la dent (ou WASD + Espace) pour frotter • E / 🧵 Le fil dentaire nettoie les petits espaces ! | Untranslated English key name 'Space', inconsistent with 'WASD + Clic/Espace : Frotter'. |
| wrong | 🇺🇸 Universal (#1–#32): | 🇺🇸 Universal (#1–#32) : | 🇺🇸 Universel (#1–#32) : | Untranslated English 'Universal', inconsistent with 'Universel' elsewhere on the tooth chart. |
| awkward | SCAN | SCANNER | SCAN | Tutorial prompts tell players 'Touche SCAN' / 'Clique sur SCAN', which mismatched the button label 'SCANNER'; 'SCAN' also matches 'Scan colorant' and fits better. |
| awkward | For grown-ups: ages 6 and up. Follow the label. | Note pour les adultes : à partir de 6 ans uniquement. Suivez les indications de l'étiquette. | Pour les adultes : à partir de 6 ans. Respecter les indications de l’étiquette. | Switches abruptly to 'vous' ('Suivez') in a 'tu' app and breaks the 'Pour les adultes :' pattern of adjacent Settings rows; infinitive 'Respecter' fits both kids and adults cleanly. |
| awkward | Only for brushers aged 6 and up. | Seulement si l'enfant a 6 ans ou plus. | Réservé aux 6 ans et plus. | Assumes every user is a child ('l'enfant'), excluding adults; 'Réservé aux 6 ans et plus.' is inclusive and shorter. |
| awkward | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | La progression, les tampons de brossage et les réglages sont enregistrés uniquement sur cet appareil. Le code de synchronisation ou le fichier de sauvegarde est créé sur l'appareil, et toi seul peux le copier sur tes autres appareils. Un adulte peut effacer toutes les données enregistrées à tout moment avec « Effacer la sauvegarde ». Sur iPhone, un adulte peut choisir d’enregistrer chaque brossage dans Apple Santé ; MouthLife ne lit jamais les données de santé. | La progression, les tampons routine et les réglages sont enregistrés uniquement sur cet appareil. Le code synchro ou le fichier de sauvegarde est créé sur l’appareil, et personne d’autre ne peut le copier sur tes autres appareils. Un adulte peut effacer toutes les données enregistrées à tout moment avec « Effacer la sauvegarde ». Sur iPhone, un adulte peut choisir d’enregistrer chaque brossage dans Apple Santé ; MouthLife ne lit jamais les données de santé. | Fixes three issues in Privacy Policy: aligns 'tampons routine' and 'code synchro' with Settings/glossary, and replaces masculine-only 'toi seul' with gender-neutral wording. |
| awkward | MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health. | MouthLife peut enregistrer chaque brossage dans Apple Santé comme « Brossage des dents ». Il ajoute seulement des brossages et ne lit jamais rien dans Santé. | MouthLife peut enregistrer chaque brossage dans Apple Santé sous « Brossage des dents ». L’app ajoute uniquement des brossages et ne lit aucune donnée de Santé. | Replaces clumsy 'Il ajoute seulement ... ne lit jamais rien' with crisp Apple-style French ('L’app', 'donnée de Santé'). |
| awkward | Paste Clipboard | Coller le presse-papiers | Coller depuis le presse-papiers | Literal calque ('paste the clipboard'); in French you paste *from* the clipboard. |
| awkward | 💜 FLUORIDE RINSE SEAL COMPLETE! | 💜 SCELLAGE AU RINÇAGE FLUORÉ TERMINÉ ! | 💜 BAIN DE BOUCHE FLUORÉ TERMINÉ ! | 'Scellage au rinçage fluoré' is unnatural machine phrasing; 'Bain de bouche fluoré' matches the rinse label and Settings. |
| awkward | Brush your real teeth where the glow shows. A chime means move on. Floss comes next, and a rinse if a grown-up turns it on. | Brosse tes vraies dents là où ça brille. Au signal, passe à la suite. Le fil dentaire suit, et le rinçage si un adulte l’active. | Brosse tes vraies dents là où ça brille. Au signal, passe à la suite. Le fil dentaire suit, puis le bain de bouche si un adulte l’active. | Calls the rinse step 'le rinçage' here while Settings and the floss card call it 'le bain de bouche'. |
| awkward | Saliva Stasis | Salive immobile | Salive protectrice | 'Salive immobile' ('motionless saliva') sounds literal and unpleasant rather than conveying offline enamel protection. |
| awkward | 🦷 100% MIRROR-SMOOTH BASK RESTORED! | 🦷 PAUSE LISSE MIROIR À 100% RÉTABLIE ! | 🦷 DENTS LISSES COMME UN MIROIR À 100 % ! | 'PAUSE LISSE MIROIR' is an unidiomatic word-for-word calque. |
| awkward | ↻ Restart Dive | ↻ Recommencer à plonger | ↻ Relancer la plongée | 'Recommencer à plonger' reads like resuming swimming; 'Relancer la plongée' matches 'Plongée terminée' and is natural game French. |
| awkward | {0}x Synergy! | Synergie {0}x ! | Combo {0}x ! | 'Synergie' is overly technical for ages 6+; 'Combo' is plain and already used in 'Brossage doux et combos'. |
| style | This code is from a version this app can’t read ({0}). | Ce code vient d'une version que l'appli ne peut pas lire ({0}). | Ce code vient d’une version que l’app ne peut pas lire ({0}). | Apple French uses 'l’app', never colloquial 'l'appli'; aligns with 'l’app Santé' in Settings. |
| style | This code is from a version this app can’t read. | Ce code vient d'une version que l'appli ne peut pas lire. | Ce code vient d’une version que l’app ne peut pas lire. | Replaces 'l'appli' with Apple's standard 'l’app'. |
| style | 🌱 Good try! +{0} F⁻ • Brush the whole 2 minutes to earn a Habit Stamp. | 🌱 Bel essai ! +{0} F⁻ • Brosse-toi les dents pendant les 2 minutes entières pour gagner un tampon routine. | 🌱 Bel essai ! +{0} F⁻ • Brosse-toi les dents pendant 2 minutes complètes pour gagner un tampon routine. | 'pendant 2 minutes complètes' is shorter and mirrors Apple's own phrasing for a full handwashing duration. |
| style | & +1 Habit Stamp! | & +1 Tampon routine ! | et +1 tampon routine ! | Replaces English '&' and mid-phrase capitalization with natural French 'et' and sentence case. |
| style | You’re ready | Tu es prêt | Tout est prêt | Avoids masculine-only 'prêt' so all players feel welcomed. |
| style | Find FDI {0} (“{1}”)! | Trouve FDI {0} (“{1}”) ! | Trouve la dent FDI {0} (« {1} ») ! | Replaces English curly quotes “…” with French guillemets « … » and makes the quiz prompt natural to read aloud. |

## German (14 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | Pick | Zahnstocher | Stick | In the 2-Min Brush [Pick \| String] toggle, 'Zahnstocher' means a wooden toothpick, not a floss pick; 'Stick' matches 'Zahnseide-Stick', pairs cleanly with 'Faden', and saves 6 chars. |
| wrong | HANDS-FREE VOICE & LANGUAGE | SPRACHSTEUERUNG & SPRACHE | SPRACH-COACH & SPRACHE | Mistranslation in Settings: 'Sprachsteuerung' means iOS Voice Control (controlling the phone by speaking), whereas MouthLife has a spoken Voice Coach. |
| wrong | 🪥 2m Brush | 🪥 2m Putzen | 🪥 2 Min. Putzen | In German, '2m' means 2 meters, not 2 minutes. |
| wrong | Space | Space | Leertaste | Left untranslated in English; German keyboards label the key 'Leertaste'. |
| wrong | Pause / Resume (Space) | Pause / Weiter (Space) | Pause / Fortsetzen (Leertaste) | Untranslated '(Space)' and uses 'Weiter' instead of Apple's 'Fortsetzen' for Resume. |
| wrong | Pause pacer (Space) | Taktgeber pausieren (Space) | Timer anhalten (Leertaste) | Untranslated '(Space)' and stiff jargon 'Taktgeber' (metronome/pacemaker) instead of Apple's 'Timer' and 'anhalten'. |
| wrong | Resume pacer (Space) | Taktgeber fortsetzen (Space) | Timer fortsetzen (Leertaste) | Untranslated '(Space)' and stiff jargon 'Taktgeber' instead of 'Timer'. |
| wrong | 🕹️ Drag on the tooth (or WASD + Space) to scrub • E / 🧵 Floss cleans the narrow gaps! | 🕹️ Wisch über den Zahn (oder WASD + Space) zum Schrubben • E / 🧵 Zahnseide putzt die engen Lücken! | 🕹️ Wisch über den Zahn (oder WASD + Leertaste) zum Schrubben • E / 🧵 Zahnseide putzt die engen Lücken! | Untranslated English key name 'Space'. |
| wrong | WASD + Click/Space: Scrub | WASD + Klick/Space: Schrubben | WASD + Klick/Leertaste: Schrubben | Untranslated English key name 'Space'. |
| wrong | Paste Clipboard | Aus Ablage einfügen | Aus Zwischenablage einfügen | False friend on macOS: 'Ablage' is the File menu, whereas the clipboard is 'Zwischenablage' (already used in the Copy confirmation messages). |
| wrong | This is not a MouthLife code. It should start with ML2: | Das ist kein MouthLife-Code. Er sollte mit ML2: beginnen | Das ist kein MouthLife-Code. Er muss mit „ML2:“ beginnen. | Missing ending period, dangling unquoted colon, and clearer guidance ('muss' instead of 'sollte'). |
| wrong | Blocks the brush. Crack it with Floss or Surge. | Blockiert die Bürste. Knack ihn mit Zahnseide oder Schub. | Blockiert die Bürste. Knack sie mit Zahnseide oder Schub. | Grammatical gender error: refers to 'Schleimkuppel' (feminine 'die'), so the pronoun must be 'sie', not 'ihn'. |
| wrong | It makes slimes. Floss shatters it. | Macht Schleime. Zahnseide zerschmettert sie. | Bildet Schleim. Zahnseide zerschmettert ihn. | Grammatical gender error: refers to 'Zuckerkristall' (masculine 'der'), so 'ihn' is required, and 'Bildet Schleim' is natural German. |
| wrong | Space Station Scientist | Raumstations-Forscherin | Raumstations-Forschung | Assigns feminine '-in' to male host Specialist Tariq Al-Mansoor; neutral role title 'Raumstations-Forschung' matches 'Tontechnik' and avoids gendered assumptions. |
| awkward | Only for brushers aged 6 and up. | Nur wenn das Kind 6 Jahre oder älter ist. | Nur ab 6 Jahren. | Assumes every user is a child ('das Kind'), excluding adults; 'Nur ab 6 Jahren.' is inclusive and much shorter in Settings. |
| awkward | {0} brushes this week | {0} Mal geputzt diese Woche | {0}× diese Woche geputzt | English word-order calque ('geputzt diese Woche') and long for a widget; moving 'diese Woche' before the participle is natural German and 4 chars shorter. |
| awkward | 1 brush this week | 1 Mal geputzt diese Woche | 1× diese Woche geputzt | Same unnatural German word order and widget length improvement. |
| awkward | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | Fortschritt, Putz-Stempel und Einstellungen werden nur auf diesem Gerät gespeichert. Ein Sync-Code oder eine Sicherungsdatei wird auf dem Gerät erstellt, und nur du kannst ihn auf deine anderen Geräte übertragen. Ein Erwachsener kann jederzeit alle gespeicherten Daten mit „Spielstand löschen“ entfernen. Auf dem iPhone kann ein Erwachsener festlegen, dass jedes Zähneputzen in Apple Health gespeichert wird; MouthLife liest nie Gesundheitsdaten. | Fortschritt, Routine-Stempel und Einstellungen werden nur auf diesem Gerät gespeichert. Ein Sync-Code oder eine Sicherungsdatei wird auf dem Gerät erstellt, und nur du kannst diese Daten auf deine anderen Geräte übertragen. Erwachsene können jederzeit alle gespeicherten Daten mit „Spielstand löschen“ entfernen. Auf dem iPhone können Erwachsene festlegen, dass jedes Zähneputzen in Apple Health gespeichert wird; MouthLife liest nie Gesundheitsdaten. | Fixes glossary mismatch ('Putz-Stempel' -> 'Routine-Stempel'), pronoun mismatch ('ihn' for 'Sync-Code oder Sicherungsdatei'), and replaces masculine-only 'Ein Erwachsener' with inclusive 'Erwachsene'. |
| awkward | Saliva Stasis | Speichel-Stillstand | Speichel-Ruhe | 'Stillstand' sounds like failure or stagnation rather than gentle offline enamel protection. |
| awkward | 🦷 100% MIRROR-SMOOTH BASK RESTORED! | 🦷 100% SPIEGEL-GLATTGLANZ ZURÜCK! | 🦷 100 % SPIEGELGLATT ZURÜCK! | 'SPIEGEL-GLATTGLANZ' is a clunky artificial compound; 'SPIEGELGLATT' is natural and concise. |
| awkward | 🦷 Closer to Zip | 🦷 Näher ran für Seiden-Flitz | 🦷 Näher ran | 29 characters vs 16 in English; too long for the compact stage HUD button. |
| awkward | {0}x Synergy! | {0}x Synergie! | {0}x Kombo! | 'Synergie' is overly technical for ages 6+; 'Kombo' is plain and already used in 'Sanftes Putzen & Kombos'. |
| awkward | Sweep D{0} ({1}% → {2}%) to seal it! | Feg über D{0} ({1}% → {2}%), um es zu versiegeln! | Putze Zone {0} ({1} % → {2} %), um sie zu versiegeln! | 'Feg über D{0}' sounds like sweeping a floor and leaves cryptic 'D{0}' with neuter 'es'; 'Zone {0}' matches the rest of the stage HUD. |
| style | ⏸ Paused | ⏸ Pause | ⏸ Angehalten | Distinguishes the paused state from the 'Pause' button and matches Apple's exact watchOS/iOS label. |
| style | ▶ Resume | ▶ Weiter | ▶ Fortsetzen | Distinguishes Resume from Next ('Weiter') and matches Apple's exact iOS/watchOS term. |
| style | Resume | Weiter | Fortsetzen | Avoids collision with 'Next' ('Weiter') and matches Apple's exact term. |
| style | ▶ TAP TO RESUME | ▶ TIPPE ZUM WEITERMACHEN | ▶ TIPPEN ZUM FORTSETZEN | Aligns the paused 2-Min Brush pill with Apple's 'Fortsetzen' and cleaner button infinitive style. |
| style | TAP TO RESUME | TIPPE ZUM WEITERMACHEN | TIPPEN ZUM FORTSETZEN | Same alignment with Apple's 'Fortsetzen'. |
| style | 🪥 2 min Brush • Pick | 🪥 2 min Putzen • Zahnseide | 🪥 2 Min. Putzen • Zahnseide | Standard German abbreviation for minutes on UI buttons is 'Min.' rather than lowercase 'min'. |
| style | 🪥 2 min Brush • Pick • Rinse | 🪥 2 min Putzen • Zahnseide • Spülen | 🪥 2 Min. Putzen • Zahnseide • Spülen | Same standard German 'Min.' capitalization on Home's hero button. |
| style | For grown-ups: ages 6 and up. Follow the label. | Hinweis für Erwachsene: erst ab 6 Jahren. Bitte die Packungsangaben beachten. | Für Erwachsene: ab 6 Jahren. Packungsangaben beachten. | Matches the 'Für Erwachsene:' prefix on adjacent Settings rows and trims redundant words. |
| style | A grown-up can turn on the rinse in Settings. | Ein Erwachsener kann die Spülung in den Einstellungen einschalten. | Erwachsene können die Spülung in den Einstellungen einschalten. | Replaces masculine singular 'Ein Erwachsener' with plain, gender-inclusive plural 'Erwachsene'. |
| style | Health access is off. A grown-up can turn it on in Settings → Privacy & Security → Health → MouthLife. | Der Zugriff auf Health ist aus. Ein Erwachsener kann ihn unter Einstellungen → Datenschutz & Sicherheit → Health → MouthLife einschalten. | Der Zugriff auf Health ist aus. Erwachsene können ihn unter „Einstellungen“ → „Datenschutz & Sicherheit“ → „Health“ → „MouthLife“ aktivieren. | Uses gender-inclusive 'Erwachsene' and matches Apple's German path quoting and 'aktivieren' wording. |
| style | Notifications are off for MouthLife. A grown-up can allow them in Settings. | Mitteilungen sind für MouthLife aus. Ein Erwachsener kann sie in den Einstellungen erlauben. | Mitteilungen für MouthLife sind aus. Erwachsene können sie in den Einstellungen erlauben. | Smoother German word order and gender-inclusive 'Erwachsene'. |
| style | Reminders are set by a grown-up. | Erinnerungen stellt ein Erwachsener ein. | Erinnerungen werden von Erwachsenen eingestellt. | Replaces masculine singular 'ein Erwachsener' with gender-inclusive 'Erwachsenen'. |

## Portuguese (Brazil) (18 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | {0} Treat | Tratar {0} | {0} Guloseima | Mistranslates noun 'Treat' (a snack/sweet on Home) as verb 'Tratar' ('to treat medically'); the adjacent key already uses '{0} Guloseima'. |
| wrong | Pick | Escolher | Com haste | In the 2-Min Brush [Pick \| String] floss toggle, 'Pick' (floss pick) was mistranslated as verb 'Escolher' ('to choose'); 'Com haste' matches 'Fio dental com haste' and pairs with 'Fio'. |
| wrong | HANDS-FREE VOICE & LANGUAGE | CONTROLE POR VOZ E IDIOMA | GUIA POR VOZ E IDIOMA | Mistranslation in Settings: 'Controle por voz' means iOS Voice Control (controlling the device by voice), not a hands-free spoken brushing coach. |
| wrong | MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health. | O MouthLife pode salvar cada escovação no app Saúde da Apple como “Escovação de dentes”. Ele só adiciona escovações e nunca lê nada do Saúde. | O MouthLife pode salvar cada escovação no app Saúde da Apple como “Escovação dos dentes”. Ele só adiciona escovações e nunca lê nada do Saúde. | Apple Health's exact Brazilian Portuguese category name for Toothbrushing is 'Escovação dos dentes', not 'Escovação de dentes'. |
| wrong | 🪥 2m Brush | 🪥 Escovar 2m | 🪥 Escovar 2 min | In Portuguese, '2m' means 2 meters, not 2 minutes. |
| wrong | Escape | Escapar | Esc | Keyboard key name mistranslated as verb 'Escapar' ('to flee/escape'). |
| wrong | Space | Space | Espaço | Left untranslated in English; Brazilian keyboards label the key 'Espaço'. |
| wrong | Pause / Resume (Space) | Pausar / Continuar (Space) | Pausar / Retomar (Espaço) | Untranslated '(Space)' and uses 'Continuar' instead of Apple's 'Retomar' for Resume. |
| wrong | Pause pacer (Space) | Pausar marcador de ritmo (Space) | Pausar timer (Espaço) | Untranslated '(Space)' and clashes with 'guia de ritmo' on the Resume twin; 'timer' matches Apple PT and is much clearer. |
| wrong | Resume pacer (Space) | Continuar guia de ritmo (Space) | Retomar timer (Espaço) | Untranslated '(Space)', clashes with 'marcador de ritmo' on Pause, and aligns with Apple's 'Retomar' and 'Timer'. |
| wrong | 🕹️ Drag on the tooth (or WASD + Space) to scrub • E / 🧵 Floss cleans the narrow gaps! | 🕹️ Arraste no dente (ou WASD + Space) para esfregar • E / 🧵 Fio Dental limpa os vãos estreitos! | 🕹️ Arraste no dente (ou WASD + Espaço) para esfregar • E / 🧵 O fio dental limpa os vãos estreitos! | Untranslated 'Space', plus adds the natural article and removes English Title Case on 'fio dental'. |
| wrong | WASD + Click/Space: Scrub | WASD + Clique/Space: Esfregar | WASD + Clique/Espaço: Esfregar | Untranslated English key name 'Space'. |
| wrong | Clean the pulp room to 85% before time runs out. If time runs out, the tooth gets a safe patch. You never lose it. | Limpe a sala da polpa até 85% antes do tempo acabar. Se o tempo acabar, o dente ganha uma área segura. Você nunca perde o dente. | Limpe a câmara da polpa até 85% antes de o tempo acabar. Se o tempo acabar, o dente ganha um curativo protetor. Você nunca perde o dente. | Mistranslates glossary term 'safe patch' as 'uma área segura' instead of 'curativo protetor', and 'sala da polpa' ('pulp living room') instead of 'câmara da polpa'. |
| wrong | Host Profile: {0} | Perfil do Hospedeiro: {0} | Perfil do anfitrião: {0} | 'Hospedeiro' means a biological host for parasites; the adjacent Settings key correctly uses 'anfitrião'. |
| wrong | Meet HYDRA-1 | Conheça a HYDRA-1 | Conheça o HYDRA-1 | Inconsistent grammatical gender: all other strings in pt.json treat HYDRA-1 as masculine ('o HYDRA-1', 'do HYDRA-1'). |
| wrong | Tap SCAN | Toque em SCAN | Toque em ESCANEAR | The actual button in pt.json is labeled 'ESCANEAR', so telling players 'Toque em SCAN' does not match the screen. |
| wrong | Click SCAN | Clique em SCAN | Clique em ESCANEAR | Same mismatch between the desktop tutorial prompt ('SCAN') and the localized button ('ESCANEAR'). |
| wrong | Teams travel to children’s homes and places with little care. They give check-ups, lessons, cleanings, fillings and surgery. | Equipes vão até a casa das crianças e a lugares com pouco atendimento. Elas fazem consultas, aulas, limpezas, obturações e cirurgias. | Equipes viajam até lares de crianças e lugares com pouco atendimento. Elas fazem consultas, aulas, limpezas, obturações e cirurgias. | 'a casa das crianças' mistranslates 'children’s homes' (orphanages/residential homes, as in 'Lares de Crianças em Baja') as ordinary family houses. |
| awkward | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | O progresso, os selos de escovação e as configurações ficam salvos só neste aparelho. O código de sincronização ou o arquivo de backup é criado no aparelho, e só você pode copiá-lo para seus outros aparelhos. Um adulto pode apagar todos os dados salvos a qualquer momento com “Apagar Progresso”. No iPhone, um adulto pode escolher salvar cada escovação no app Saúde da Apple; o MouthLife nunca lê dados de saúde. | O progresso, os selos de hábito e os ajustes ficam salvos só neste aparelho. O código de sincronia ou o arquivo de backup é criado no aparelho, e só você pode copiá-lo para seus outros aparelhos. Um adulto pode apagar todos os dados salvos a qualquer momento com “Apagar progresso”. No iPhone, um adulto pode escolher salvar cada escovação no app Saúde da Apple; o MouthLife nunca lê dados de saúde. | Privacy Policy breaks consistency with Settings and Apple PT by using 'selos de escovação', 'configurações' (instead of Apple's 'ajustes') and 'código de sincronização' (instead of 'código de sincronia'). |
| awkward | Only for brushers aged 6 and up. | Somente se a criança tiver 6 anos ou mais. | Apenas a partir de 6 anos. | Assumes every user is a child ('a criança'), excluding adults; 'Apenas a partir de 6 anos.' is inclusive and concise. |
| awkward | 2-Min Brush works with any toothbrush, electric too. It shows where to brush and for how long. | Escovação de 2 Min funciona com qualquer escova, até elétrica. Ela mostra onde escovar e por quanto tempo. | O Escovar 2 min funciona com qualquer escova, até elétrica. Ele mostra onde escovar e por quanto tempo. | Calls the feature 'Escovação de 2 Min' (with English Title Case) instead of matching its own button/title 'Escovar 2 min'. |
| awkward | Copy Current ML2: Code | Copiar ML2: Código Atual | Copiar código ML2 atual | Broken English word order with mid-phrase colon and unnecessary Title Case. |
| awkward | Save & ML2: Sync | Salvar e ML2: Sincronizar | Salvar e sincronizar (ML2) | Awkward mid-phrase colon in a Settings section header. |
| awkward | Reduced Shake: OFF | Tremor Reduzido: DESL. | Menos tremor: DESLIGADO | Mismatches its ON pair ('✓ Menos Tremor: LIGADO') in both wording and abbreviation. |
| awkward | Saliva Stasis | Saliva Parada | Saliva em repouso | 'Saliva Parada' sounds stagnant/unpleasant rather than describing gentle offline enamel protection. |
| awkward | Welcome home | Bem-vindo ao lar | Que bom ter você de volta | 'Bem-vindo ao lar' is both gendered masculine and overly formal/literary for a 6+ app. |
| awkward | 🦷 Closer to Zip | 🦷 Aproxime-se para a Tirolesa | 🦷 Chegue mais perto | 30 characters vs 16 in English (too long for the compact stage button) and stiffly formal ('Aproxime-se') for young readers. |
| awkward | {0}x Synergy! | {0}x Sinergia! | {0}x Combo! | 'Sinergia' is overly technical for ages 6+; 'Combo' is plain and already used in 'Escovação Suave e Combos'. |
| style | ❤️ Apple Health | ❤️ Saúde da Apple | ❤️ Apple Saúde | Matches Apple's official Brazilian App Store title 'Apple Saúde' (and aligns with 'Apple Salud' / 'Apple Santé'). |
| style | ⏸ Paused | ⏸ Pausado | ⏸ Em pausa | Matches Apple's exact Brazilian Portuguese title-case/sentence-case state label for Paused. |
| style | ▶ Resume | ▶ Continuar | ▶ Retomar | Matches Apple's exact Brazilian Portuguese term for Resume. |
| style | Resume | Continuar | Retomar | Matches Apple's exact Brazilian Portuguese term for Resume. |
| style | For grown-ups: ages 6 and up. Follow the label. | Aviso para adultos: indicado a partir de 6 anos. Siga as instruções do rótulo. | Para adultos: a partir de 6 anos. Siga as instruções do rótulo. | Matches the 'Para adultos:' prefix used on adjacent Settings rows and trims redundant wording. |
| style | 🔄 Erase Save | 🔄 Apagar Progresso | 🔄 Apagar progresso | Removes English-style Title Case on a Brazilian Portuguese action button and stays in sync with the Privacy Policy quote. |
| style | & +1 Habit Stamp! | & +1 Selo de Hábito! | e +1 selo de hábito! | Replaces English '&' and Title Case with natural Brazilian Portuguese 'e' and sentence case matching 'um selo de hábito'. |

## Japanese (6 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | Only for brushers aged 6 and up. | 6歳以上のお子さまだけが使えます。 | 6歳以上の方が対象です。 | Mistranslates 'brushers aged 6 and up' as 'children aged 6 and up only', excluding adults and misstating the fluoride rinse age guideline. |
| wrong | 💜 Fluoride Rinse Seal! +{0} F⁻ • Spit out, no water for 30 min! | 💜 フッそリンスのバリア！ +{0} F⁻ • はき出して、30分は水を飲まないでください！ | 💜 フッ素うがいバリア！ +{0} F⁻ • はき出して、30分は水を飲まないでください！ | In Japanese, リンス means hair conditioner, not mouthwash. Aligns with 💧 フッ素うがい in Settings and removes mixed フッそ/フッ素 spelling on the rinse path. |
| wrong | String | ストリング | 糸フロス | In the Settings floss-tool picker (Pick vs. String), ストリング does not mean string dental floss in Japanese. 糸フロス is immediately clear to ages 6+ and fits the picker. |
| wrong | MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health. | MouthLifeは歯みがきのたびに、Appleヘルスケアの「歯みがき」として保存できます。歯みがきを追加するだけで、ヘルスケアから何も読み取りません。 | MouthLifeは歯みがきのたびに、Apple ヘルスケアの“歯磨き”として保存できます。記録を追加するだけで、ヘルスケアのデータは一切読み取りません。 | Apple Health's exact Japanese data type name is 歯磨き (kanji), and the app name has a space (Apple ヘルスケア). Also fixes literal 歯みがきを追加する -> 記録を追加する. |
| wrong | ✓ Code pasted. Tap Import to use it. | ✓ コードをペーストしました。インポートをタップしてください。 | ✓ コードをペーストしました。「読みこんでまとめる」をタップしてください。 | Tells the user to tap インポート, but the actual Import button in ja.json is 読みこんでまとめる (Import & Merge). |
| wrong | Sync Code, or open a backup file, to carry Habit Stamps & Upgrades between devices. | シンクコード。またはバックアップファイルを開いて、ほかの端末にしゅうかんスタンプとアップグレードを引きつげます。 | シンクコードを使うかバックアップファイルを開いて、ほかのデバイスにしゅうかんスタンプとアップグレードを引きつげます。 | Stray period after シンクコード breaks the sentence into a fragment; also aligns デバイス with Apple Japanese terminology. |
| awkward | 🪥 2 min Brush • Pick | 🪥 2分みがく • すき間ケア | 🪥 2分歯みがき • ピック | Home hero button mixes a verb (みがく) with vague clinical noun (すき間ケア) and diverges from 2分歯みがき and ピック in the brush coach (2分 歯みがき・ピック). |
| awkward | 🪥 2 min Brush • Pick • Rinse | 🪥 2分みがく • すき間ケア • ゆすぐ | 🪥 2分歯みがき • ピック • うがい | Home hero button mixes verb/noun/verb and introduces a third term for rinse (ゆすぐ vs. うがい / すすぎ). Parallel nouns scan faster. |
| awkward | Time to brush! 🦷 | 歯みがきの時間だよ！🦷 | 歯みがきの時間です！🦷 | Casual タメ口 (〜だよ！) clashes with Apple's polite です・ます voice for health/habit notifications and feels childish for adult users. |
| awkward | Time to brush before bed! 🌙 | ねる前の歯みがきの時間だよ！🌙 | 寝る前の歯みがきの時間です！🌙 | Casual タメ口 (〜だよ！) breaks polite です・ます consistency with Apple Health and watchOS notifications. |
| awkward | ⌚ Brushed on Apple Watch! | ⌚ Apple Watchでみがいたよ！ | ⌚ Apple Watchで歯みがきしました！ | Casual タメ口 (みがいたよ！) breaks polite です・ます consistency on the Apple Watch result card and omits what was brushed. |
| awkward | ⌚ Brushed on Apple Watch! +{0} F⁻ | ⌚ Apple Watchでみがいたよ！ +{0} F⁻ | ⌚ Apple Watchで歯みがきしました！ +{0} F⁻ | Matches polite です・ます tone of Apple Watch completion alerts instead of casual タメ口. |
| awkward | 🌱 GOOD TRY! | 🌱 よくがんばったね！ | 🌱 いい調子です！ | よくがんばったね！ is casual タメ口 spoken to small children and can sound condescending to teens and adults on the brush result card. |
| awkward | 🌱 Good try! +{0} F⁻ • Brush the whole 2 minutes to earn a Habit Stamp. | 🌱 よくがんばったね！ +{0} F⁻ • 2分間ぜんぶみがくと、しゅうかんスタンプがもらえるよ。 | 🌱 いい調子です！ +{0} F⁻ • 2分間すべてみがくと、しゅうかんスタンプがもらえます。 | Replaces childish タメ口 (がんばったね / もらえるよ) with warm, respectful です・ます suitable for ages 6 through adults. |
| awkward | 🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp. | 🌱 よくがんばったね！ 2分間ぜんぶみがくと、しゅうかんスタンプがもらえるよ。 | 🌱 いい調子です！ 2分間すべてみがくと、しゅうかんスタンプがもらえます。 | Keeps the partial-brush result card in warm, respectful です・ます consistent with the rest of the app. |
| awkward | Brush the whole 2 minutes to earn a Habit Stamp. | 2分間ぜんぶみがくと、しゅうかんスタンプがもらえるよ。 | 2分間すべてみがくと、しゅうかんスタンプがもらえます。 | Aligns with polite です・ます voice instead of casual もらえるよ. |
| awkward | Every brush helps! | みがくたびに、歯はじょうぶになるよ！ | 毎日の歯みがきが力になります！ | Uses casual タメ口 (〜なるよ！) and overstates the English ('Every brush helps!'). Polite phrasing fits both children and adults. |
| awkward | {0} brushes this week | 今週 {0} 回みがいた | 今週の歯みがき {0}回 | Widget text uses blunt plain-form verb (みがいた) and extra spaces around the number. Noun-phrase style is cleaner on widgets and matches Apple's counter spacing. |
| awkward | 1 brush this week | 今週 1 回みがいた | 今週の歯みがき 1回 | Replaces blunt plain-form verb on the Home Screen widget with concise noun-phrase style matching {0} brushes this week. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss and rinse. | せんめんだいでほんとうの歯を2分間みがきましょう。光にあわせて、そのあとフロスとうがいをします。 | 洗面台で自分の歯を2分間みがきましょう。光にあわせてみがき、そのあとフロスとうがいをします。 | ほんとうの歯 literally sounds like 'natural teeth (not dentures)'. 自分の歯 (already used in the neighboring guide string) is natural for kids and adults. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss. | せんめんだいでほんとうの歯を2分間みがきましょう。光にあわせて、そのあとフロスをします。 | 洗面台で自分の歯を2分間みがきましょう。光にあわせてみがき、そのあとフロスをします。 | Replaces literal ほんとうの歯 ('real vs. fake teeth') with natural 自分の歯 to match the other brushing instructions. |
| awkward | Stays on your device • No tracking • No ads | データはこのきかいの中だけ • ついせきなし • 広告なし | データはこのデバイス内だけ • 追跡なし • 広告なし | Hiragana きかい is ambiguous (machine vs. opportunity) and unnatural for an iPhone/iPad/Mac. Apple Health/Fitness Japanese uses デバイス. |
| awkward | Claim +{0} F⁻ Bask | つるつるタイムの +{0} F⁻ をうけとる | つるつる +{0} F⁻ を受け取る | Current 20-character label was flagged in earlier review as too long for the compact Home button. Shorter phrasing keeps the feature name and fits cleanly. |
| awkward | Tap timer to Pause or Resume | タイマーをタップしてストップ・さい開 | タイマーをタップして一時停止・再開 | ストップ・さい開 mixes katakana, hiragana, and kanji awkwardly and diverges from Apple's 一時停止・再開 terminology. |
| awkward | 💜 FLUORIDE RINSE SEAL COMPLETE! | 💜 フッそゆすぎバリア完成！ | 💜 フッ素うがいバリア完了！ | Replaces awkward ゆすぎ and mixed フッそ spelling with フッ素うがい, matching Settings and the rinse completion message. |
| awkward | ⏱ {0}s left | ⏱ のこり {0}s | ⏱ のこり {0}秒 | Leaves English unit abbreviation 's' untranslated; young Japanese readers expect 秒, matching Apple's 20秒間. |
| awkward | — ready in the Bio-Actuator Lab! | — バイオアクチュエーター・ラボでつかえます！ | — バイオマシン・ラボで使えます！ | Earlier review renamed the lab to バイオマシン・ラボ on Home, leaving this score-screen string with the old name バイオアクチュエーター・ラボ. |
| style | Yes, Save to Health | はい、ヘルスケアに保存 | ヘルスケアに保存 | Leading はい、 is a literal English calque ('Yes, ...') that makes the alert button longer than needed. Verb-first labels are cleaner on iOS buttons. |
| style | ⏸ Paused | ⏸ ポーズ中 | ⏸ 一時停止 | Apple's standard Japanese term on iOS/watchOS timers is 一時停止; ja.json currently mixes ポーズ, 一時ていし, and ストップ. |
| style | Pause | ポーズ | 一時停止 | Matches Apple's standard Japanese pause term (一時停止) and unifies Pause labels across Apple Watch, brush timer, and stages. |
| style | ▶ Resume | ▶ つづける | ▶ 再開 | Matches Apple's standard Japanese Resume button (再開), shorter for Apple Watch/compact buttons, and pairs cleanly with 一時停止. |
| style | Settings | せってい | 設定 | All-hiragana せってい clashes with Apple's system term 設定 (which ja.json already uses in notifications, Health, and privacy text) and is slower to scan. |
| style | Done | かんりょう | 完了 | All-hiragana かんりょう is slower to scan on iOS/watchOS buttons and conflicts with 完了 already used in brushCoach.ts. |
| style | Floss + Rinse | フロス + すすぎ | フロス + うがい | Uses すすぎ here while Rinse and Fluoride Rinse Step use うがい; unifying to うがい keeps the 3-stage ritual consistent. |
| style | Clean every city to finish the Starlight Sparkle. | すべての町をきれいにして、ほしのきらきらをかんせいさせよう。 | すべての町をきれいにして、ほしのきらきらを完成させましょう。 | Casual 〜させよう breaks です・ます consistency on Home (the neighboring reward prompt uses polite 〜あります). |

## Korean (7 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | Pick | 이쑤시개 | 치실 픽 | Mistranslates Floss Pick in Settings > Floss tool as 이쑤시개 (wooden toothpick), which dentists advise against. 치실 픽 matches brushCoach.ts and fits the compact picker. |
| wrong | Only for brushers aged 6 and up. | 6세 이상 어린이만 사용할 수 있어요. | 6세 이상부터 사용할 수 있어요. | Mistranslates 'brushers aged 6 and up' as 'children aged 6 and up only', excluding adults from the fluoride rinse guideline. |
| wrong | MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health. | MouthLife는 양치할 때마다 Apple 건강 앱에 '양치'로 저장할 수 있어요. 양치 기록만 추가하고 건강 앱의 정보는 절대 읽지 않아요. | MouthLife는 양치할 때마다 Apple 건강 앱에 ‘양치질’로 저장할 수 있어요. 양치 기록만 추가하고 건강 앱의 정보는 절대 읽지 않아요. | Apple Health's exact Korean data type name is 양치질 (not 양치), and Apple Korean uses curved single quotation marks (‘...’). |
| wrong | Less Camera Motion | 카메라 흔들림 줄이기 | 카메라 움직임 줄이기 | Translates Motion as 흔들림 (shake), colliding with Less Camera Shake (화면 흔들림 줄이기) in Settings. 움직임 accurately describes reduced camera motion. |
| wrong | Every soda sip restarts the acid clock. Smash the sugar, hit Saliva springs, and fire Surge so it is safe to brush! | 탄산음료를 한 모금 마실 때마다 산성 시계가 다시 시작돼요. 설탕을 부수고, 침 샘터를 터뜨리고, 파동을 쏴서 안전하게 양치할 수 있게 만드세요! | 탄산음료를 한 모금 마실 때마다 산성 시계가 다시 시작돼요. 설탕을 부수고, 침 샘터에 들르고, 파동을 쏴서 안전하게 양치할 수 있게 해요! | Mistranslates 'hit Saliva springs' as 침 샘터를 터뜨리고 ('pop/explode the Saliva Spring'); players pass through it (침 샘터에 들르고). |
| wrong | Acid! Touch Saliva Spring | 산성 공격! 침 샘터를 터치해요 | 산성 공격! 침 샘터로 가요 | 터치해요 implies tapping the spring on screen, whereas the player steers HYDRA-1 into it (consistent with 침 샘터로 가요! elsewhere in ko.json). |
| wrong | District | 지구 | 구역 | 지구 primarily means 'Earth' in Korean (already used for Earth Campaign / 지구 캠페인), creating confusion with a tooth zone. Matches ko.glossary.json (zone: 구역). |
| awkward | 🪥 2 min Brush • Pick | 🪥 2분 양치 • 치간 청소 | 🪥 2분 양치 • 치실 픽 | 치간 청소 is stiff dental jargon unfamiliar to young readers and inconsistent with 치실 픽 in brushCoach.ts (2분 양치·치실픽). |
| awkward | 🪥 2 min Brush • Pick • Rinse | 🪥 2분 양치 • 치간 청소 • 헹구기 | 🪥 2분 양치 • 치실 픽 • 가글 | Replaces jargon 치간 청소 with 치실 픽 and aligns 헹구기 with 가글 used in Settings (불소 가글) and brushCoach.ts, avoiding confusion with water rinsing. |
| awkward | Brush your real teeth where the glow shows. A chime means move on. Floss comes next, and a rinse if a grown-up turns it on. | 빛나는 곳을 따라 진짜 치아를 닦아요. 종소리가 나면 다음으로 옮겨요. 이어서 치실을 하고, 어른이 켜 두면 헹구기도 해요. | 빛나는 곳을 따라 직접 이를 닦아요. 종소리가 나면 다음으로 옮겨요. 이어서 치실을 하고, 보호자가 켜 두면 가글도 해요. | Fixes three issues: literal 진짜 치아 ('real vs. fake teeth'), 어른 instead of 보호자 (used in Settings/Health/Reminders), and 헹구기 instead of 가글. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss and rinse. | 세면대에서 진짜 이를 2분 동안 닦아요. 빛을 따라 닦은 뒤 치실하고 헹궈요. | 세면대에서 직접 2분 동안 이를 닦아요. 빛을 따라 닦은 뒤 치실하고 가글해요. | Replaces literal 진짜 이 with 직접 and aligns 헹궈요 with 가글해요. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss. | 세면대에서 진짜 이를 2분 동안 닦아요. 빛을 따라 닦은 뒤 치실해요. | 세면대에서 직접 2분 동안 이를 닦아요. 빛을 따라 닦은 뒤 치실해요. | Replaces literal 진짜 이 ('real vs. fake teeth') with natural 직접. |
| awkward | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | 진행 상황, 양치 스탬프, 설정은 이 기기에만 저장됩니다. 동기화 코드나 백업 파일은 기기 안에서 만들어지고, 다른 내 기기로 옮길 수 있는 사람은 나뿐입니다. 보호자는 “저장 데이터 지우기”로 저장된 데이터를 언제든지 모두 지울 수 있어요. iPhone에서는 보호자가 양치 기록을 Apple 건강 앱에 저장하도록 선택할 수 있어요. MouthLife는 건강 데이터를 절대 읽지 않아요. | 진행 상황, 습관 도장, 설정은 이 기기에만 저장돼요. 연동 코드나 백업 파일은 기기 안에서 만들어지며, 직접 복사해서 다른 기기로 옮길 수 있어요. 보호자는 ‘저장 데이터 지우기’로 저장된 데이터를 언제든지 모두 지울 수 있어요. iPhone에서는 보호자가 양치 기록을 Apple 건강 앱에 저장하도록 선택할 수 있어요. MouthLife는 건강 데이터를 절대 읽지 않아요. | Fixes mixed 합쇼체/해요체 inside one paragraph, replaces wrong terms 양치 스탬프 (glossary: 습관 도장) and 동기화 코드 (glossary: 연동 코드), smooths awkward calque 나뿐입니다, and uses Apple Korean single quotes ‘...’. |
| awkward | Pristine piece | 반짝반짝 깨끗한 조각 | 반짝이는 조각 | 10 characters is long for a compact Starlight Sparkle finish label and repeats 깨끗한 from Clean piece (깨끗한 조각). |
| awkward | & +1 Habit Stamp! | & +1 습관 도장! | · 습관 도장 +1! | Uses English word order (+1 습관 도장) and raw ampersand in a Korean celebration headline; placing +1 after the noun reads naturally. |
| awkward | ✨ Claim +{0} Fluoride Ions | ✨ +{0} 불소 이온 받기 | ✨ 불소 이온 +{0} 받기 | Natural Korean places the amount after the noun (불소 이온 +{0}), matching the neighboring 매끈 휴식 +{0} F⁻ 받기. |
| awkward | For grown-ups: a gentle nudge at these times. | 보호자용: 이 시간에 살짝 알려 드려요. | 보호자용: 이 시간에 부드럽게 알려 드려요. | 살짝 ('slightly/secretly') is a literal translation of 'gentle nudge'; 부드럽게 conveys a gentle reminder naturally. |
| awkward | The charity pages are optional and open only after a grown-up answers a question. MouthLife is not affiliated with these charities, takes no fee and never handles donations; each website has its own policies. | 자선 단체 페이지는 선택 사항이며 어른이 질문에 답한 뒤에만 열립니다. MouthLife는 이 단체들과 제휴하지 않았고, 수수료를 받지 않으며, 기부를 다루지 않습니다. 각 웹사이트에는 자체 정책이 있습니다. | 자선 단체 페이지는 선택 사항이며 보호자가 질문에 답한 뒤에만 열려요. MouthLife는 이 단체들과 제휴하지 않았고, 수수료를 받지 않으며, 후원금을 다루지 않아요. 각 웹사이트에는 자체 정책이 있어요. | Aligns formality to 해요체, replaces 어른 with 보호자 (consistent with Settings/Privacy), and uses 후원금 to match 후원하기 on the charity links. |
| awkward | ⏱ {0}s left | ⏱ {0}s 남음 | ⏱ {0}초 남음 | Uses English unit 's' instead of Korean 초, which is clearer for young readers and matches Apple's Korean time units (20초). |
| awkward | Saliva Stasis | 침 정체 | 침 안정 상태 | 침 정체 sounds like stagnant saliva or a medical problem rather than the gentle offline protection state. |
| awkward | Your tooth-cleaning ship. The brush on its nose scrubs, and its spools shoot floss through tight gaps. | 치아를 닦는 내 배예요. 앞쪽 솔로 문질러 닦고, 감개에서 좁은 틈으로 치실을 쏴요. | 치아를 닦는 탐사선이에요. 앞쪽 솔로 문질러 닦고, 치실 릴에서 좁은 틈으로 치실을 쏴요. | 내 배 is ambiguous ('my belly' vs. 'my ship'), and 감개 is an uncommon word for a 6-year-old. 탐사선 and 치실 릴 are immediately clear. |
| style | Yes, Save to Health | 네, 건강 앱에 저장 | 건강 앱에 저장 | Drops literal English calque 네, so the iOS alert/sheet button is concise and action-oriented. |
| style | ⏸ Paused | ⏸ 일시정지 | ⏸ 일시 정지됨 | Apple iOS/watchOS spells 일시 정지 with a space and uses 일시 정지됨 for the paused state. |
| style | Pause | 일시정지 | 일시 정지 | Standard Korean spacing matching Apple's iOS/watchOS UI spelling (일시 정지). |
| style | Tap timer to Pause or Resume | 타이머를 눌러 일시정지/계속하기 | 타이머를 탭해 일시 정지/계속하기 | Fixes 일시 정지 spacing and uses 탭해 for touch-device clarity. |
| style | Rinse | 헹구기 | 가글 | Unifies the fluoride rinse step name with 가글 used in Settings (불소 가글, 가글을 켤 수 있어요) and brushCoach.ts, avoiding confusion with water rinsing. |
| style | RINSE | 헹구기 | 가글 | Matches 가글 used across the fluoride rinse stage and Settings. |
| style | Floss + Rinse | 치실 + 헹구기 | 치실 + 가글 | Keeps fluoride rinse terminology consistent with 불소 가글 / 가글 across the brushing ritual. |
| style | Rinse duration | 헹굼 시간 | 가글 시간 | Aligns the Settings label with 💧 불소 가글 directly above it. |
| style | ☁️ Have a Sync Code? | ☁️ 동기화 코드가 있나요? | ☁️ 연동 코드가 있나요? | Uses 동기화 코드 instead of the glossary term 연동 코드 used on the Import and Copy buttons of the same screen. |
| style | Have a Sync Code? | 동기화 코드가 있나요? | 연동 코드가 있나요? | Aligns with ko.glossary.json (연동 코드) and the other Sync Code buttons. |
| style | Paste the Sync Code from your other phone or computer to bring your progress here. | 다른 휴대폰이나 컴퓨터의 동기화 코드를 붙여 넣으면 진행 상황을 여기로 가져와요. | 다른 휴대폰이나 컴퓨터의 연동 코드를 붙여넣으면 진행 상황을 여기로 가져와요. | Aligns 동기화 코드 -> 연동 코드 and unifies 붙여넣다 spacing with 붙여넣기. |
| style | Accessibility & Comfort | 접근성 & 편안함 | 접근성 및 편안함 | Apple Korean uses 및 rather than & in Settings headings. (Whether to use 손쉬운 사용 instead of 접근성 is unverified in the provided Apple reference files.) |
| style | Donate in Safari | Safari에서 기부하기 | Safari에서 후원하기 | Unifies with 후원하기 used on all other Donate buttons (💛 후원하기 ↗, {0}에 후원하기). |
| style | GET INVOLVED (OPENS IN SAFARI) | 함께 참여하기 (SAFARI에서 열림) | 함께 참여하기 (Safari에서 열림) | Product name Safari should keep standard mixed-case branding instead of all-caps SAFARI. |

## Chinese (Simplified) (10 errors, 35 changes)

| Type | English | Now | Proposed | Why |
|---|---|---|---|---|
| wrong | Pick | 选择 | 牙线棒 | Mistranslates the noun Floss Pick in Settings > Floss tool as the verb 选择 ('choose'), turning the tool picker into 选择 \| 细牙线. Matches Floss pick (牙线棒) and brushCoach.ts. |
| wrong | 🪥 2 min Brush • Pick | 🪥 2 分钟刷牙 • 剔牙 | 🪥 2 分钟刷牙 • 牙线 | On the main Home hero button, 剔牙 means picking teeth with a toothpick rather than flossing, and conflicts with brushCoach.ts (2分钟 刷牙·牙线). |
| wrong | 🪥 2 min Brush • Pick • Rinse | 🪥 2 分钟刷牙 • 剔牙 • 漱口 | 🪥 2 分钟刷牙 • 牙线 • 漱口 | Replaces 剔牙 (toothpick picking) with 牙线 on the Home hero button, matching brushCoach.ts (2分钟 刷牙·牙线·漱口水). |
| wrong | Only for brushers aged 6 and up. | 仅限 6 岁及以上的孩子使用。 | 仅适合 6 岁及以上使用。 | Mistranslates 'brushers aged 6 and up' as 'children aged 6 and up only', excluding adults from the fluoride rinse guideline. |
| wrong | Health access is off. A grown-up can turn it on in Settings → Privacy & Security → Health → MouthLife. | “健康”访问已关闭。家长可以在“设置”→“隐私与安全性”→“健康”→“MouthLife”中打开。 | “健康”访问已关闭。家长可以在“设置”→“隐私与安全”→“健康”→“MouthLife”中打开。 | Outdated iOS Settings name (“隐私与安全性”); in iOS 27.2 Simplified Chinese the menu is “隐私与安全”. |
| wrong | ✓ Code pasted. Tap Import to use it. | ✓ 代码已粘贴。点击“导入”即可使用。 | ✓ 同步码已粘贴。轻点“导入并合并”即可使用。 | Calls Sync Code 代码 (programming code) instead of glossary term 同步码, uses mouse 点击 instead of touch 轻点, and names “导入” instead of the actual button “导入并合并”. |
| wrong | Save & ML2: Sync | 保存并 ML2: 同步 | 存档与 ML2: 同步 | Ungrammatical literal translation treating the noun Save as the verb 保存并 ('save and-then'). Matches 存档 used in 清除存档 and 转移存档. |
| wrong | Less Camera Motion | 减少镜头晃动 | 减少镜头移动 | Translates Motion as 晃动 (shake), colliding with Less Camera Shake (减少画面晃动) in Settings. 移动 accurately describes reduced camera motion. |
| wrong | Host Profile: {0} | 宿主档案：{0} | 角色档案：{0} | 宿主 means biological host of a parasite or virus in Chinese and clashes with 角色 (line 223) and 人物 (line 440). |
| wrong | 🌺 Hibiscus • 💎 {0}% | 🌺 木槿花茶 • 💎 {0}% | 🌺 洛神花茶 • 💎 {0}% | Botanical and terminology mismatch: tart hibiscus sobolo is 洛神花茶 (used elsewhere in zh.json), not 木槿花茶. |
| awkward | ⌚ Brushed on Apple Watch! | ⌚ 用 Apple Watch 刷好牙啦！ | ⌚ 已在 Apple Watch 上完成刷牙！ | 用 Apple Watch 刷好牙 literally reads 'brushed teeth using Apple Watch (as the brush)'. 已在 Apple Watch 上完成刷牙 is accurate and crisp. |
| awkward | ⌚ Brushed on Apple Watch! +{0} F⁻ | ⌚ 用 Apple Watch 刷好牙啦！+{0} F⁻ | ⌚ 已在 Apple Watch 上完成刷牙！+{0} F⁻ | Fixes the literal 'brushed with Apple Watch' phrasing on the Apple Watch completion card. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss and rinse. | 在洗手池前刷真牙2分钟。跟着光亮，然后用牙线并漱口。 | 在洗手池前认真刷牙 2 分钟。跟着发光提示刷，再用牙线并漱口。 | 刷真牙 sounds like 'brush natural (non-denture) teeth', 跟着光亮 is literal, and 2分钟 lacks consistent spacing. |
| awkward | Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss. | 在洗手池前刷真牙2分钟。跟着光亮，然后用牙线。 | 在洗手池前认真刷牙 2 分钟。跟着发光提示刷，再用牙线。 | Replaces literal 刷真牙 and 跟着光亮 with natural phrasing and consistent number spacing. |
| awkward | Brush your real teeth where the glow shows. A chime means move on. Floss comes next, and a rinse if a grown-up turns it on. | 跟着发光的位置刷你真正的牙齿。听到提示音就换位置。接下来用牙线；如果大人打开了漱口，还要漱口。 | 跟着发光的位置认真刷牙。听到提示音就换区。接下来用牙线；如果家长打开了漱口，还可以漱口。 | Replaces literal 刷你真正的牙齿 and aligns 大人 with 家长 used throughout Settings, Reminders, and Privacy. |
| awkward | Time Your Real Brush | 给真牙刷牙计时 | 日常刷牙计时 | 给真牙刷牙 sounds like 'brushing natural teeth (vs. dentures)' and is clunky as a card headline. |
| awkward | 🦷 Bask | 🦷 沐浴 | 🦷 光滑 | Standing alone on a compact button, 沐浴 means 'take a bath/shower' and obscures the Smooth Bask meaning. |
| awkward | Claim +{0} F⁻ Bask | 领取沐浴奖励 +{0} F⁻ | 领取光滑奖励 +{0} F⁻ | 沐浴奖励 literally reads 'bath/shower reward' on the Home button; 光滑奖励 is clear and concise. |
| awkward | Clean piece | 干净的碎片 | 洁净拼块 | 碎片 means broken shards/debris, making the Starlight Sparkle prize sound like a shattered tooth. 洁净拼块 is concise and positive. |
| awkward | Polished piece | 抛光的碎片 | 抛光拼块 | Replaces 碎片 (broken shard) with 拼块 (piece/segment) for the Starlight Sparkle finish badge. |
| awkward | Pristine piece | 洁净闪亮的碎片 | 晶亮拼块 | Replaces 碎片 (broken shard) and shortens 7 characters to 4 so it fits compact reward badges cleanly and parallels 洁净拼块 / 抛光拼块. |
| awkward | & +1 Habit Stamp! | 和 +1 习惯印章！ | · 习惯印章 +1！ | Fixes literal English word order (和 +1 习惯印章) so the brush result headline reads naturally when combined or displayed on its own. |
| awkward | 🚀 Dive {0} of 5 | 🚀 潜入 第{0}站/共5站 | 🚀 潜入 {0}/5 | Verbose and cramped for a compact button compared to English and to ja/ko (ダイブ {0}/5, 다이브 {0}/5). |
| awkward | MouthLife is a learning game and brushing timer. It is not a medical tool. Always ask a dentist or dental hygienist about your own teeth. | MouthLife 是一款护牙学习游戏和刷牙计时器，不是医疗工具。关于你自己的牙齿问题，请一定要问牙医或洁牙师哦。 | MouthLife 是一款护牙学习游戏和刷牙计时器，并非医疗工具。关于你的牙齿健康，请务必咨询牙医或口腔卫生士。 | Cute ending particle 哦 undermines the straightforward tone of a medical disclaimer, and 洁牙师 conflicts with 口腔卫生士 in the adjacent disclaimer. |
| awkward | Double-tap, or tap FLOSS | 双击，或轻点“牙线” | 轻点两下，或轻点“牙线” | 双击 is mouse double-click; on touch devices (iPhone/iPad), 轻点两下 describes double-tap accurately and matches 轻点 in the same line. |
| awkward | ⏱ {0}s left | ⏱ 还剩 {0}s | ⏱ 还剩 {0} 秒 | Uses English unit 's' instead of Chinese 秒, which is clearer for 6-year-old readers and matches Apple's Chinese time units (20秒). |
| awkward | Saliva Stasis | 唾液停滞 | 唾液保护态 | 唾液停滞 sounds like a medical disorder rather than MouthLife's gentle offline protection state. |
| awkward | Fire Surge! | 发射爆发！ | 释放爆发！ | 发射爆发 ('launch explosion') is unidiomatic Chinese; earlier review updated several strings to 释放爆发 but missed this callout. |
| style | Yes, Save to Health | 好，保存到“健康” | 保存到“健康” | Drops literal English calque 好， so the iOS alert/sheet button is concise and verb-first. |
| style | 2-Min Brush | 2分钟刷牙 | 2 分钟刷牙 | Restores consistent spacing between digits and CJK characters to match 🪥 2 分钟刷牙 and Apple's Simplified Chinese typography. |
| style | Start 2-Min Brush | 开始2分钟刷牙 | 开始 2 分钟刷牙 | Aligns number-CJK spacing with the rest of zh.json and Apple Simplified Chinese store benchmarks. |
| style | Progress, Habit Stamps and settings are saved only on this device. A Sync Code or backup file is made on the device, and only you can copy it to your other devices. A grown-up can erase all saved data at any time with Erase Save. On iPhone, a grown-up can choose to save each brush to Apple Health; MouthLife never reads health data. | 进度、刷牙印章和设置只保存在这台设备上。同步码或备份文件在设备上生成，只有你能把它复制到你的其他设备。家长可以随时通过“清除存档”清除所有已保存的数据。在 iPhone 上，家长可以选择将每次刷牙保存到 Apple“健康”；MouthLife 从不读取健康数据。 | 进度、习惯印章和设置只保存在这台设备上。同步码或备份文件在设备上生成，只有你能把它复制到其他设备。家长可以随时通过“清除存档”清除所有已保存的数据。在 iPhone 上，家长可以选择将每次刷牙保存到 Apple“健康”；MouthLife 从不读取健康数据。 | Fixes 刷牙印章 -> 习惯印章 (glossary term) and removes repetitive possessive 你的 before 其他设备. |
| style | 📋 Copy ML2 Code | 📋 复制 ML2 代码 | 📋 复制 ML2 同步码 | Uses 代码 (programming code) instead of the glossary term 同步码 used across the Sync screen. |
| style | ▶ TAP TO RESUME | ▶ 点击继续 | ▶ 轻点继续 | Uses touch-accurate 轻点 rather than mouse 点击 on the touch-screen resume prompt. |
| style | GET INVOLVED (OPENS IN SAFARI) | 参与进来（在 SAFARI 中打开） | 参与公益（在 Safari 中打开） | Fixes all-caps SAFARI branding and replaces literal 参与进来 with clearer 参与公益. |

## Apple-only English strings (not in the shared list; check in the Swift source)

| Type | Where | Now | Proposed |
|---|---|---|---|
| awkward | `BrushCoachCopy.surfaceActionBadge(.innerTongue).headline` | INSIDE • TILT FRONT | INSIDE • FRONT UPRIGHT |
| awkward | `BrushCoachCopy.surfaceActionBadge(.innerTongue).angleTag` | VERTICAL TIP | UP & DOWN |
| awkward | `BrushCoachCopy.flossHeadline(style: .flossPick, stepIndex: 1).actionBadge` | LEAN RIGHT • HUG TOOTH WALL | LEAN RIGHT • HUG THE SIDE |
| awkward | `BrushCoachCopy.mouthwashHeadline(stepIndex: 1).actionBadge` | PUMP VIGOROUSLY BETWEEN TEETH | SWISH BETWEEN YOUR TEETH |
| wrong | `BrushCoachCopy.mouthwashHeadline(stepIndex: 1).ruleTag` | ALL 26 GAPS | EVERY GAP |
| awkward | `BrushCoachCopy.gyroSwishStatusLabel(isHandheld: true)` | LIVE TILT SLOSH | TILT TO SWISH |
| style | `WidgetWord.weekName` | This week | This Week |
| awkward | `WidgetWord.lockName` | MouthLife | 2-Min Brush |
| style | `WatchWord.savedOnWatch` | Saved on watch | Saved on Watch |
| style | `WatchWord.keepGoing` | Keep going | Resume |

## Proposed App Store listing



**Subtitle** *(27 / 30 characters)*:
```
2-Min Brush Timer & 3D Game
```

**Promotional Text** *(154 / 170 characters)*:
```
A calm 2-minute brushing timer for kids and adults, with guided flossing, Apple Watch, and a 3D game. No ads, no accounts, and nothing leaves your device.
```

**Description** *(2,188 / 4,000 characters)*:
```
MouthLife turns daily brushing into a calm, rewarding routine for ages 6 and up — kids and adults alike.

2-MINUTE BRUSHING TIMER
• Follow a guided 2-minute brush across all four quarters of your mouth — outside, chewing, and inside surfaces — with a 3D bathroom-mirror view.
• Works hands-free on the bathroom counter with any manual or electric toothbrush, guided by gentle chimes and minimal one-word voice cues.
• Continue with a guided 45-second floss (pick or string) and an optional fluoride rinse that a grown-up can turn on in Settings. Both wait for a tap so nobody is rushed.
• Stopped early? It still counts as a good try — with no scolding and no streaks to lose.

3D TOOTH-CLEANING GAME
• Pilot HYDRA-1, a tiny tooth-cleaning ship, across five cities — from Toronto, New Orleans, Tokyo, and Accra to Station Aurora in orbit.
• Scrub away plaque, floss tight gaps, wake helper germs, and seal zones with Fluoride Surge.
• Every city you clean adds a bright white piece to Starlight Sparkle, a glowing tooth at the top of a crystal mountain.

REAL DENTAL SCIENCE
• Explore an interactive 32-tooth chart with a Spot Quiz and a Tooth History Book spanning from 1498 Beijing to Skylab.
• Learn why tooth enamel is harder than iron, how saliva and fluoride protect against acid, and why flossing reaches the hidden sides of every tooth.

BUILT FOR YOUR APPLE DEVICES
• Works on iPhone, iPad, and Mac, with Home Screen and Lock Screen widgets for today’s brushes and your week at a glance.
• Includes an Apple Watch app with wrist taps and Always On support so you can brush right from your wrist.
• Optional morning and evening brush reminders, plus opt-in saving to Apple Health as Toothbrushing (MouthLife never reads data from Health).
• Move progress between devices using a portable Sync Code — no account required.

PRIVATE AND KIND BY DESIGN
• Free with no ads, no accounts, no tracking, and no in-app purchases. Everything stays on your device.
• Grown-up settings and optional links to dental charities wait behind a grown-up math question.

EIGHT LANGUAGES
• English, Spanish, French, German, Japanese, Korean, Portuguese, and Chinese.

MouthLife is an educational game and brushing timer, not a medical tool.
```

**Keywords** *(97 / 100 characters, commas, no spaces)*:
```
toothbrush,brushing,floss,rinse,teeth,dental,oral,plaque,fluoride,kids,family,habit,routine,watch
```
