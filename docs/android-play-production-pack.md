# MouthLife - Complete Google Play Store & Production Submission Pack (`1.2.0`, `versionCode 14`)

Prepared for the completed 16-day closed test (`16/16` days complete on 2026-12-17) and first Google Play Production submission of `org.mouthlife.plaque` (`versionName "1.2.0"`, `versionCode 14`; companion Wear OS release `versionCode 1000002`).

> House rules (`AGENTS.md`, `store/google-play/listing.md`, `docs/android-plan.md`):
> 1. **Zero "kids" / audience wording** anywhere in the Title, Short Description, Full Description, Tags, or Release Notes across all 10 languages.
> 2. **No personal developer contact email** appears anywhere in this repository.

---

## 1. Store Settings & Categorization (`Grow users -> Store presence -> Store settings`)

| Google Play Console Field | Value to Enter / Select | Notes |
| :--- | :--- | :--- |
| **App or game** | `App` | Matches the active Play listing (`Health & Fitness`). |
| **Category** | `Health & Fitness` | Primary category for daily brushing timers and oral-health guides. |
| **Manage tags** (select up to 5, **no kids/parenting tags**) | `Health & fitness`, `Personal care`, `Education`, `Fitness`, `Medical` *(pick the closest audience-neutral health/wellness/education tags offered in Play Console's picker; never select Parenting or Kids tags)* | Powers Play Store category filter chips without labeling the app as child-specific. |
| **Email address** *(required)* | *(Already entered directly in Play Console by the owner)* | Never echoed or modified by tools. |
| **Website** | `https://jbrick2070.github.io/MouthLife/` | Already populated in Play Console. |
| **Phone number** *(optional)* | *(Leave blank)* | Keeps personal phone details private per `AGENTS.md` §2.4. |
| **External marketing** | **Checked** (`Advertise my app outside of Google Play`) | Standard Play visibility setting. |

---

## 2. Complete Graphic Assets Matrix (Every Device Form Factor Filled)

| Asset Slot in Play Console | Specs Verified | Exact Repo Files |
| :--- | :--- | :--- |
| **App icon** | `512 x 512`, 24-bit PNG, no alpha | `store/google-play/icon-512.png` *(already uploaded)* |
| **Feature graphic** | `1024 x 500`, 24-bit PNG, no alpha | `store/google-play/feature-1024x500.png` *(already uploaded)* |
| **Phone screenshots** (4) | `1145 x 2290` (1:2), PNG | `store/google-play/phone/01-home.png` through `04-city.png` *(already uploaded)* |
| **7-inch tablet screenshots** (4) | `1080 x 1920` (9:16), 24-bit PNG | `store/google-play/tablet-7in/01-home.png` through `04-ending.png` *(already uploaded)* |
| **10-inch tablet screenshots** (4) | `1440 x 2560` (9:16), 24-bit PNG | `store/google-play/tablet-10in/01-home.png` through `04-ending.png` *(already uploaded)* |
| **Desktop / Chromebook screenshots** (8, localized across all 10 languages) | `1920 x 1080` (16:9), 24-bit PNG | `store/microsoft-store/screenshots/<locale>/01-home.png` through `08-tooth-chart.png` *(skip `10-controls.png` which shows Windows Xbox labels)* |
| **Wear OS screenshots** (6) | `454 x 454` (1:1), 24-bit PNG, no alpha | `store/google-play/wear/1-ready.png` through `6-brush-tile.png` *(already uploaded)* |

---

## 3. Main Store Listing - English (Default, `en-US`)

Aligned directly with `store/app-store/listing.md` and `store/microsoft-store/text/en-us.json`: clean `MouthLife` title, audience-neutral wording (zero mention of kids/children), explicit accessibility & comfort features (`docs/accessibility-audit.md`), dash-free punctuation, and zero Play-flagged pricing words in Title or Short Description.

### App Title (9 / 30 characters)
```text
MouthLife
```

### Short Description (75 / 80 characters)
```text
A calm 2-minute brushing timer with guided flossing and a 3D cleaning game.
```

### Full Description (`en-US`)
```text
MouthLife turns daily brushing into a calm, rewarding routine, with a 3D game to look forward to.

2-MINUTE BRUSHING TIMER
• Follow a guided 2-minute brush across all four quarters of your mouth (outside, chewing, and inside surfaces), with a mirrored 3D mouth that shows where to brush next.
• Works hands-free on the bathroom counter with any manual or electric toothbrush, guided by gentle chimes, optional one-word spoken cues, and optional vibration pulses.
• Continue with a tap-to-start 45-second guided floss (pick or string) and an optional 60-second fluoride rinse step for ages 6 and up. The rinse step is on by default and can be turned off in Settings.
• Stopped early? It still counts as a good try, with no scolding, no streak-loss penalties, and automatic recovery if a session is interrupted.

3D TOOTH-CLEANING GAME
• Pilot HYDRA-1, a tiny tooth-cleaning ship, across five handcrafted cities, from Toronto, New Orleans, Tokyo, and Accra to Station Aurora in orbit, plus timed Pulp Rescue runs.
• Scrub away plaque, floss through tight gaps, wake helper colonies, reveal hidden buildup with Disclose Scan, and seal districts with Fluoride Surge.
• Every city you clean ends in a 3D fireworks show over its skyline and adds a bright white piece to Starlight Sparkle, a glowing prize tooth at the top of a crystal mountain.

REAL DENTAL SCIENCE
• Explore an interactive 32-tooth chart with Universal, FDI, and Palmer numbering, a Spot That Tooth quiz, tooth cross-section layers, and a Tooth History Book spanning from 1498 Beijing to Skylab.
• Learn why tooth enamel is the hardest part of your body, how saliva and fluoride protect against acid, and why flossing reaches the hidden sides of every tooth.

ACCESSIBILITY AND COMFORT BUILT IN
• Adjustable Text Size (Standard, Large, and Larger) in Settings.
• Reduced Motion support (follows system Reduce Motion automatically, plus Less Camera Motion) and an independent Vibration switch.
• High-contrast dark interface throughout, with shapes, icons, checkmarks, and on-screen text accompanying every color state and spoken cue.
• Flexible controls: play with touch, keyboard, or a standard game controller, with full button rebinding, hold/toggle/auto-scrub options, pause anywhere, and Android predictive back navigation.

PRIVATE AND KIND BY DESIGN
• Works 100% offline with no internet permission, no ads, no accounts, no tracking, and no in-app purchases. Everything stays on your device.
• Move progress between devices anytime using a portable ML2 Sync Code, with no sign-in required.
• Links to dental charities (SmileOnU, Remote Area Medical, and America's Dentists Care Foundation) wait behind a quick math question.

TEN LANGUAGES
• Full interface and spoken voice cues in English, Spanish, French, German, Japanese, Korean, Portuguese, Simplified Chinese, Traditional Chinese (Taiwan), and Traditional Chinese (Hong Kong, with Cantonese voice cues).

MouthLife is an educational game and brushing timer, not a medical tool or a substitute for professional dental advice.
```

---

## 4. Localized Play Store Listings (All 10 Additional Locale Entries)

Derived from `store/microsoft-store/text/*.json` and adapted for Android + accessibility features, with **zero "kids" / audience wording** and zero Play-prohibited pricing words in Short Descriptions.

### Spanish (`es-419` and `es-ES`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (75 / 80):** `Temporizador de cepillado de 2 min con hilo dental guiado y juego 3D.`
- **Full Description:**
```text
MouthLife convierte el cepillado diario en una rutina tranquila y gratificante, con un juego 3D que te apetecerá jugar.

TEMPORIZADOR DE CEPILLADO DE 2 MINUTOS
• Sigue un cepillado guiado de 2 minutos por los cuatro cuadrantes de la boca (caras exteriores, de masticación e interiores), con una boca 3D en espejo que muestra dónde cepillar a continuación.
• Tonos suaves, indicaciones de voz breves opcionales y pulsos suaves de vibración te ayudan a seguir el ritmo sin usar las manos, con cualquier cepillo manual o eléctrico.
• Continúa con 45 segundos guiados de hilo dental (portahilo o hilo) y un enjuague con flúor opcional a partir de los 6 años, activable o desactivable en Ajustes.
• ¿Has parado antes de tiempo? Aun así cuenta como un buen intento, sin regañinas, sin perder rachas y con recuperación automática si se interrumpe la sesión.

JUEGO 3D DE LIMPIEZA DENTAL
• Pilota HYDRA-1, una diminuta nave de limpieza dental, por cinco ciudades, desde Toronto, Nueva Orleans, Tokio y Acra hasta la Estación Aurora en órbita, además de misiones de Rescate de pulpa.
• Limpia la placa a fondo, pasa el hilo dental por los huecos estrechos, despierta colonias aliadas y sella zonas con el Impulso de flúor.
• Cada ciudad que limpias termina con un espectáculo 3D sobre su horizonte y añade una pieza blanca brillante a Brillo de Estrellas, en la cima de una montaña de cristal.

CIENCIA DENTAL REAL
• Explora un diagrama interactivo de 32 dientes con el cuestionario ¡Encuentra ese diente!, capas internas del diente y un Libro de historia dental desde el Pekín de 1498 hasta Skylab.
• Descubre por qué el esmalte dental es la parte más dura del cuerpo, cómo la saliva y el flúor protegen frente al ácido y por qué el hilo dental llega a los lados de cada diente.

ACCESIBILIDAD Y COMODIDAD INTEGRADAS
• Tamaño de texto ajustable (Estándar, Grande y Más grande), Movimiento reducido, interruptor independiente de Vibración e interfaz oscura de alto contraste con texto en pantalla para cada aviso de voz.
• Controles flexibles: pantalla táctil, teclado o mando de juego, con opción de fregado automático y pausa en cualquier momento.

PRIVADO Y AMABLE POR DISEÑO
• Funciona 100% sin conexión: sin permiso de internet, sin anuncios, sin cuentas, sin rastreo y sin compras integradas. Todo se queda en tu dispositivo.
• Transfiere tu progreso entre dispositivos con un Código de sincronización ML2 sin crear cuenta. Los enlaces a organizaciones benéficas dentales están protegidos por una breve operación matemática.

DIEZ IDIOMAS
• Interfaz y guía de voz en inglés, español, francés, alemán, japonés, coreano, portugués, chino simplificado y chino tradicional (Taiwán y Hong Kong).

MouthLife es un juego educativo y un temporizador de cepillado, no una herramienta médica.
```

### Japanese (`ja-JP`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (38 / 80):** `落ち着いた2分間の歯磨きタイマーとフロスガイド、5つの都市を巡る3Dゲーム。`
- **Full Description:**
```text
MouthLifeは、毎日の歯磨きを穏やかで充実した習慣に変え、遊びたくなる3Dゲームをお届けします。

2分間の歯磨きタイマー
• ガイド付きの2分歯磨きで、お口の4つのエリア（外側・噛み合わせ・内側）を順番に磨けます。鏡と同じ向きの3Dのお口が次に磨く場所を示します。
• やさしいチャイム音、選べる一言の音声ガイド、心地よい振動により、手磨き歯ブラシでも電動歯ブラシでも洗面台に置いたままペースを保てます。
• 続けて、タップで始まるガイド付きの45秒フロス（ピックまたは糸フロス）と、6歳以上向けの任意で選べるフッ素うがいを行えます。うがいステップは「設定」からいつでもオン・オフできます。
• 途中で止めても問題ありません。良い取り組みとして記録され、叱られたり連続記録が失われたりすることはなく、中断時も自動で保護されます。

3D歯のお掃除ゲーム
• 歯をきれいにする小さな船「HYDRA-1」を操縦し、トロント、ニューオーリンズ、東京、アクラから軌道上のステーション・オーロラまで、5つの都市と神経レスキューを巡ります。
• 歯垢をこすり落とし、狭いすき間をフロスで掃除し、お助け菌を目覚めさせ、フッ素サージでエリアを守ります。
• 都市をきれいにするたびに街並みの上空に花火が上がり、水晶の山の頂上で輝く歯「星のきらめき」に明るい白のピースが1つ加わります。

本格的な歯の科学
• インタラクティブな32本の歯の図と「どの歯か見つけましょう！」クイズ、歯の断面構造、さらに1498年の北京からSkylabまでをたどる「歯の歴史の本」を楽しめます。
• 歯のエナメル質が体の中で最も硬い理由、唾液とフッ素が酸から歯を守る仕組み、そしてフロスがすべての歯の側面まで届く理由を学べます。

アクセシビリティと快適機能
• 文字サイズ調整（標準・大・特大）、視差効果とカメラの動きの軽減、振動の個別スイッチ、高コントラストのダーク画面、音声ガイドの画面テキスト表示に対応。
• タッチ操作、キーボード、ゲームコントローラーに対応し、自動スクラブやボタン変更、いつでも一時停止が可能です。

プライバシーとやさしさを重視した設計
• インターネット権限なし、広告なし、アカウント登録なし、トラッキングなし、アプリ内課金なしの完全オフライン設計。すべてのデータは端末内に保存されます。
• ML2同期コードを使えば、アカウント不要で他の端末と進行状況をやり取りできます。歯科関連の慈善団体へのリンクは簡単な計算問題の先に配置されています。

10言語に対応
• 英語、スペイン語、フランス語、ドイツ語、日本語、韓国語、ポルトガル語、簡体字中国語、台湾向け繁体字中国語、香港向け繁体字中国語（広東語音声対応）。

MouthLifeは教育用ゲームおよび歯磨きタイマーであり、医療ツールではありません。
```

### German (`de-DE`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (74 / 80):** `Ruhiger 2-Minuten-Zahnputz-Timer mit Zahnseide-Guide und 3D-Zahnputzspiel.`
- **Full Description:**
```text
MouthLife macht das tägliche Zähneputzen zu einer ruhigen, lohnenden Routine, mit einem 3D-Spiel, auf das du dich freuen kannst.

2-MINUTEN-ZAHNPUTZ-TIMER
• Folge einer geführten 2-Minuten-Putzrunde durch alle vier Viertel deines Mundes (Außen-, Kau- und Innenflächen), mit einem gespiegelten 3D-Mund, der zeigt, wo du als Nächstes putzt.
• Sanfte Klänge, optionale kurze Sprachansagen und sanfte Vibrationsimpulse halten dich freihändig im Takt, egal ob mit Handzahnbürste oder elektrischer Zahnbürste.
• Mach weiter mit 45 Sekunden geführter Zahnseide (Stick oder Faden) und einer optionalen Fluoridspülung ab 6 Jahren, jederzeit in den Einstellungen umschaltbar.
• Früher aufgehört? Das zählt trotzdem als guter Versuch, ohne Schimpfen, ohne verlorene Serien und mit automatischer Sicherung bei Unterbrechungen.

3D-ZAHNREINIGUNGSSPIEL
• Steuere HYDRA-1, ein winziges Zahnreinigungsschiff, durch fünf Städte, von Toronto, New Orleans, Tokio und Accra bis zur Station Aurora im Orbit, plus Zahnmark-Rettung.
• Schrubbe Zahnbelag weg, reinige enge Zwischenräume mit Zahnseide, wecke Helferkeime und versiegle Bereiche mit dem Fluorid-Schub.
• Jede gereinigte Stadt endet mit einem Feuerwerk über ihrer Skyline und fügt Sternenglanz, einem leuchtenden Zahn auf einem Kristallberg, ein strahlend weißes Stück hinzu.

ECHTE ZAHNWISSENSCHAFT
• Entdecke ein interaktives 32-Zähne-Schema mit dem Quiz „Finde den Zahn!“, Zahnschichten sowie einem Zahn-Geschichtsbuch vom Peking des Jahres 1498 bis zu Skylab.
• Erfahre, warum Zahnschmelz das härteste Material deines Körpers ist, wie Speichel und Fluorid vor Säuren schützen und warum Zahnseide auch die Seiten jedes Zahns erreicht.

BARRIEREFREIHEIT UND KOMFORT
• Einstellbare Textgröße (Standard, Groß, Größer), Reduzierte Bewegung, eigener Vibrationsschalter sowie eine kontrastreiche dunkle Oberfläche mit Bildschirmtext für jeden Sprachhinweis.
• Flexible Steuerung per Touchscreen, Tastatur oder Game-Controller, inklusive Auto-Schrubben, Tastenbelegung und jederzeitiger Pause.

PRIVAT UND FREUNDLICH VON GRUND AUF
• Funktioniert zu 100 % offline: ohne Internetberechtigung, ohne Werbung, ohne Konto, ohne Tracking und ohne In-App-Käufe. Alles bleibt auf deinem Gerät.
• Übertrage deinen Fortschritt jederzeit per ML2-Sync-Code ohne Anmeldung zwischen Geräten. Links zu zahnmedizinischen Hilfsorganisationen liegen hinter einer kurzen Rechenaufgabe.

ZEHN SPRACHEN
• Englisch, Spanisch, Französisch, Deutsch, Japanisch, Koreanisch, Portugiesisch, Chinesisch (vereinfacht) sowie Chinesisch (traditionell für Taiwan und Hongkong).

MouthLife ist ein Lernspiel und Zahnputz-Timer, kein medizinisches Hilfsmittel.
```

### French (`fr-FR`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (77 / 80):** `Minuteur de brossage calme de 2 min avec fil dentaire guidé et jeu dentaire.`
- **Full Description:**
```text
MouthLife transforme le brossage quotidien en une routine calme et gratifiante, avec un jeu 3D que vous aurez plaisir à retrouver.

MINUTEUR DE BROSSAGE DE 2 MINUTES
• Suivez un brossage guidé de 2 minutes sur les quatre quarts de la bouche (faces extérieures, de mastication et intérieures), avec une bouche 3D en miroir qui montre où brosser ensuite.
• Des carillons doux, des indications vocales brèves facultatives et de légères vibrations accompagnent toute brosse à dents manuelle ou électrique en mode mains libres.
• Poursuivez avec un passage guidé de 45 secondes au fil dentaire (porte-fil ou fil) et un rinçage au fluor facultatif à partir de 6 ans, activable ou désactivable dans Réglages.
• Arrêté plus tôt ? Cela compte quand même comme un bon essai, sans reproche, sans série à perdre et avec sauvegarde automatique en cas d'interruption.

JEU 3D DE NETTOYAGE DES DENTS
• Pilotez HYDRA-1, un minuscule vaisseau nettoyeur de dents, à travers cinq villes, de Toronto, La Nouvelle-Orléans, Tokyo et Accra jusqu'à Station Aurora en orbite, ainsi que les missions Secours pulpe.
• Délogez la plaque dentaire, passez le fil dentaire dans les espaces étroits, réveillez les colonies alliées et scellez les zones avec Vague de fluor.
• Chaque ville nettoyée s'achève par un feu d'artifice au-dessus de son horizon et ajoute une pièce d'un blanc brillant à Éclat d'étoiles, au sommet d'une montagne de cristal.

DE LA VRAIE SCIENCE DENTAIRE
• Explorez un schéma interactif des 32 dents avec le quiz « Trouve cette dent ! », l'anatomie de la dent et le Livre d'histoire des dents, du Pékin de 1498 à Skylab.
• Découvrez pourquoi l'émail des dents est la partie la plus dure du corps, comment la salive et le fluor protègent contre l'acidité, et pourquoi le fil dentaire atteint les côtés de chaque dent.

ACCESSIBILITÉ ET CONFORT INTÉGRÉS
• Taille du texte réglable (Standard, Grand, Très grand), Mouvement réduit, réglage indépendant des vibrations et interface sombre à contraste élevé avec affichage visuel de chaque repère vocal.
• Commandes souples : écran tactile, clavier ou manette, avec option de brossage automatique, touches personnalisables et pause à tout moment.

CONFIDENTIEL ET BIENVEILLANT PAR CONCEPTION
• Fonctionne 100 % hors ligne : aucune permission Internet, aucune publicité, aucun compte, aucun suivi et aucun achat intégré. Tout reste sur votre appareil.
• Transférez votre progression entre vos appareils avec un Code synchro ML2 sans compte. Les liens vers des associations caritatives dentaires sont protégés par un petit calcul.

DIX LANGUES
• Anglais, espagnol, français, allemand, japonais, coréen, portugais, chinois simplifié et chinois traditionnel (Taïwan et Hong Kong).

MouthLife est un jeu éducatif et un minuteur de brossage, pas un outil médical.
```

### Portuguese (`pt-BR`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (76 / 80):** `Temporizador tranquilo de escovação de 2 min com fio dental guiado e jogo 3D`
- **Full Description:**
```text
O MouthLife transforma a escovação diária em uma rotina tranquila e gratificante, com um jogo 3D para aproveitar depois.

TEMPORIZADOR DE ESCOVAÇÃO DE 2 MINUTOS
• Siga uma escovação guiada de 2 minutos pelos quatro quadrantes da boca (superfícies externa, de mastigação e interna), com uma boca 3D espelhada que mostra onde escovar em seguida.
• Toques suaves, orientações faladas opcionais e vibração leve mantêm você no ritmo sem usar as mãos, com qualquer escova manual ou elétrica.
• Continue com 45 segundos guiados de fio dental (com haste ou fio) e um enxágue opcional com flúor a partir dos 6 anos, fácil de ativar ou desativar nas Configurações.
• Parou antes do fim? Ainda conta como uma boa tentativa, sem broncas, sem sequências para perder e com proteção automática se a sessão for interrompida.

JOGO 3D DE LIMPEZA DOS DENTES
• Pilote a HYDRA-1, uma pequena nave de limpeza dental, por cinco cidades, de Toronto, Nova Orleans, Tóquio e Acra até a Estação Aurora em órbita, além de missões de Resgate da Polpa.
• Remova a placa, passe fio dental em espaços apertados, acorde colônias ajudantes e sele áreas com o Pulso de Flúor.
• Cada cidade que você limpa termina com um show de fogos sobre o horizonte e adiciona uma peça branca brilhante ao Brilho das Estrelas, no topo de uma montanha de cristal.

CIÊNCIA ODONTOLÓGICA DE VERDADE
• Explore um mapa interativo de 32 dentes com o quiz Ache Esse Dente!, camadas internas do dente e o Livro de História dos Dentes, de Pequim em 1498 até a Skylab.
• Descubra por que o esmalte dentário é a parte mais dura do corpo, como a saliva e o flúor protegem contra ácidos e por que o fio dental alcança as laterais de cada dente.

ACESSIBILIDADE E CONFORTO INTEGRADOS
• Tamanho de texto ajustável (Padrão, Grande e Maior), Movimento reduzido, controle independente de Vibração e interface escura de alto contraste com texto na tela para cada aviso falado.
• Controles flexíveis por toque, teclado ou controle de jogo, incluindo escovação automática, remapeamento de botões e pausa a qualquer momento.

PRIVADO E GENTIL POR NATUREZA
• Funciona 100% offline: sem permissão de internet, sem anúncios, sem contas, sem rastreamento e sem compras no aplicativo. Tudo fica no seu aparelho.
• Leve seu progresso entre dispositivos com um Código de Sincronia ML2 sem precisar de conta. Links para instituições beneficentes de saúde bucal ficam atrás de uma pergunta rápida de matemática.

DEZ IDIOMAS
• Inglês, espanhol, francês, alemão, japonês, coreano, português, chinês simplificado e chinês tradicional (Taiwan e Hong Kong).

O MouthLife é um jogo educativo e temporizador de escovação, não uma ferramenta médica.
```

### Korean (`ko-KR`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (44 / 80):** `차분한 2분 양치 타이머와 치실 가이드, 다섯 도시를 깨끗이 닦는 3D 게임`
- **Full Description:**
```text
MouthLife는 매일의 양치를 차분하고 보람찬 습관으로 바꿔 주고, 기대되는 3D 게임까지 더해 줍니다.

2분 양치 타이머
• 거울과 같은 방향의 3D 구강 모델과 함께 입안 네 구역(바깥면, 씹는 면, 안쪽 면)을 따라 2분 양치 가이드를 진행해 보세요.
• 부드러운 차임벨, 선택형 한 단어 음성 안내, 은은한 진동 알림이 있어 일반 칫솔이나 전동 칫솔 모두 손을 쓰지 않고 리듬을 유지할 수 있어요.
• 이어서 탭으로 시작하는 45초 치실 가이드(치실 픽 또는 실 치실)와 만 6세 이상을 위한 선택형 불소 가글 단계를 진행할 수 있으며, 설정에서 언제든 켜고 끌 수 있어요.
• 중간에 멈춰도 괜찮아요. 좋은 시도로 기록되며 꾸짖거나 끊어질 연속 기록이 없고, 도중에 중단되어도 진행 기록이 자동으로 보호됩니다.

3D 치아 청소 게임
• 작은 치아 청소 함선 HYDRA-1을 조종해 토론토, 뉴올리언스, 도쿄, 아크라를 거쳐 궤도 위의 오로라 정거장까지 다섯 도시와 치수 구출 미션을 누벼 보세요.
• 치태를 말끔히 닦아 내고, 좁은 틈새를 치실로 청소하고, 도우미 균을 깨운 뒤 불소 파동으로 구역을 보호하세요.
• 도시를 깨끗이 청소할 때마다 스카이라인 위로 불꽃놀이가 펼쳐지고, 수정 산 꼭대기에서 빛나는 치아인 별빛 반짝이에 눈부신 하얀 조각이 하나씩 더해집니다.

진짜 치아 과학
• 대화형 32개 치아 차트와 그 치아를 찾아봐요! 퀴즈, 치아 단면 구조, 그리고 1498년 베이징에서 Skylab까지 이어지는 치아 역사책을 탐험해 보세요.
• 치아 법랑질이 우리 몸에서 가장 단단한 부위인 이유, 침과 불소가 산으로부터 치아를 지키는 원리, 치실이 모든 치아의 옆면에 닿는 이유를 알아보세요.

접근성과 편안한 플레이
• 글자 크기 조절(표준, 크게, 더 크게), 모션 줄이기, 개별 진동 스위치, 고대비 다크 인터페이스 및 모든 음성 안내의 화면 텍스트 표시를 지원해요.
• 터치, 키보드, 게임 컨트롤러 조작과 자동 문지르기, 버튼 변경, 언제든 일시정지를 지원합니다.

사생활을 지키고 배려하는 설계
• 인터넷 권한 없음, 광고 없음, 계정 없음, 추적 없음, 인앱 결제 없음의 100% 오프라인 앱으로 모든 데이터는 기기에만 머뭅니다.
• ML2 연동 코드로 계정 없이 다른 기기와 진행 상황을 옮길 수 있으며, 치과 자선단체 링크는 간단한 수학 문제 뒤에 배치되어 있습니다.

10개 언어 지원
• 영어, 스페인어, 프랑스어, 독일어, 일본어, 한국어, 포르투갈어, 중국어 간체, 중국어 번체(대만 및 홍콩 광둥어 음성 지원).

MouthLife는 교육용 게임이자 양치 타이머이며, 의료용 도구가 아닙니다.
```

### Simplified Chinese (`zh-CN`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (34 / 80):** `轻松舒缓的2分钟刷牙计时器与牙线引导，搭配五座城市的3D洁牙游戏`
- **Full Description:**
```text
MouthLife 把每天刷牙变成轻松又有成就感的日常习惯，还有一款让人期待的 3D 游戏。

2 分钟刷牙计时器
• 跟随 2 分钟刷牙引导，依次清洁口腔四个区域（外侧面、咀嚼面和内侧面），镜像对齐的 3D 口腔模型会实时指示下一步该刷哪里。
• 柔和提示音、可选简短语音提示与轻柔振动反馈陪伴全程，无论手动牙刷还是电动牙刷，放在洗手台上即可免持跟刷。
• 接着进行点击即始的 45 秒牙线引导（支持牙线棒或细牙线），以及适合 6 岁及以上人群的可选含氟漱口步骤，可在“设置”中随时开关。
• 提前结束了？同样算作一次很棒的尝试，不会责备你，没有断签惩罚，中途暂停或中断也会自动保护进度。

3D 洁牙游戏
• 驾驶微型洁牙飞船 HYDRA-1 飞越五座城市，从多伦多、新奥尔良、东京和阿克拉一路飞向轨道上的极光空间站，并挑战牙髓救援任务。
• 刷走牙菌斑、用牙线清理狭窄牙缝、唤醒帮手菌落，并用氟力爆发封护各个街区。
• 每清理完一座城市，城市天际线上方都会绽放 3D 烟花秀，并为水晶山顶发光的奖励牙齿“星光闪闪”添上一块亮白拼块。

真实的口腔科学知识
• 探索可交互的 32 颗牙齿图谱，挑战“找出那颗牙！”小测验、查看牙齿剖面结构，并翻阅从 1498 年北京一路讲到 Skylab 的《牙齿历史书》。
• 了解为什么牙釉质是人体最坚硬的部分、唾液和氟化物如何抵御酸性物质，以及为什么使用牙线才能清洁到每颗牙齿的侧面。

无障碍与舒适体验
• 内置文字大小调节（标准、大、更大）、减少动态效果、独立振动开关，以及高对比度深色界面与语音同步屏幕文字提示。
• 支持触控、键盘与标准游戏手柄，提供自动刷洗、按键自定义与随时暂停。

注重隐私，温和友善的设计
• 100% 离线运行：无联网权限、无广告、无需账号、无跟踪、无应用内购买，所有数据均保留在你的设备上。
• 可使用 ML2 同步码在多台设备间转移进度，全程无需登录。口腔公益组织的外部链接需先回答一道简单的数学题方可打开。

支持十种语言
• 英语、西班牙语、法语、德语、日语、韩语、葡萄牙语、简体中文，以及繁体中文（台湾）和繁体中文（香港粤语语音）。

MouthLife 是一款教育游戏和刷牙计时器，并非医疗工具。
```

### Traditional Chinese - Taiwan (`zh-TW`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (34 / 80):** `輕鬆平和的2分鐘刷牙計時器與牙線引導，搭配五座城市的3D潔牙遊戲`
- **Full Description:**
```text
MouthLife 讓每天刷牙變成輕鬆又有成就感的日常習慣，還有一款值得期待的 3D 遊戲等你體驗。

2 分鐘刷牙計時器
• 跟著引導完成 2 分鐘刷牙，清潔口腔的四個區域（外側、咬合面與內側），鏡像對齊的 3D 口腔畫面清楚顯示接下來要刷哪裡。
• 柔和的提示音、可選的簡短語音提示與輕柔震動回饋，無論使用手動牙刷或電動牙刷，放在洗手台上都能免持跟上節奏。
• 接著進行點擊即始的 45 秒牙線清潔引導（可用牙線棒或細牙線），以及適合 6 歲以上的可選含氟漱口步驟，可在「設定」中隨時切換。
• 提早結束也沒關係，依然算是一次很棒的嘗試，沒有責備，也不會中斷連續紀錄，中途暫停也會自動保護進度。

3D 潔牙遊戲
• 駕駛小小的潔牙飛船 HYDRA-1 飛越五座城市，從多倫多、紐奧良、東京與阿克拉，一路前進到軌道上的極光太空站，並挑戰牙髓救援任務。
• 刷掉牙菌斑、用牙線清理狹窄牙縫、喚醒好菌小幫手，並用「氟力爆發」封護區域。
• 每清潔完一座城市，天際線上就會綻放一場煙火秀，並為水晶山頂上閃耀的牙齒「星光閃閃」增添一塊潔白亮麗的拼片。

真實牙科科學
• 探索互動式 32 顆牙齒圖表並挑戰「找出那顆牙！」測驗、查看牙齒剖面層次，還能翻閱從 1498 年北京一路講到 Skylab 的《牙齒歷史書》。
• 了解為什麼琺瑯質是人體最堅硬的部位、唾液和氟化物如何抵禦酸蝕，以及為什麼使用牙線才能清潔到每顆牙齒的側面。

無障礙與舒適設計
• 內建文字大小調整（標準、大、更大）、減少動態效果、獨立震動開關，以及高對比深色介面與語音同步螢幕文字提示。
• 支援觸控螢幕、鍵盤或標準遊戲控制器，提供自動刷洗、按鍵自訂與隨時暫停。

重視隱私與友善設計
• 100% 離線運作：無網路權限、無廣告、免帳號、無追蹤，也沒有應用程式內購買。所有資料都留在你的裝置裡。
• 使用可攜式 ML2 同步碼即可在不同裝置間轉移進度，完全不需要帳號。前往牙科慈善機構的連結前設有簡單的數學題把關。

支援十種語言
• 英文、西班牙文、法文、德文、日文、韓文、葡萄牙文、簡體中文，以及繁體中文（台灣）與繁體中文（香港粵語語音）。

MouthLife 是一款教育遊戲與刷牙計時器，並非醫療工具。
```

### Traditional Chinese - Hong Kong (`zh-HK`)
- **Title (9 / 30):** `MouthLife`
- **Short Description (34 / 80):** `輕鬆平靜的2分鐘刷牙計時器與牙線指引，外加穿梭五座城市的3D潔牙遊戲`
- **Full Description:**
```text
MouthLife 將每日刷牙變成輕鬆又有成就感的日常習慣，還有一款值得期待的 3D 遊戲。

2 分鐘刷牙計時器
• 跟隨 2 分鐘刷牙指引，刷遍口腔四個區域（外側面、咀嚼面與內側面），鏡像對齊的 3D 口腔模型會清楚指示下一個要刷的位置。
• 柔和的提示音、可選簡短廣東話語音提示同輕柔震動回饋，無論使用手動或電動牙刷，放喺洗手盆旁即可免提跟上節奏。
• 接著進行點按即始的 45 秒牙線指引（牙線棒或細牙線），以及適合 6 歲或以上的可選氟化物漱口步驟，隨時可在「設定」中開關。
• 提早停止了嗎？這仍然算是一次不錯的嘗試，不會責怪你，也沒有連續紀錄會中斷，中途暫停亦會自動保存進度。

3D 潔牙遊戲
• 駕駛迷你潔牙飛船 HYDRA-1 穿梭五座城市，從多倫多、新奧爾良、東京與阿克拉，一路飛往軌道上的極光太空站，加上牙髓救援關卡。
• 刷走牙菌膜、用牙線清潔狹窄牙縫、喚醒益菌幫手，並以「氟力爆發」封護區域。
• 每清潔完一座城市，都會在城市天際線上空上演煙花匯演，並為水晶山頂上閃閃發光的牙齒「星光閃閃」增添一塊潔白拼片。

真實牙科科學
• 探索互動式 32 顆牙齒圖表與「找出那顆牙！」測驗、查看牙齒結構剖面，並翻閱從 1498 年北京講到 Skylab 的《牙齒歷史書》。
• 了解為何琺瑯質是人體最堅硬的部位、唾液和氟化物如何抵禦酸性物質，以及為何使用牙線能清潔每顆牙齒的側面。

無障礙與舒適體驗
• 內置文字大小設定（標準、大、更大）、減少動態效果、獨立震動開關，以及高對比深色介面與語音同步畫面文字提示。
• 支援觸控螢幕、鍵盤與手掣操控，提供自動刷洗、自訂按鍵與隨時暫停。

重視私隱，貼心設計
• 100% 離線運作：無網絡權限、無廣告、無帳戶、無追蹤，也沒有應用程式內購買。所有資料都保留在你的裝置上。
• 使用便攜 ML2 同步碼即可在其他裝置之間移轉進度，無須建立帳戶。前往牙科慈善機構的連結前設有一道簡單數學題。

十種語言
• 英文、西班牙文、法文、德文、日文、韓文、葡萄牙文、簡體中文，以及繁體中文（台灣）和繁體中文（香港廣東話語音）。

MouthLife 是一款教育遊戲及刷牙計時器，並非醫療工具。
```

---

## 5. "What's New in 1.3.0" Release Notes (submitted 2026-12-30)

Translated with agy Neon 2026-12-29 (a model's work, not read by native speakers); all 11 entries are under 500 characters. Microsoft's
"What's new in this version" takes the same text: `es-ES` for its Spanish and the matching entry for its nine other languages.

**Release record:** 1.2.2 (versionCode 18) went live in production on 2026-12-28. On 2026-12-30 1.3.0 (versionCode 19), built from `f1ed1e1d` and signed by the owner, was submitted to Production: full rollout, countries unchanged, managed publishing off. `MouthLife-Android-1.3.0-19.aab` is 80,283,491 bytes, SHA-256 `3ee8f97dd6a5ca0f00d5498be9bbb97126f6e8c9a1e8bd94cd418995f1a7ebe4`, with the same upload certificate as 18. It went live the same morning. Later that day 1.3.0 (versionCode 20), with the fixes from the full-repo review, built from `fb7f5fbe` and signed by the owner, was submitted to Production the same way, with the same notes. `MouthLife-Android-1.3.0-20.aab` is 80,283,818 bytes, SHA-256 `b64d8dea4f4bceb95959ccccca251401a21141980ed3d119d1049bd611798b2c`, with the same upload certificate. The watch app 1.3.0 (versionCode 1000004, `MouthLife-Wear-1.3.0-1000004.aab`, 7,722,411 bytes, SHA-256 `e09102ed3aaac6e06021fa1bc068b37f820de2f4c266d1ffbdc22463997ecb27`) went to the closed Wear OS track with a short English note of its own; Play still shows that track as unavailable until the owner opts in to Wear OS.

```xml
<en-US>
MouthLife 1.3.0 opens the way to three new cities.
• Finish the first five cities to earn a new ship, HYDRA-II.
• Fly it to Geyser Reef, Prism Vault and Lantern Canals, each with its own song and ending.
• Landmarks in Toronto, New Orleans, Accra and Tokyo have richer colors.
• Endings start more smoothly, and the old music stops right away.
• Saving and moving your progress is more reliable.
</en-US>
<es-419>
MouthLife 1.3.0 abre el camino a tres nuevas ciudades.
• Completa las primeras cinco ciudades para ganar una nueva nave, HYDRA-II.
• Vuela en ella al Arrecife de los Géiseres, la Bóveda de Prismas y los Canales de los Faroles, cada ciudad con su propia canción y final.
• Los monumentos de Toronto, Nueva Orleans, Acra y Tokio tienen colores más vivos.
• Los finales empiezan con más fluidez y la música anterior se detiene al instante.
• Guardar y mover tu progreso es más confiable.
</es-419>
<es-ES>
MouthLife 1.3.0 abre el camino a tres nuevas ciudades.
• Completa las cinco primeras ciudades para conseguir una nave nueva, HYDRA-II.
• Vuela con ella al Arrecife de los Géiseres, la Bóveda de Prismas y los Canales de los Faroles, cada ciudad con su propia canción y final.
• Los monumentos de Toronto, Nueva Orleans, Acra y Tokio lucen colores más vivos.
• Los finales empiezan con más fluidez y la música anterior se para al momento.
• Guardar y pasar tu progreso es más fiable.
</es-ES>
<ja-JP>
MouthLife 1.3.0で、新しい3つの街への道が開きます。
• 最初の5つの街をクリアすると、新しい船「HYDRA-II」が手に入ります。
• その船で間欠泉のサンゴ礁、プリズムの宝庫、ランタンの運河へ飛び立てます。それぞれに専用の曲とエンディングがあります。
• トロント、ニューオーリンズ、アクラ、東京のランドマークが、より豊かな色合いになりました。
• エンディングがもっとスムーズに始まり、それまでの音楽もすぐに止まります。
• 進行状況の保存や引き継ぎがより安定しました。
</ja-JP>
<de-DE>
MouthLife 1.3.0 öffnet den Weg zu drei neuen Städten.
• Beende die ersten fünf Städte und hol dir ein neues Schiff: HYDRA-II.
• Flieg damit zu neuen Zielen: Geysirriff, Prismengewölbe und Laternenkanäle – alle mit eigenem Lied und Ende.
• Wahrzeichen in Toronto, New Orleans, Accra und Tokio haben sattere Farben.
• Die Enden starten flüssiger und die vorherige Musik stoppt sofort.
• Das Speichern und Übertragen deines Fortschritts ist zuverlässiger.
</de-DE>
<fr-FR>
MouthLife 1.3.0 ouvre la voie à trois nouvelles villes.
• Finis les cinq premières villes pour gagner un nouveau vaisseau, HYDRA-II.
• Pilote-le vers le Récif des Geysers, la Voûte des Prismes et les Canaux aux Lanternes, chacune avec sa chanson et sa fin.
• Les monuments de Toronto, La Nouvelle-Orléans, Accra et Tokyo ont des couleurs plus riches.
• Les fins démarrent plus en douceur et la musique précédente s'arrête aussitôt.
• Sauvegarder et transférer ta progression est plus fiable.
</fr-FR>
<pt-BR>
MouthLife 1.3.0 abre caminho para três novas cidades.
• Termine as cinco primeiras cidades para ganhar uma nova nave, HYDRA-II.
• Voe com ela até o Recife dos Gêiseres, a Abóbada dos Prismas e os Canais das Lanternas, cada cidade com sua própria música e final.
• Os pontos turísticos de Toronto, Nova Orleans, Acra e Tóquio têm cores mais vivas.
• Os finais começam com mais fluidez e a música anterior para na hora.
• Salvar e transferir seu progresso está mais confiável.
</pt-BR>
<ko-KR>
MouthLife 1.3.0에서 새로운 도시 세 곳으로 가는 길이 열려요.
• 처음 다섯 도시를 마치면 새 비행선 HYDRA-II를 얻을 수 있어요.
• HYDRA-II를 타고 간헐천 산호초, 프리즘 금고, 등불 운하로 날아가 보세요. 각 도시마다 고유한 노래와 엔딩이 있어요.
• 토론토, 뉴올리언스, 아크라, 도쿄의 랜드마크 색감이 더 풍부해졌어요.
• 엔딩이 더 부드럽게 시작되고, 이전 음악은 바로 멈춰요.
• 진행 상황을 저장하고 옮기는 기능이 더 안정적이에요.
</ko-KR>
<zh-CN>
MouthLife 1.3.0 为你开启通往三座新城市的旅程。
• 完成前五座城市，即可获得新飞船 HYDRA-II。
• 驾驶它飞往喷泉礁、棱镜宝库和灯笼运河，每座城市都有专属歌曲和结局。
• 多伦多、新奥尔良、阿克拉和东京的地标色彩更加丰富。
• 结局开始得更流畅，之前的音乐会马上停止。
• 保存和迁移你的进度更加可靠。
</zh-CN>
<zh-TW>
MouthLife 1.3.0 為你開啟通往三座新城市的道路。
• 完成前五座城市，就能獲得新飛船 HYDRA-II。
• 駕駛它飛往噴泉礁、稜鏡寶庫和燈籠運河，每座城市都有專屬歌曲和結局。
• 多倫多、紐奧良、阿克拉和東京的地標色彩更豐富。
• 結局開始得更流暢，之前的音樂會馬上停止。
• 儲存和轉移你的進度更可靠了。
</zh-TW>
<zh-HK>
MouthLife 1.3.0 為你開啟通往三個新城市的旅程。
• 完成首五個城市，便可獲得新飛船 HYDRA-II。
• 駕駛它飛往噴泉礁、棱鏡寶庫及燈籠運河，每個城市都有專屬歌曲及結局。
• 多倫多、新奧爾良、阿克拉及東京的地標色彩更豐富。
• 結局開始得更流暢，之前的音樂會即時停止。
• 儲存及轉移你的進度更可靠。
</zh-HK>
```

## 5a. "What's New in 1.2.2" Release Notes (versionCode 18)

Translated with agy Neon 2026-12-25; all 11 entries are under 500 characters (the longest has 396).

**Release record:** 1.2.1 (versionCode 17) is live in production. On 2026-12-25 1.2.2 (versionCode 18), built from `c493f136` and signed by the owner, was submitted to Production: full rollout, countries unchanged, managed publishing off. `MouthLife-Android-1.2.2-18.aab` is 63,516,010 bytes, SHA-256 `7d653432037f5a7350a8f828ddcaa9a6dd68363f2e38eb96286e23c9d978648b`, with the same upload certificate as 17. The watch app 1.2.2 (versionCode 1000003, `MouthLife-Wear-1.2.2-1000003.aab`, 7,722,426 bytes, SHA-256 `efd75a83d0a43985608bbfc777e999784688671ebdd3e6cbafa2eb1da90a4896`) went to the closed Wear OS track with a short English note of its own; Play shows it as unavailable until the owner opts in to Wear OS. `android:check-bundle` and `android:check-wear-bundle` pass at that commit.

```xml
<en-US>
MouthLife 1.2.2 has a new look and takes better care of your progress.
• Painted evening skies, ivory teeth and gleaming clean streets in every city.
• Your progress is saved more safely.
• The brush guide lights up the tooth you are on.
• Acidic spots are scored more fairly.
• With a controller you can now play every city to the end.
</en-US>
<es-419>
MouthLife 1.2.2 tiene un nuevo aspecto y cuida mejor tu progreso.
• Cielos de atardecer pintados, dientes color marfil y calles limpias que relucen en cada ciudad.
• Tu progreso se guarda de forma más segura.
• La guía de cepillado ilumina el diente en el que estás.
• Las manchas ácidas se puntúan de forma más justa.
• Con un control ya puedes completar todas las ciudades.
</es-419>
<es-ES>
MouthLife 1.2.2 estrena nuevo aspecto y cuida mejor tu progreso.
• Cielos de atardecer pintados, dientes color marfil y calles limpias que relucen en cada ciudad.
• Tu progreso se guarda con más seguridad.
• La guía de cepillado ilumina el diente en el que estás.
• Las manchas ácidas se puntúan de forma más justa.
• Ahora puedes completar todas las ciudades con un mando.
</es-ES>
<ja-JP>
MouthLife 1.2.2は見た目が新しくなり、進行状況をより大切に守ります。
• どの街でも、絵画風の夕空、アイボリー色の歯、きれいにすると輝く通りを楽しめます。
• 進行状況がより安全に保存されます。
• 歯磨きガイドが、今磨いている歯を光らせます。
• 酸性になった部分の採点が、より公平になりました。
• コントローラーで、すべての街を最後までプレイできるようになりました。
</ja-JP>
<de-DE>
MouthLife 1.2.2 hat einen neuen Look und passt besser auf deinen Fortschritt auf.
• Gemalte Abendhimmel, elfenbeinfarbene Zähne und saubere, glänzende Straßen in jeder Stadt.
• Dein Fortschritt wird sicherer gespeichert.
• Der Putz-Coach lässt den Zahn leuchten, an dem du gerade bist.
• Säurestellen werden fairer bewertet.
• Mit einem Controller kannst du jetzt jede Stadt bis zum Ende spielen.
</de-DE>
<fr-FR>
MouthLife 1.2.2 fait peau neuve et prend mieux soin de ta progression.
• Ciels du soir peints, dents couleur ivoire et rues propres qui brillent dans chaque ville.
• Ta progression est enregistrée de façon plus sûre.
• Le guide de brossage illumine la dent sur laquelle tu es.
• Les taches acides sont notées plus équitablement.
• Avec une manette, tu peux désormais terminer toutes les villes.
</fr-FR>
<pt-BR>
MouthLife 1.2.2 está de cara nova e cuida melhor do seu progresso.
• Céus de fim de tarde pintados, dentes cor de marfim e ruas limpas que brilham em cada cidade.
• Seu progresso é salvo com mais segurança.
• O guia de escovação ilumina o dente em que você está.
• As manchas ácidas são pontuadas de forma mais justa.
• Com um controle, agora você pode jogar cada cidade até o fim.
</pt-BR>
<ko-KR>
MouthLife 1.2.2가 새로운 모습으로 바뀌고 진행 상황을 더 잘 지켜줘요.
• 모든 도시에서 회화풍 저녁 하늘, 아이보리색 치아, 깨끗해지면 반짝이는 거리를 만날 수 있어요.
• 진행 상황이 더 안전하게 저장돼요.
• 양치 가이드가 지금 닦고 있는 치아를 밝혀줘요.
• 산성 부위가 더 공정하게 채점돼요.
• 이제 컨트롤러로 모든 도시를 끝까지 플레이할 수 있어요.
</ko-KR>
<zh-CN>
MouthLife 1.2.2 焕然一新，更细心地守护你的进度。
• 每座城市都有彩绘的傍晚天空、象牙色牙齿，以及清洁后闪闪发亮的街道。
• 你的进度保存得更安全。
• 刷牙引导会点亮你正在刷的那颗牙齿。
• 酸性斑点评分更公平。
• 现在可以用手柄把每座城市玩到最后。
</zh-CN>
<zh-TW>
MouthLife 1.2.2 換上新面貌，也更細心守護你的進度。
• 每座城市都有彩繪的傍晚天空、象牙色牙齒，以及清潔後閃閃發亮的街道。
• 你的進度儲存得更安全。
• 刷牙引導會點亮你正在刷的那顆牙齒。
• 酸性斑點的計分更公平。
• 現在可以用控制器把每座城市玩到底。
</zh-TW>
<zh-HK>
MouthLife 1.2.2 換上新面貌，並更妥善保護你的進度。
• 每座城市都有手繪的黃昏天空、象牙色牙齒，以及清潔後閃閃發亮的街道。
• 你的進度儲存得更穩妥。
• 刷牙指引會點亮你正在刷的那顆牙齒。
• 酸性斑點的評分更公平。
• 現在可以用控制器把每座城市玩到最後。
</zh-HK>
```

## 5b. "What's New in 1.2.1" Release Notes (versionCode 17)

Translated by agy Neon 2026-12-21; all 11 entries are under 500 characters.

**Release record:** 1.2.0 (versionCode 16) went live in production on 2026-12-21. The same night 1.2.1 (versionCode 17), built from `b79eb048` and signed by the owner, was submitted to Production: full rollout, countries unchanged, managed publishing off. `MouthLife-Android-1.2.1-17.aab` is 62,606,485 bytes, SHA-256 `6da8afa40bb39a48e69a87fca44605fde82eb57a9a86a5e7e7009b469dceeec6`, with the same upload certificate as 16. `android:check-bundle` passes at that commit. The Wear OS app was not part of this release.

```xml
<en-US>
MouthLife 1.2.1 looks better than ever!
• New sculpted teeth on Home, in the 2-minute brush and in every city.
• The plaque you clean now has real folds, and each city has a fuller skyline.
• The globe is the real world map, with every city in its true place.
• The grand ending shows all five cities in 3D.
• New icons and pictures, plus fixes throughout.
</en-US>
<es-419>
¡MouthLife 1.2.1 se ve mejor que nunca!
• Nuevos dientes esculpidos en Inicio, en el cepillado de 2 minutos y en cada ciudad.
• La placa que limpias ahora tiene pliegues reales, y cada ciudad tiene un horizonte más completo.
• El globo es el mapa real del mundo, con cada ciudad en su lugar real.
• El gran final muestra las cinco ciudades en 3D.
• Nuevos íconos e imágenes, además de correcciones en toda la app.
</es-419>
<es-ES>
¡MouthLife 1.2.1 luce mejor que nunca!
• Nuevos dientes esculpidos en Inicio, en el cepillado de 2 minutos y en cada ciudad.
• La placa que limpias ahora tiene pliegues reales, y cada ciudad tiene un horizonte más completo.
• El globo terráqueo es el mapa real del mundo, con cada ciudad en su sitio real.
• El gran final muestra las cinco ciudades en 3D.
• Nuevos iconos e imágenes, además de correcciones en toda la aplicación.
</es-ES>
<ja-JP>
MouthLife 1.2.1の見た目がこれまで以上にきれいになりました！
• ホーム、2分間の歯磨き、すべての街に、立体的な新しい歯が登場しました。
• 落とすプラークに本物のようなひだがつき、それぞれの街の街並みもより豊かになりました。
• 地球儀が実際の世界地図になり、すべての街が正しい位置に表示されます。
• 壮大なエンディングでは、5つの街すべてを3Dで見られます。
• 新しいアイコンや画像を追加し、全体にわたって不具合を修正しました。
</ja-JP>
<de-DE>
MouthLife 1.2.1 sieht besser aus als je zuvor!
• Neue geformte Zähne auf der Startseite, beim zweiminütigen Zähneputzen und in jeder Stadt.
• Der Zahnbelag, den du entfernst, hat jetzt echte Falten, und jede Stadt hat eine vollere Skyline.
• Der Globus zeigt die echte Weltkarte, und jede Stadt liegt an ihrem richtigen Platz.
• Das große Finale zeigt alle fünf Städte in 3D.
• Neue Symbole und Bilder sowie Fehlerbehebungen in der ganzen App.
</de-DE>
<fr-FR>
MouthLife 1.2.1 est plus beau que jamais !
• Nouvelles dents sculptées à l'accueil, dans le brossage de 2 minutes et dans chaque ville.
• La plaque que vous nettoyez a maintenant de vrais plis, et chaque ville a un horizon plus riche.
• Le globe affiche la vraie carte du monde, avec chaque ville à sa véritable place.
• Le grand final montre les cinq villes en 3D.
• Nouvelles icônes et images, plus des corrections dans toute l'application.
</fr-FR>
<pt-BR>
O MouthLife 1.2.1 está mais bonito do que nunca!
• Novos dentes esculpidos na tela inicial, na escovação de 2 minutos e em cada cidade.
• A placa que você limpa agora tem dobras reais, e cada cidade tem um horizonte mais completo.
• O globo é o mapa real do mundo, com cada cidade em seu verdadeiro lugar.
• O grande final mostra todas as cinco cidades em 3D.
• Novos ícones e imagens, além de correções por todo o app.
</pt-BR>
<ko-KR>
MouthLife 1.2.1이 그 어느 때보다 멋져졌어요!
• 홈 화면, 2분 양치, 모든 도시에 새로 조각한 치아가 적용되었어요.
• 닦아 내는 플라크에 진짜 같은 주름이 생겼고, 각 도시의 스카이라인도 더 풍성해졌어요.
• 지구본이 실제 세계 지도로 바뀌어, 모든 도시가 제자리에 놓여 있어요.
• 멋진 엔딩에서는 다섯 도시 모두를 3D로 볼 수 있어요.
• 새로운 아이콘과 이미지를 더하고, 앱 곳곳의 오류도 고쳤어요.
</ko-KR>
<zh-CN>
MouthLife 1.2.1 比以往更好看了！
• 主页、2分钟刷牙和每座城市都有了全新雕刻的牙齿。
• 你清洁的牙菌斑现在有了真实的褶皱，每座城市的天际线也更丰富了。
• 地球仪现在是真实的世界地图，每座城市都在它真正的位置上。
• 盛大结局会以3D呈现全部五座城市。
• 换上全新图标和图片，并修复了多处问题。
</zh-CN>
<zh-TW>
MouthLife 1.2.1 看起來比以往更棒了！
• 首頁、2分鐘刷牙和每座城市都有全新雕刻的牙齒。
• 你清潔的牙菌斑現在有真實的皺摺，每座城市的天際線也更豐富。
• 地球儀現在是真實的世界地圖，每座城市都在真正的位置上。
• 盛大結局會以3D呈現全部五座城市。
• 全新圖示和圖片，並修正了各處問題。
</zh-TW>
<zh-HK>
MouthLife 1.2.1 畫面比以往更出色！
• 主頁、2分鐘刷牙及每座城市都換上全新雕刻的牙齒。
• 你清潔的牙菌膜現已呈現真實皺摺，每座城市的天際線亦更豐富。
• 地球儀換上真實世界地圖，每座城市都位於真正的位置。
• 盛大結局以3D展現全部五座城市。
• 全新圖示及圖片，並修復多處問題。
</zh-HK>
```

## 5. Multi-Language "What's New in 1.2" Release Notes (One-Paste Play Console XML Block)

All 11 locale entries verified <= 500 characters, audience-neutral, and dash-free:

```xml
<en-US>
Welcome to MouthLife 1.2!
• A new 3D look: HYDRA-1, rolling germs, sugar crystals, street scenes and five detailed city skylines.
• Bigger endings that fill the screen. Each city has its own stage, fireworks and prize.
• A closer camera, with a 1x / 2x zoom button.
• Clean a whole district and it lights up in gold.
• Also here: foldable and two-screen layouts, Text Size, Reduced Motion and Wear OS watch sync.
</en-US>
<es-419>
¡Bienvenido a MouthLife 1.2!
• Nuevo estilo 3D: HYDRA-1, gérmenes que ruedan, cristales de azúcar, escenas de calle y 5 horizontes urbanos detallados.
• Finales más grandes a pantalla completa: cada ciudad tiene escenario, fuegos artificiales y premio.
• Cámara más cercana con botón de zoom 1x / 2x.
• Limpia un distrito entero y se ilumina en dorado.
• Además: diseño plegable y doble pantalla, Tamaño de texto, Movimiento reducido y sincronización con reloj Wear OS.
</es-419>
<es-ES>
¡Bienvenido a MouthLife 1.2!
• Nuevo aspecto 3D: HYDRA-1, gérmenes que ruedan, cristales de azúcar, escenas callejeras y 5 perfiles urbanos detallados.
• Finales más grandes a pantalla completa, con escenario, fuegos artificiales y premio en cada ciudad.
• Cámara más próxima con botón de zoom 1x / 2x.
• Limpia todo un distrito y se ilumina en dorado.
• Y más: diseño plegable y doble pantalla, Tamaño de texto, Movimiento reducido y sincronización con reloj Wear OS.
</es-ES>
<ja-JP>
MouthLife 1.2 へようこそ！
• 新しい3Dビジュアル：HYDRA-1、転がるバイキン、砂糖の結晶、街角の風景、細部まで描かれた5つの都市のスカイラインが登場。
• 画面いっぱいに広がる、さらに大きなエンディング。都市ごとに専用のステージ、花火、ご褒美を用意しました。
• より近いカメラ視点になり、1x / 2x ズームボタンも追加。
• 地区をすべてきれいにすると、金色にライトアップされます。
• 折りたたみ端末・2画面レイアウト、文字サイズ、動きの軽減、Wear OS ウォッチとの同期にも対応しました。
</ja-JP>
<de-DE>
Willkommen bei MouthLife 1.2!
• Neuer 3D-Look: HYDRA-1, rollende Keime, Zuckerkristalle, Straßenszenen und fünf detailreiche Skylines.
• Größere Abschlussszenen im Vollbild: Jede Stadt bietet eine eigene Bühne, Feuerwerk und einen Preis.
• Nähere Kamera mit Zoom-Taste (1x / 2x).
• Reinige einen ganzen Bezirk, und er leuchtet golden auf.
• Auch dabei: Layouts für Foldables und zwei Bildschirme, Textgröße, Reduziertes Bewegen und Sync für Uhren mit Wear OS.
</de-DE>
<fr-FR>
Bienvenue dans MouthLife 1.2 !
• Nouveau style 3D : HYDRA-1, microbes qui roulent, cristaux de sucre, scènes de rue et 5 horizons urbains détaillés.
• Scènes de fin plus grandes en plein écran : chaque ville a sa scène, son feu d'artifice et son prix.
• Caméra plus proche avec bouton de zoom 1x / 2x.
• Nettoyez tout un quartier et il s'illumine en or.
• Et aussi : affichage pliable et double écran, Taille du texte, Mouvement réduit et synchro montre Wear OS.
</fr-FR>
<pt-BR>
Boas-vindas ao MouthLife 1.2!
• Novo visual 3D: HYDRA-1, germes que rolam, cristais de açúcar, cenas de rua e 5 horizontes urbanos detalhados.
• Cenas finais maiores em tela cheia: cada cidade tem palco próprio, fogos de artifício e prêmio.
• Câmera mais próxima, com botão de zoom 1x / 2x.
• Limpe um distrito inteiro e ele se ilumina em dourado.
• E mais: layouts para dobráveis e duas telas, Tamanho do texto, Movimento reduzido e sincronização com relógio Wear OS.
</pt-BR>
<ko-KR>
MouthLife 1.2에 오신 것을 환영합니다!
• 새로운 3D 비주얼: HYDRA-1, 굴러가는 세균, 설탕 결정, 거리 풍경과 정교한 5개 도시 스카이라인을 선보입니다.
• 화면을 가득 채우는 더 커진 축하 엔딩. 도시마다 고유한 무대, 불꽃놀이, 보상이 준비되어 있습니다.
• 더 가까워진 카메라와 1x / 2x 줌 버튼을 추가했습니다.
• 한 구역을 모두 깨끗이 청소하면 황금빛으로 환하게 빛납니다.
• 폴더블 및 듀얼 스크린 레이아웃, 글자 크기, 모션 줄이기, Wear OS 워치 동기화도 함께 지원합니다.
</ko-KR>
<zh-CN>
欢迎来到 MouthLife 1.2！
• 全新 3D 视觉风格：HYDRA-1、滚动的细菌、糖结晶、街景以及五座细节丰富的城市天际线。
• 更大的全屏通关庆祝画面，每座城市都有专属舞台、烟花和奖品。
• 镜头更贴近画面，并新增 1x / 2x 缩放按钮。
• 清洁完整个街区，它就会亮起金色光芒。
• 同时支持：折叠屏与双屏布局、文字大小、减少动态效果，以及 Wear OS 手表同步。
</zh-CN>
<zh-TW>
歡迎來到 MouthLife 1.2！
• 全新 3D 視覺風格：HYDRA-1、滾動的細菌、糖結晶、街景，以及五座細節豐富的城市天際線。
• 更盛大的全螢幕過關慶祝畫面。每座城市都有專屬舞台、煙火和獎品。
• 鏡頭更貼近畫面，並新增 1x / 2x 縮放按鈕。
• 清潔完整個街區，它就會亮起金色光芒。
• 同時帶來：摺疊機與雙螢幕版面配置、文字大小、減少動態效果，以及 Wear OS 手錶同步。
</zh-TW>
<zh-HK>
歡迎來到 MouthLife 1.2！
• 全新 3D 視覺效果：HYDRA-1、滾動的細菌、糖結晶、街景及五座細節豐富的城市天際線。
• 更盛大的全屏幕過關慶祝畫面。每座城市均有專屬舞台、煙花及獎品。
• 鏡頭距離更近，並配備 1x / 2x 縮放按鈕。
• 清潔完一整個區域，它便會亮起金色光芒。
• 同時加入：摺疊及雙屏幕版面佈局、文字大小、減少動態效果，以及 Wear OS 手錶同步。
</zh-HK>
```

---

## 6. App Content Declarations Status (`Policy and programs -> App content`)

Verified live in Play Console: **all 10 required App Content declarations are already Completed ("You're all caught up")** - Data safety, Target audience and content, Content ratings, Advertising ID, Health apps, Financial features, Government apps, Sign in details, Ads, and Privacy policy (`https://jbrick2070.github.io/MouthLife/privacy.html`).

---

## 7. Google Play Production Access Questionnaire (`1.1.4` / `versionCode 12`)

### 1) How did you recruit users for your closed test?
> We recruited testers through a structured Android closed-testing community (Testers Community, completing a full 16-day multi-device test window from December 1 to December 17, 2026), alongside direct personal daily testing on physical Android hardware (Pixel 8a) to validate hands-free bathroom-counter brushing, offline audio streaming, accessibility settings, and 3D gameplay.

### 2) How easy was it to recruit testers for your app?
> Select: **Easy**

### 3) Describe the engagement you received from testers during your closed test.
> Over the 16-day closed test, testers installed and exercised multiple iterative releases across diverse Android devices and SDK levels, testing the hands-free 2-minute mirrored brushing timer, tap-to-start flossing and rinse stages, all five 3D cities, Sync Codes, Profile & Settings, offline music and spoken voice cues, and Android predictive back navigation. Zero crashes, ANRs, or broken core flows were reported.

### 4) Provide a summary of the feedback that you received from testers. Include how you collected the feedback.
> We collected feedback through Testers Community's structured testing and store-listing evaluation reports plus direct real-device testing logs. Testers confirmed smooth stability with zero crashes across tested devices and highlighted four actionable areas:
> 1. Removing closed-test diagnostic UI ("TEST BUILD" badge and "Share test diary" button) for the public production release.
> 2. Adding an in-app option in Settings to rate or share MouthLife on Google Play without adding tracking SDKs or network permissions.
> 3. Expanding the Google Play store listing with clearer structure, desktop/Chromebook and tablet screenshots, and complete localizations across all 10 supported in-app languages.
> 4. Enhancing accessibility, comfort, and post-stage progression so players can adjust text size and vibration independently and move smoothly from one completed city to the next.

### 5) Who is the intended audience for your app?
> Anyone building a calm, consistent daily 2-minute toothbrushing and flossing habit, as well as players who enjoy a relaxing, educational 3D oral-health game. MouthLife runs 100% offline with zero ads, zero tracking, zero accounts, zero internet permission, and a math gate before any external link or share intent.

### 6) Describe how your app provides value to the users.
> MouthLife turns daily brushing into a calm, hands-free routine grounded in real dental science. Users follow a mirrored 4-quadrant 2-minute brushing timer with chimes, brief spoken cues, gentle haptics, and optional flossing and fluoride rinse guides, then spend earned Fluoride Ions and Habit Stamps cleaning five 3D cities and exploring an interactive 32-tooth chart and Tooth History Book. Everything works completely offline and free, with built-in accessibility controls and zero streak-loss penalties.

### 7) How many installs do you expect your app to have in your first year?
> Select: **1,000 - 10,000**

### 8) What changes did you make to your app based on what you learned during your closed test?
> Across closed-test updates culminating in release 1.1.4 (versionCode 12), we shipped:
> 1. Strict automated production release guards (`web-assets-guard.gradle`, `android-sync.mjs`, `android-check-bundle.mjs`) that strip closed-test diary markers and verify byte-exact asset integrity against git commits.
> 2. Math-gated "Rate on Google Play" and "Share MouthLife" actions in Android Settings using zero network permissions and zero third-party SDKs, plus Android TextToSpeech initialization hardening, byte-range music asset stream fixes, and Wear OS companion sync (`WatchListenerService`).
> 3. Built-in accessibility and comfort controls (1.1.3): adjustable Text Size (Standard, Large, Larger), expanded Reduced Motion, an independent Vibration switch, brushing haptic pulses, 3:1+ UI contrast upgrades, and screen-reader labels.
> 4. Hardened interrupted-brush and save-integrity recovery (1.1.2) plus smoother post-win next-city and 2-Minute Brush progression and audio beat recovery (1.1.4), alongside complete 10-language Play Store listings and graphics across phone, 7-inch tablet, 10-inch tablet, desktop/Chromebook, and Wear OS.

### 9) How did you decide that your app is ready for production?
> The 16-day closed test completed (`16/16` days) with zero crashes or critical defects, all 182 automated test suites (~4,970 tests) and Android JUnit suites pass, all 10 language catalogs and spoken cues are verified, R8 release bundling (`:app:bundleRelease`, `targetSdk 36`, `minSdk 24`) passes `verifyReleaseWebAssets` and `android:check-bundle --min-version-code 11` with zero diagnostic markers and zero unwanted permissions, and physical Pixel 8a hardware verification passed.

### 10) What did you do differently this time?
> Having completed our structured 16-day multi-device closed test from start to finish, we paired external tester feedback with automated Gradle and AAB release-guard verification, an end-to-end accessibility audit, physical Pixel testing, and complete 10-language store metadata and form-factor coverage before applying for production.
