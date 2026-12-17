# MouthLife - Complete Google Play Store & Production Submission Pack (`1.1.4`, `versionCode 12`)

Prepared for the completed 16-day closed test (`16/16` days complete on 2026-12-17) and first Google Play Production submission of `org.mouthlife.plaque` (`versionName "1.1.4"`, `versionCode 12`, commit `449f622`; companion Wear OS release `versionCode 1000002`).

> Privacy rule (`AGENTS.md` & `docs/android-plan.md`): No personal developer contact email appears anywhere in this repository. Type your developer contact email directly into Google Play Console.

---

## 1. Store Settings & Categorization (`Grow users -> Store presence -> Store settings`)

Fill every field on the **Store settings** page so no store metadata card renders sparse:

| Google Play Console Field | Value to Enter / Select | Notes |
| :--- | :--- | :--- |
| **App or game** | `App` | Matches the active Play listing (`Health & Fitness`). |
| **Category** | `Health & Fitness` | Primary category for daily brushing habit timers and oral-care guides. |
| **Manage tags** (select up to 5) | `Health & Fitness`, `Personal care`, `Education`, `Parenting`, `Habit tracker` | Pick the 5 closest matches shown in Play Console's tag picker (if categorized under Game, pick `Educational`, `Casual`, `Simulation`, `Single player`, `Offline`). Filling all 5 tag slots powers Play Store filter chips and "Similar apps" discovery. |
| **Email address** *(required)* | *(Type your personal developer email directly in Play Console)* | Required by Google Play; never stored in git or app binaries. |
| **Website** | `https://jbrick2070.github.io/MouthLife/` | Adds the official **Website** link row under "App support" on the Play Store page. |
| **Phone number** *(optional)* | *(Leave blank)* | Keeps personal phone details private per `AGENTS.md` §2.4. |
| **External marketing** | **Checked** (`Advertise my app outside of Google Play`) | Standard Play visibility setting. |

---

## 2. Complete Graphic Assets Matrix (Every Device Form Factor Filled)

Uploading graphics for **every** device class (Phone, 7-inch Tablet / Foldable, 10-inch Tablet, Chromebook 16:9, and Wear OS) prevents Play Store fallback scaling and earns large-screen merchandising placement:

| Asset Slot in Play Console | Specs Verified | Exact Repo Files to Upload |
| :--- | :--- | :--- |
| **App icon** | `512 x 512`, 24-bit PNG, no alpha | `store/google-play/icon-512.png` |
| **Feature graphic** | `1024 x 500`, 24-bit PNG, no alpha | `store/google-play/feature-1024x500.png` *(alternates in `store/google-play/banner-options/`)* |
| **Phone screenshots** (4) | `1145 x 2290` (1:2), PNG | `store/google-play/phone/01-home.png` through `04-city.png` |
| **7-inch tablet / foldable screenshots** (4) | `1080 x 1920` (9:16), 24-bit PNG | `store/google-play/tablet-7in/01-home.png` through `04-ending.png` |
| **10-inch tablet screenshots** (4) | `1440 x 2560` (9:16), 24-bit PNG | `store/google-play/tablet-10in/01-home.png` through `04-ending.png` |
| **Chromebook screenshots** (8, localized in all 10 languages!) | `1920 x 1080` (16:9), 24-bit PNG | Default (`en-US`): `store/microsoft-store/screenshots/en-us/01-home.png` through `08-tooth-chart.png`.<br>Per-language translations (`es-es`, `ja-jp`, `de-de`, `fr-fr`, `pt-br`, `ko-kr`, `zh-hans-cn`, `zh-hant-tw`, `zh-hant-hk`): upload `01-home.png` through `08-tooth-chart.png` from each matching folder under `store/microsoft-store/screenshots/` *(skip `10-controls.png`, which displays Windows Xbox button labels)*. |
| **Wear OS screenshots** (6, when Wear OS form factor is enabled) | `454 x 454` (1:1, >= 384 px), 24-bit PNG, no alpha | `store/google-play/wear/1-ready.png` through `6-brush-tile.png` *(with Wear OS listing block and notes in `store/google-play/wear.md`)*. |

---

## 3. Main Store Listing - English (Default, `en-US`)

All Titles (<= 30 chars) and Short Descriptions (<= 80 chars) across all 10 languages exclude pricing or promotional claims ("free", "no ads", "#1") that Google Play's automated metadata policy scanner flags, and use clean dash-free punctuation.

### App Title (30 / 30 characters)
```text
MouthLife: Kids Brushing Timer
```

### Short Description (78 / 80 characters)
```text
Make daily brushing fun with a kids brushing timer and 3D tooth-cleaning game.
```

### Full Description (`en-US`)
```text
Make morning and bedtime brushing calmer, happier, and easier to stick with. MouthLife is a kids brushing timer and 3D toothbrushing game built to help children and families turn everyday oral care into a routine everyone looks forward to.

Instead of nagging or rushing through two minutes, set your phone on the bathroom counter and let MouthLife guide the whole ritual hands-free. Every real-life brushing session rewards your child with Fluoride Ions and Habit Stamps they can spend exploring five 3D cities built inside a smile.

CALMER ROUTINES WITH A HANDS-FREE 2-MINUTE BRUSHING TIMER
• Guided 2-minute brushing timer split into four gentle 30-second quadrants, mirrored just like looking in the bathroom mirror so kids immediately know which side to brush.
• Minimal, calm voice cues ("One", "Two", "Three", "Four", "Floss", "Rinse", "Done") paired with musical chimes and optional gentle vibration pulses so the timer works eyes-optional on the counter.
• Works with any toothbrush, manual or electric, and saves interrupted sessions automatically.
• Optional tap-to-start 45-second Y-bow flossing guide and 60-second fluoride rinse step (for ages 6 and up, following product labels), easy to toggle in Settings.
• Built-in gentle care tips and a 7-day brushing view so families can celebrate progress at a glance.

TURN REAL BRUSHING INTO A 3D TOOTHBRUSHING GAME
• Pilot HYDRA-1 across five handcrafted 3D cities inspired by Toronto, New Orleans, Tokyo, Accra, and orbital Station Aurora, plus timed Pulp Rescue missions.
• Sweep away plaque with the Sonic Bristle Brush, zip across tight gaps with Polymer Floss, wash districts with Fluoride Surge, and reveal hidden plaque with Disclose Scan.
• Restore helpful oral colonies, seal districts with fluoride, unlock Lab upgrades, and assemble all five cusps of the Starlight Sparkle prize.
• Original city music, celebratory 3D finales, and smooth next-city progression after every win.

REAL DENTAL SCIENCE MADE FRIENDLY
• Explore an interactive 32-tooth chart with Universal, FDI, and Palmer tooth numbering plus a zero-pressure spot-the-tooth practice quiz.
• Inspect the layers inside a tooth (enamel, dentin, pulp, and periodontal ligament) with clear, kid-friendly explanations.
• Unlock real oral-health field notes and history stories as you clear each city.

COMFORT, ACCESSIBILITY, AND 100% ON-DEVICE PRIVACY
• Works completely offline with no internet permission, no ads, no in-app purchases, no accounts, and no tracking.
• Zero streak-loss shaming: miss a day, a week, or a busy holiday and your smile stays gently protected for up to 90 days instead of punishing your child.
• Comfort options built in: adjustable Text Size (Standard, Large, Larger), Reduced Motion, an independent Vibration switch, high-contrast dark UI, controller and keyboard support, and native Android predictive back navigation.
• Move progress between devices anytime using portable ML2 Sync Codes stored only where you choose.
• Full interface and spoken voice cues in 10 languages and regional variants: English, Spanish, French, German, Japanese, Korean, Portuguese, Simplified Chinese, Traditional Chinese (Taiwan), and Traditional Chinese (Hong Kong, with Cantonese voice cues).

HELPING REAL SMILES
Grown-ups can also learn about SmileOnU, Remote Area Medical, and America's Dentists Care Foundation, safely placed behind a grown-up math question.

Note: MouthLife is an educational kids brushing timer and game. It is not a substitute for advice, diagnosis, or treatment from a dentist or dental hygienist.
```

---

## 4. Localized Play Store Listings (All 9 Additional Supported Markets)

Paste each block under **Grow users -> Store presence -> Main store listing -> Manage translations -> Add translations**.
*(Tip: For Spanish, add both `es-419` Latin America and `es-ES` Spain using the neutral Spanish block below so every Spanish-speaking Play market sees localized metadata.)*

### Spanish (`es-419` and `es-ES`)
- **Title (29 / 30):** `MouthLife: Reloj de Cepillado`
- **Short Description (78 / 80):** `Haz divertido el cepillado diario con un temporizador de 2 minutos y juego 3D.`
- **Full Description:**
```text
Haz que las rutinas de cepillado de la mañana y la noche sean más tranquilas y divertidas. MouthLife es un temporizador de cepillado para niños y un juego 3D diseñado para ayudar a las familias a construir hábitos saludables de higiene dental de 2 minutos sin estrés.

TEMPORIZADOR DE CEPILLADO DE 2 MINUTOS MANOS LIBRES
• Guía de 2 minutos dividida en cuatro cuadrantes de 30 segundos, alineada como un espejo de baño para que los niños sepan al instante qué lado cepillar.
• Avisos de voz breves y claros ("Uno", "Dos", "Tres", "Cuatro", "Hilo", "Enjuague", "Listo") con campanillas suaves y vibración opcional que funcionan sin tocar el teléfono.
• Funciona con cualquier cepillo dental, manual o eléctrico, y conserva el avance si se interrumpe la sesión.
• Pasos opcionales de hilo dental (45 segundos) y enjuague con flúor (60 segundos, para mayores de 6 años siguiendo la etiqueta), fáciles de activar o desactivar en Ajustes.

CONVIERTE CADA CEPILLADO EN UN JUEGO 3D
• Pilota HYDRA-1 por cinco ciudades dentales en 3D inspiradas en Toronto, Nueva Orleans, Tokio, Acra y la Estación Aurora, además de misiones de Rescate de pulpa.
• Limpia la placa, usa el hilo dental para cruzar espacios estrechos, activa el Impulso de flúor y reúne las cinco piezas del premio Brillo de Estrellas.
• Explora un mapa interactivo de los 32 dientes y aprende ciencia dental real con explicaciones claras.

COMODIDAD, ACCESIBILIDAD Y PRIVACIDAD 100% EN TU DISPOSITIVO
• Funciona completamente sin conexión: sin permiso de internet, sin anuncios, sin cuentas, sin compras integradas y sin rastreo.
• Sin castigos por perder rachas: si falta un día o unas vacaciones, la sonrisa queda protegida con suavidad hasta por 90 días.
• Opciones de comodidad: Tamaño de texto (Estándar, Grande, Más grande), Movimiento reducido, interruptor independiente de Vibración y compatibilidad con teclado y mando.
• Códigos de sincronización ML2 para llevar tu progreso a otros dispositivos sin crear cuenta.
• Disponible en 10 idiomas y variantes regionales con texto y voz guía.

Nota: MouthLife es un temporizador y juego educativo. No sustituye el consejo ni la atención de un dentista.
```

### Japanese (`ja-JP`)
- **Title (24 / 30):** `MouthLife：こども歯みがきタイマー＆3D`
- **Short Description (39 / 80):** `毎日の歯みがきを楽しく習慣に。2分間ガイドタイマーと5つの3D歯の街ゲーム。`
- **Full Description:**
```text
朝と夜の歯みがきタイムをもっと穏やかで楽しい習慣に。MouthLife（マウスライフ）は、子どもと家族のための2分間歯みがきタイマー＆3D歯みがきゲームです。

洗面台に置くだけで使える2分間タイマー
• 30秒ずつ4つのエリアに分かれた2分間ガイド。鏡と同じ左右表示なので、どこをみがくか一目でわかります。
• 「いち・に・さん・よん・フロス・うがい・完了」の短い音声ガイドとやさしい効果音、心地よい振動で画面を見続けずに使えます。
• 手みがき歯ブラシでも電動歯ブラシでもそのまま使え、途中で中断しても記録を保護します。
• 45秒のY字フロスと60秒のフッ素うがいステップ（6歳以上向け・製品の表示に従ってください）は設定でいつでもオン・オフできます。

毎日の歯みがきが3Dゲームのごほうびに
• トロント、ニューオーリンズ、東京、アクラ、オーロラ宇宙ステーションをモチーフにした5つの3D歯の街と、歯の神経レスキューを探検。
• HYDRA-1で歯垢をみがき、フロスで歯のすき間を移動し、フッ素サージで街をピカピカにして「星のきらめき」の5つのパーツを集めましょう。
• 32本の歯の図鑑や、歯の構造（エナメル質・象牙質・歯髄）も楽しく学べます。

使いやすさと安心の完全オフライン設計
• インターネット権限なし、広告なし、課金なし、アカウント登録なし、データ収集・追跡なしの完全オフラインアプリ。
• 連続記録が途切れてもペナルティなし。忙しい日があっても最大90日間やさしく保護されます。
• 文字サイズ調整（標準・大・特大）、視差効果とカメラの動きの軽減、振動の個別オン・オフ、コントローラー操作に対応。
• ML2同期コードで、アカウント不要のまま他の端末へセーブデータを引き継げます。
• 10言語・地域バリエーションに対応（画面表示と音声ガイド）。

※ MouthLifeは教育用の歯みがきタイマー＆ゲームであり、歯科医師の診断・治療に代わるものではありません。
```

### German (`de-DE`)
- **Title (28 / 30):** `MouthLife: Kinder Putz-Timer`
- **Short Description (77 / 80):** `Mach Zähneputzen zum Spiel: 2-Minuten-Putz-Timer für Kinder und 3D-Zahnspiel.`
- **Full Description:**
```text
Mach das Zähneputzen morgens und abends entspannter und spielerischer. MouthLife ist ein 2-Minuten-Putz-Timer für Kinder und ein 3D-Zahnputzspiel für die ganze Familie.

FREIHÄNDIGER 2-MINUTEN-PUTZ-TIMER AM WASCHBECKEN
• Geführter 2-Minuten-Timer in vier 30-Sekunden-Quadranten, gespiegelt wie im Badezimmerspiegel, damit Kinder sofort sehen, wo sie putzen.
• Kurze, ruhige Sprachhinweise („Eins“, „Zwei“, „Drei“, „Vier“, „Zahnseide“, „Spülen“, „Fertig“) mit sanften Klängen und optionaler Vibration, passend für Hand- und Elektrozahnbürsten.
• Optionale 45-Sekunden-Zahnseidenhilfe und 60-Sekunden-Fluoridspülung (ab 6 Jahren, Packungshinweise beachten), jederzeit in den Einstellungen umschaltbar.

JEDES PUTZEN SCHALTET 3D-ZAHNSTÄDTE FREI
• Steuere HYDRA-1 durch fünf 3D-Städte (Toronto, New Orleans, Tokio, Accra und Raumstation Aurora) sowie die Zahnmark-Rettung.
• Entferne Zahnbelag, gleite mit Zahnseide durch schmale Lücken, versiegle Bezirke mit Fluorid-Schub und sammle alle fünf Teile des Sternenglanzes.
• Entdecke echte Zahngesundheit mit der interaktiven 32-Zähne-Karte, Zahnaufbau-Ansicht und einem entspannten Quiz.

BARRIEREFREIHEIT, KOMFORT UND 100 % OFFLINE-DATENSCHUTZ
• Keine Werbung, keine In-App-Käufe, kein Konto, keine Internetberechtigung und kein Tracking.
• Kein Verlust-Druck bei verpassten Tagen: Der Schutz bleibt bis zu 90 Tage sanft erhalten.
• Einstellbare Textgröße (Standard, Groß, Größer), Reduzierte Bewegung, eigener Vibrationsschalter sowie Tastatur- und Controller-Unterstützung.
• Mit portablen ML2-Sync-Codes überträgst du deinen Spielstand jederzeit ohne Anmeldung auf andere Geräte.
• In 10 Sprachen und regionalen Varianten verfügbar (Bildschirmtexte und Sprachhinweise).

Hinweis: MouthLife ist ein Lernspiel und Putz-Timer und ersetzt keine zahnärztliche Beratung oder Behandlung.
```

### French (`fr-FR`)
- **Title (29 / 30):** `MouthLife : Minuteur Brossage`
- **Short Description (74 / 80):** `Rendez le brossage amusant : minuteur de 2 minutes pour enfants et jeu 3D.`
- **Full Description:**
```text
Rendez le brossage du matin et du soir plus calme et plus joyeux. MouthLife est un minuteur de brossage pour enfants et un jeu 3D conçu pour aider toute la famille à prendre de bonnes habitudes d'hygiène bucco-dentaire en 2 minutes.

MINUTEUR DE BROSSAGE 2 MINUTES MAINS LIBRES
• Minuteur guidé de 2 minutes divisé en quatre quadrants de 30 secondes, orienté en miroir comme devant le lavabo.
• Repères vocaux courts et calmes (« Un », « Deux », « Trois », « Quatre », « Fil », « Rinçage », « Terminé ») avec carillons doux et vibrations optionnelles, compatible avec toute brosse à dents manuelle ou électrique.
• Étapes optionnelles de fil dentaire (45 s) et de bain de bouche fluoré (60 s, dès 6 ans selon l'étiquette du produit), réglables dans les paramètres.

EXPLOREZ 5 VILLES DENTAIRES EN 3D
• Pilotez HYDRA-1 à travers Toronto, La Nouvelle-Orléans, Tokyo, Accra et Station Aurora, ainsi que les missions Secours pulpe.
• Nettoyez la plaque, traversez les espaces étroits au fil dentaire, protégez les quartiers avec la Vague de fluor et assemblez l'Éclat d'étoiles.
• Découvrez la science dentaire grâce à la carte interactive des 32 dents et à la coupe anatomique de la dent.

CONFORT, ACCESSIBILITÉ ET CONFIDENTIALITÉ 100 % HORS LIGNE
• Aucune publicité, aucun achat intégré, aucun compte, aucune permission Internet et aucun suivi.
• Aucune punition si une journée est manquée : la progression reste préservée en douceur jusqu'à 90 jours.
• Taille du texte réglable (Standard, Grand, Très grand), Mouvement réduit, réglage indépendant des vibrations et prise en charge clavier et manette.
• Codes de synchronisation ML2 portables pour transférer votre sauvegarde entre appareils sans inscription.
• Disponible en 10 langues et variantes régionales (interface et repères vocaux).

Remarque : MouthLife est un jeu éducatif et un minuteur de brossage ; il ne remplace pas l'avis ni les soins d'un dentiste.
```

### Portuguese (`pt-BR`)
- **Title (29 / 30):** `MouthLife: Timer de Escovação`
- **Short Description (75 / 80):** `Torne a escovação diária divertida com timer infantil de 2 min e jogo 3D.`
- **Full Description:**
```text
Torne a hora de escovar os dentes mais tranquila e divertida de manhã e antes de dormir. O MouthLife é um cronômetro de escovação infantil de 2 minutos e um jogo 3D feito para ajudar crianças e famílias a criar hábitos saudáveis sem estresse.

CRONÔMETRO DE ESCOVAÇÃO DE 2 MINUTOS SEM USAR AS MÃOS
• Guia de 2 minutos dividido em quatro quadrantes de 30 segundos, espelhado como no espelho do banheiro para a criança saber exatamente qual lado escovar.
• Avisos de voz curtos e suaves ("Um", "Dois", "Três", "Quatro", "Fio", "Enxágue", "Pronto") com sinos musicais e vibração opcional que funcionam com escova manual ou elétrica.
• Etapas opcionais de fio dental (45 s) e enxaguante com flúor (60 s, para maiores de 6 anos seguindo o rótulo), fáceis de ativar ou desativar nas Configurações.

TRANSFORME CADA ESCOVAÇÃO EM UM JOGO 3D
• Pilote o HYDRA-1 por cinco cidades dentais em 3D inspiradas em Toronto, Nova Orleans, Tóquio, Acra e Estação Aurora, além das missões de Resgate da Polpa.
• Limpe a placa, atravesse espaços estreitos com fio dental, sele distritos com Pulso de Flúor e monte todas as cinco peças do Brilho das Estrelas.
• Explore o mapa interativo dos 32 dentes e aprenda ciência bucal real com explicações simples.

CONFORTO, ACESSIBILIDADE E PRIVACIDADE 100% OFFLINE
• Sem anúncios, sem compras no app, sem cadastro, sem permissão de internet e sem rastreamento.
• Sem punição por perder sequências: se faltar um dia, o progresso continua protegido com carinho por até 90 dias.
• Tamanho de texto ajustável (Padrão, Grande, Maior), Movimento reduzido, controle independente de Vibração e suporte a teclado e controle.
• Códigos de sincronização ML2 portáteis para levar seu progresso para outros aparelhos sem precisar criar conta.
• Disponível em 10 idiomas e variantes regionais (telas e avisos de voz).

Aviso: MouthLife é um jogo educativo e cronômetro de escovação e não substitui orientação ou tratamento odontológico.
```

### Korean (`ko-KR`)
- **Title (24 / 30):** `MouthLife: 어린이 양치 타이머 3D`
- **Short Description (42 / 80):** `매일 양치를 즐거운 습관으로 만드는 2분 가이드 타이머와 3D 치아 도시 게임`
- **Full Description:**
```text
아침과 저녁 양치 시간을 더 차분하고 즐거운 습관으로 만들어 보세요. MouthLife는 어린이와 가족을 위한 2분 양치 타이머이자 3D 양치 게임입니다.

세면대에 올려두고 쓰는 핸즈프리 2분 양치 타이머
• 30초씩 4개 구역으로 나뉜 2분 가이드가 거울과 같은 좌우 방향으로 표시되어, 어느 쪽을 닦아야 할지 한눈에 알 수 있어요.
• "하나", "둘", "셋", "넷", "치실", "가글", "완료" 같은 짧은 음성 안내와 부드러운 효과음, 선택 가능한 진동 알림으로 화면을 계속 보지 않고도 양치할 수 있어요.
• 일반 칫솔과 전동 칫솔 모두 그대로 사용할 수 있으며, 도중에 멈춰도 진행 기록을 안전하게 보호해요.
• 45초 치실 가이드와 60초 불소 가글 단계(만 6세 이상, 제품 라벨 기준)는 설정에서 언제든 켜고 끌 수 있어요.

매일의 양치가 3D 치아 도시 모험으로
• 토론토, 뉴올리언스, 도쿄, 아크라, 오로라 우주 정거장에서 영감을 받은 5개의 3D 치아 도시와 치수 구출 미션을 탐험하세요.
• HYDRA-1을 조종해 플라크를 닦아내고, 치실로 좁은 틈을 건너고, 불소 파동으로 구역을 보호하며 별빛 반짝이 5조각을 완성하세요.
• 32개 치아 도감과 치아 단면 구조(법랑질·상아질·치수)를 쉽고 재미있게 배울 수 있어요.

편안한 접근성과 가족을 위한 100% 오프라인 안심 설계
• 인터넷 권한 없음, 광고 없음, 인앱 결제 없음, 계정 가입 없음, 데이터 추적 없음.
• 하루를 놓쳐도 연속 기록을 빼앗거나 벌하지 않고 최대 90일 동안 부드럽게 보호해요.
• 글자 크기 조절(표준·크게·더 크게), 모션 줄이기, 개별 진동 스위치, 키보드 및 컨트롤러 조작을 지원해요.
• 휴대용 ML2 연동 코드로 계정 없이 다른 기기로 진행 상황을 옮길 수 있어요.
• 10개 언어 및 지역 버전 지원(화면 텍스트와 음성 안내).

안내: MouthLife는 교육용 양치 타이머 및 게임이며 치과 의사의 진단이나 치료를 대신하지 않습니다.
```

### Simplified Chinese (`zh-CN`)
- **Title (22 / 30):** `MouthLife：儿童刷牙计时器与3D游戏`
- **Short Description (34 / 80):** `让每天刷牙更轻松有趣：2分钟儿童刷牙引导计时器与3D口腔城市护牙游戏`
- **Full Description:**
```text
让早晚刷牙变成孩子期待的轻松好习惯。MouthLife 是一款面向儿童与家庭的 2 分钟刷牙计时器和 3D 护牙游戏，完全离线运行。

放在洗手台即可使用的 2 分钟刷牙计时器
• 2 分钟刷牙引导分为 4 个 30 秒象限，镜像对齐洗手台镜子视角，孩子一眼就知道该刷哪一侧。
• 简洁温和的语音提示（“一”、“二”、“三”、“四”、“牙线”、“漱口”、“完成”）搭配柔和提示音与可选振动反馈，无需一直盯着屏幕也能完成刷牙。
• 手动牙刷与电动牙刷均适用，中途暂停或中断也会稳妥保存进度。
• 可选 45 秒牙线引导和 60 秒含氟漱口步骤（6 岁及以上适用，请按产品说明使用），可在设置中随时开关。

把每天刷牙变成 3D 口腔城市冒险
• 驾驶 HYDRA-1 探索灵感源自多伦多、新奥尔良、东京、阿克拉和极光空间站的 5 座 3D 牙齿城市，以及牙髓救援关卡。
• 清扫牙菌斑、用牙线穿越牙缝、释放氟力爆发守护街区，集齐星光闪闪的 5 块组件。
• 通过互动 32 颗牙齿图谱与牙齿剖面结构（牙釉质、牙本质、牙髓），轻松了解真实护牙科学。

舒适无障碍与完全离线隐私保护
• 100% 离线运行：无联网权限、无广告、无内购、无账号注册、无数据追踪。
• 不惩罚断签：漏刷一天或外出旅行时，牙齿状态可在 90 天内温和维持保护，不制造焦虑。
• 内置文字大小调节（标准、大、更大）、减少动态效果、独立振动开关以及键盘与手柄支持。
• 支持便携 ML2 同步码，无需登录即可在多台设备间转移进度。
• 支持 10 种语言与地区版本（含界面文字与离线语音提示）。

提示：MouthLife 是一款教育类刷牙计时器与游戏，不能替代牙医的专业建议、诊断或治疗。
```

### Traditional Chinese - Taiwan (`zh-TW`)
- **Title (22 / 30):** `MouthLife：兒童刷牙計時器與3D遊戲`
- **Short Description (34 / 80):** `讓每天刷牙更輕鬆有趣：2分鐘兒童刷牙引導計時器與3D牙齒城市護牙遊戲`
- **Full Description:**
```text
讓早晚刷牙成為孩子期待的輕鬆習慣。MouthLife 是一款為兒童與家庭打造的 2 分鐘刷牙計時器與 3D 護牙遊戲，完全離線運作。

放在洗手台就能使用的 2 分鐘刷牙計時器
• 2 分鐘刷牙引導分為 4 個 30 秒象限，採鏡像對齊洗手台鏡子視角，孩子一眼就知道該刷哪一側。
• 簡潔溫和的語音提示（「一」、「二」、「三」、「四」、「牙線」、「漱口」、「完成」）搭配柔和音效與可選震動提示，免持即可輕鬆完成。
• 手動牙刷與電動牙刷皆適用，即使中途暫停也能穩妥保留刷牙進度。
• 選用 45 秒牙線引導與 60 秒含氟漱口步驟（6 歲以上適用，請依產品標示使用），可在設定中隨時切換。

把每天刷牙變成 3D 牙齒城市冒險
• 駕駛 HYDRA-1 探索靈感來自多倫多、紐奧良、東京、阿克拉與極光太空站的 5 座 3D 牙齒城市，以及牙髓救援任務。
• 清除牙菌斑、使用牙線穿梭牙縫、啟動氟力爆發守護街區，並蒐集星光閃閃的 5 個部位。
• 透過互動式 32 顆牙齒圖表與牙齒剖面介紹（琺瑯質、象牙質、牙髓），輕鬆認識口腔科學。

舒適無障礙與完全離線隱私保護
• 100% 離線運作：無網路權限、無廣告、無內購、無需帳號，也不蒐集或追蹤任何資料。
• 不懲罰中斷紀錄：漏刷一天或旅行忙碌時，進度可在 90 天內溫和維持保護，不讓孩子感到挫折。
• 內建文字大小調整（標準、大、更大）、減少動態效果、獨立震動開關，並支援鍵盤與控制器操作。
• 透過可攜式 ML2 同步碼，不需帳號即可在不同裝置間轉移進度。
• 支援 10 種語言與地區版本（含介面文字與本機語音提示）。

提醒：MouthLife 是一款教育用刷牙計時器與遊戲，無法取代牙醫師的建議、診斷或治療。
```

### Traditional Chinese - Hong Kong (`zh-HK`)
- **Title (22 / 30):** `MouthLife：兒童刷牙計時器及3D遊戲`
- **Short Description (34 / 80):** `令每日刷牙更輕鬆好玩：2分鐘兒童刷牙引導計時器及3D牙齒城市護牙遊戲`
- **Full Description:**
```text
令早晚刷牙變成小朋友期待的輕鬆日常習慣。MouthLife 是一款專為兒童與家庭設計的 2 分鐘刷牙計時器及 3D 護牙遊戲，完全離線運作。

放喺洗手盆旁即用的 2 分鐘刷牙計時器
• 2 分鐘刷牙引導分為 4 個 30 秒區域，採用鏡像排列對齊鏡子視角，小朋友一眼就知道要刷邊一邊。
• 簡短清晰的廣東話語音提示（「一」、「二」、「三」、「四」、「用牙線」、「用漱口水」、「搞掂」）配合柔和提示音同自選震動提示，免提亦能安心跟住刷。
• 手動牙刷同電動牙刷同樣適用，中途暫停亦會穩妥保存進度。
• 可選 45 秒牙線引導及 60 秒含氟漱口水步驟（適合 6 歲或以上，請依產品說明使用），隨時可在設定內開關。

將每日刷牙化作 3D 牙齒城市大冒險
• 駕駛 HYDRA-1 探索靈感源自多倫多、新奧爾良、東京、阿克拉及極光太空站的 5 個 3D 牙齒城市，加上牙髓救援關卡。
• 清潔牙菌膜、以牙線穿梭牙縫、發動氟力爆發守護社區，集齊星光閃閃的 5 個部分。
• 瀏覽互動 32 隻牙齒圖鑑與牙齒結構剖面（琺瑯質、象牙質、牙髓），輕鬆認識口腔健康知識。

舒適易用與百分百離線私隱保障
• 100% 離線運作：無需網絡權限、無廣告、無內購、免註冊帳號，亦不追蹤任何個人資料。
• 絕無斷簽懲罰：就算漏刷一日或外遊忙碌，進度都會在 90 日內溫和保留，不給孩子壓力。
• 內置文字大小設定（標準、大、更大）、減少動態效果、獨立震動開關，並支援鍵盤與手掣操作。
• 可透過便攜 ML2 同步碼於不同裝置轉移進度，全程無須登入。
• 支援 10 種語言及地區版本（包括介面文字與本機廣東話語音提示）。

提示：MouthLife 是教育用途的刷牙計時器及遊戲，不能代替牙醫的專業意見、診斷或治療。
```

> **When promoting Wear OS to public production later (`docs/android-plan.md` §3.8):** Once this phone build (`versionCode 12`, which includes `WatchListenerService`) is live on the phone Production track and Wear OS is promoted to public, append each language's localized **WEAR OS WATCH** paragraph from [`store/google-play/wear.md`](../store/google-play/wear.md) right above the disclaimer.

---

## 5. Multi-Language "What's New in 1.1.4" Release Notes (One-Paste Play Console XML Block)

Google Play Console lets you paste **all 11 locale tags at once** directly into the Production Release Notes field (every entry below is verified well under Play's 500-character limit):

```xml
<en-US>
Welcome to MouthLife 1.1.4!
• Smoother city progression: winning a city now offers the next unsealed city right away, or a 2-Minute Brush once all five cities shine.
• Comfort and accessibility: adjustable Text Size (Standard, Large, Larger), enhanced Reduced Motion, an independent Vibration switch, and gentle brushing haptics.
• Stronger interrupted-brush and save recovery, steady musical beat recovery, and Wear OS companion sync support.
</en-US>
<es-419>
¡Bienvenido a MouthLife 1.1.4!
• Avance fluido entre ciudades: al completar una ciudad puedes ir directo a la siguiente o iniciar el cepillado de 2 minutos.
• Comodidad y accesibilidad: Tamaño de texto ajustable (Estándar, Grande, Más grande), Movimiento reducido mejorado, interruptor independiente de Vibración y pulsos suaves al cepillar.
• Recuperación reforzada de sesiones y guardados, audio más estable y soporte para relojes Wear OS.
</es-419>
<es-ES>
¡Bienvenido a MouthLife 1.1.4!
• Avance fluido entre ciudades: al completar una ciudad puedes ir directo a la siguiente o iniciar el cepillado de 2 minutos.
• Comodidad y accesibilidad: Tamaño de texto ajustable (Estándar, Grande, Más grande), Movimiento reducido mejorado, interruptor independiente de Vibración y pulsos suaves al cepillar.
• Recuperación reforzada de sesiones y guardados, audio más estable y soporte para relojes Wear OS.
</es-ES>
<ja-JP>
MouthLife 1.1.4 の新機能
• 街クリア後の進行がよりスムーズに。次の未クリアの街へすぐ進めるほか、5つの街すべてをクリアした後は2分間歯みがきを提案します。
• 快適さとアクセシビリティ：文字サイズ調整（標準・大・特大）、動きの軽減の強化、振動の個別スイッチ、歯みがき中のやさしい振動に対応。
• 中断時の記録保護とセーブ復元、音楽のテンポ安定性、Wear OS ウォッチ連携を強化しました。
</ja-JP>
<de-DE>
Willkommen bei MouthLife 1.1.4!
• Flüssigerer Fortschritt: Nach einem Stadtsieg geht es direkt zur nächsten offenen Stadt oder zum 2-Minuten-Putzen.
• Komfort und Barrierefreiheit: Einstellbare Textgröße (Standard, Groß, Größer), verbessertes Reduziertes Bewegen, eigener Vibrationsschalter und sanftes Putz-Feedback.
• Noch zuverlässigere Speicherung bei Unterbrechungen, stabilerer Musikrhythmus und Wear OS-Unterstützung.
</de-DE>
<fr-FR>
Bienvenue dans MouthLife 1.1.4 !
• Progression plus fluide : après une victoire, passez directement à la ville suivante ou lancez un brossage de 2 minutes.
• Confort et accessibilité : Taille du texte réglable (Standard, Grand, Très grand), Mouvement réduit enrichi, réglage indépendant des vibrations et retours haptiques doux.
• Sauvegarde renforcée en cas d'interruption, rythme musical stabilisé et compatibilité montre Wear OS.
</fr-FR>
<pt-BR>
Bem-vindo ao MouthLife 1.1.4!
• Progressão mais fluida: ao vencer uma cidade, avance direto para a próxima cidade ou inicie a Escovação de 2 Minutos.
• Conforto e acessibilidade: Tamanho de texto ajustável (Padrão, Grande, Maior), Movimento reduzido aprimorado, controle independente de Vibração e pulsos suaves na escovação.
• Recuperação reforçada de sessões e salvamentos, ritmo musical mais estável e suporte ao Wear OS.
</pt-BR>
<ko-KR>
MouthLife 1.1.4 업데이트 안내
• 더욱 매끄러운 도시 진행: 도시를 클리어하면 다음 도시로 바로 이동하거나, 모든 도시 완료 시 2분 양치를 바로 시작할 수 있어요.
• 편안함 및 접근성: 글자 크기 조절(표준·크게·더 크게), 모션 줄이기 강화, 개별 진동 스위치 및 부드러운 양치 진동 알림 추가.
• 중단된 양치 및 저장 데이터 보호 강화, 안정적인 음악 박자 유지, Wear OS 워치 연동 지원.
</ko-KR>
<zh-CN>
欢迎体验 MouthLife 1.1.4！
• 更顺畅的城市推进：通关一座城市后可直接前往下一座未通关城市，全部通关后可快速开启 2 分钟刷牙。
• 舒适与无障碍：新增文字大小调节（标准、大、更大）、更完善的减少动态效果、独立振动开关与柔和刷牙振动反馈。
• 强化中断刷牙与存档恢复、优化音乐节拍稳定性，并支持配对 Wear OS 手表同步。
</zh-CN>
<zh-TW>
歡迎體驗 MouthLife 1.1.4！
• 更順暢的城市推進：過關一座城市後可直接前往下一座城市，五座城市全數完成後可快速開啟 2 分鐘刷牙。
• 舒適與無障礙：新增文字大小調整（標準、大、更大）、更完善的減少動態效果、獨立震動開關與柔和刷牙震動提示。
• 強化中斷刷牙與存檔保護、提升音樂節拍穩定度，並支援配對 Wear OS 手錶同步。
</zh-TW>
<zh-HK>
歡迎體驗 MouthLife 1.1.4！
• 更順暢的城市進度：完成一個城市後可即時前往下一個城市，五個城市全部完成後可快速開始 2 分鐘刷牙。
• 舒適與易用性：新增文字大小設定（標準、大、更大）、更完善的減少動態效果、獨立震動開關同柔和刷牙震動提示。
• 強化中途暫停同存檔保護、提升音樂節拍穩定度，並支援配對 Wear OS 手錶同步。
</zh-HK>
```

---

## 6. Every "App Content" Privacy, Safety, Health & Policy Declaration (`Policy and programs -> App content`)

Verify that every card under **App content** in Play Console is completed with these exact facts (checked against `aapt2 dump badging` on `mouthlife-1.1.4-v12-449f622-unsigned.aab`, which declares **only** `android.permission.VIBRATE` and `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` - zero `INTERNET` and zero `AD_ID`):

| Play Console App Content Card | Exact Selection / Entry | Technical Basis in Repo |
| :--- | :--- | :--- |
| **1. Privacy policy** | `https://jbrick2070.github.io/MouthLife/privacy.html` | Hosted over HTTPS from `public/privacy.html`; covers Android, Wear OS, Windows, Apple, and Web; contains zero un-gated outbound links (Families policy safe). |
| **2. Ads** | **No, my app does not contain ads** | Zero ad networks, zero promo banners, zero cross-promotions. |
| **3. App access** | **All functionality in my app is available without any access restrictions** | Zero accounts, zero sign-in, zero paywalls, zero region locks. |
| **4. Content ratings (IARC)** | Complete questionnaire with **No** to all violence, fear, sexuality, profanity, controlled substances, gambling, user-to-user interaction/chat, location sharing, and digital purchases | Yields **ESRB Everyone / PEGI 3 / USK 0 / GRAC All / ClassInd Livre**. |
| **5. Target audience and content** (Families Policy) | Select target age groups (including children/family brackets as already configured; **Appeal to children: Yes**). Certify compliance with Families & Designed for Families policies | Zero `INTERNET` permission, zero third-party analytics/ads SDKs, zero PII collection, multiplication grown-up gate (`src/ui/parentGate.ts`) guarding every external `ACTION_VIEW` charity link, Play Store rating link, and system share sheet. |
| **6. Data safety** | **Does your app collect or share any of the required user data types?** -> **No** | Phone app has no `INTERNET` permission and `android:allowBackup="false"` with full cloud/device-transfer exclusion rules. Wear OS companion transfers completed brush records solely to the user's own paired phone via Google Play services' end-to-end encrypted Wearable Data Layer (unreadable by the developer; exempt under Play's on-device/E2EE Data Safety definitions and disclosed in plain language in `public/privacy.html` §2; see `docs/wearos-plan.md` §21 Q5 if Option 2 over-declaration is ever preferred). |
| **7. Advertising ID** | **No** | Manifest contains zero `com.google.android.gms.permission.AD_ID` permission and zero advertising/attribution libraries. |
| **8. Health apps** | Check **Fitness and wellness** and **Medical reference and education** *(select whichever of these two categories Play Console presents; check **None** for medical device, clinical decision support, disease diagnosis/treatment, human subject research, and Health Connect)* | MouthLife is a daily toothbrushing timer and oral-biology educational game with a prominent non-medical-advice disclaimer on both the store listing and `privacy.html`. |
| **9. Financial features** | **My app doesn't provide any financial features** | Free app with zero payments, subscriptions, or donation processing. |
| **10. Government apps** | **No** | Independent educational app. |
| **11. News apps** | **No, my app is not a news app** | Not a news publisher. |
| **12. COVID-19 contact tracing & status** | **My app is not a publicly available COVID-19 contact tracing or status app** | Standard declaration. |
| **13. Data deletion** | *Not required* (no accounts and `Data safety = No data collected`) | In-app **Profile & Settings -> Erase Save** deletes local progress on-device at any time. |

---

## 7. Google Play Production Access Questionnaire (Completed 16-Day Closed Test, `1.1.4` / `versionCode 12`)

Use these accurate, MouthLife-specific answers when clicking **Apply for production** in Google Play Console (never use Testers Community's generic boilerplate PDF answers where they mention fake architecture changes):

### 1) How did you recruit users for your closed test?
> We recruited testers through a structured Android closed-testing community (Testers Community, completing a full 16-day multi-device test window from December 1 to December 17, 2026), alongside direct personal and family daily testing on physical Android hardware (Pixel 8a) to validate hands-free bathroom-counter brushing, offline audio streaming, and 3D gameplay.

### 2) How easy was it to recruit testers for your app?
> Select: **Easy** (or whichever option best reflects your experience).

### 3) Describe the engagement you received from testers during your closed test.
> Over the 16-day closed test, testers installed and exercised multiple iterative releases across diverse Android devices and SDK levels, testing the hands-free 2-minute mirrored brushing timer, tap-to-start flossing and rinse stages, all five 3D cities, Sync Codes, Profile & Settings, offline music and spoken voice cues, and Android predictive back navigation. Zero crashes, ANRs, or broken core flows were reported.

### 4) Provide a summary of the feedback that you received from testers. Include how you collected the feedback.
> We collected feedback through Testers Community's structured testing and ASO audit reports plus direct real-device testing logs. Testers confirmed smooth stability with zero crashes across tested devices and highlighted four actionable areas:
> 1. Removing closed-test diagnostic UI ("TEST BUILD" badge and "Share test diary" button) for the public production release.
> 2. Adding a family-safe way in Settings for grown-ups to rate or share the app without adding tracking SDKs or network permissions.
> 3. Expanding the Google Play store listing with clearer structure, richer screenshots across form factors, and complete localizations for all 10 supported in-app languages.
> 4. Refining comfort, accessibility, and post-stage progression so players can adjust text size and vibration independently and flow smoothly from one completed city to the next.

### 5) Who is the intended audience for your app?
> Children and families building calm daily 2-minute toothbrushing habits, as well as players of any age who enjoy an educational 3D oral-health game. MouthLife is engineered for Google Play's Families policy with zero ads, zero tracking, zero accounts, zero internet permission, and a grown-up multiplication gate before any external link or share intent.

### 6) Describe how your app provides value to the users.
> MouthLife turns morning and bedtime brushing into a calm, hands-free ritual grounded in real dental science. Kids follow a mirrored 4-quadrant 2-minute brushing timer with brief voice cues, gentle haptics, and optional flossing and fluoride rinse guides, then spend earned Fluoride Ions and Habit Stamps cleaning five 3D cities and exploring an interactive 32-tooth chart. Everything runs 100% offline, completely free, with zero streak-loss shaming.

### 7) How many installs do you expect your app to have in your first year?
> Select: **1,000 - 10,000** (or `10,000 - 100,000` if preferred).

### 8) What changes did you make to your app based on what you learned during your closed test?
> Across closed-test updates culminating in production release 1.1.4 (versionCode 12), we shipped:
> 1. Strict automated production release guards (`web-assets-guard.gradle`, `android-sync.mjs`, `android-check-bundle.mjs`) that strip closed-test diary markers and verify byte-exact asset integrity against git commits.
> 2. Grown-up-gated "Rate on Google Play" and "Share MouthLife" actions in Android Settings using zero network permissions and zero third-party SDKs, plus Android TextToSpeech initialization hardening, byte-range music asset stream fixes, and Wear OS companion sync (`WatchListenerService`).
> 3. Full accessibility and comfort controls (1.1.3): adjustable Text Size (Standard, Large, Larger), expanded Reduced Motion, an independent Vibration switch, brushing haptic pulses, 3:1+ UI contrast upgrades, and screen-reader labels.
> 4. Hardened interrupted-brush and save-integrity recovery (1.1.2) plus smoother post-win next-city and 2-Minute Brush progression and audio beat recovery (1.1.4), alongside complete 10-language Play Store listings and graphics across phone, 7-inch tablet, 10-inch tablet, Chromebook, and Wear OS.

### 9) How did you decide that your app is ready for production?
> The 16-day closed test completed (`16/16` days) with zero crashes or critical defects, all 182 automated test suites (~4,970 tests) and Android JUnit suites pass, all 10 language catalogs and spoken cues are verified, R8 release bundling (`:app:bundleRelease`, `targetSdk 36`, `minSdk 24`) passes `verifyReleaseWebAssets` and `android:check-bundle --min-version-code 11` with zero diagnostic markers and zero unwanted permissions, and physical Pixel 8a hardware verification passed.

### 10) What did you do differently this time?
> Having completed our structured 16-day multi-device closed test from start to finish, we paired external tester feedback with automated Gradle and AAB release-guard verification, an end-to-end accessibility audit, physical Pixel testing, and complete 10-language store metadata and form-factor coverage before applying for production.

---

## 8. Final Signing & Upload Checklist (`1.1.4`, `versionCode 12`, commit `449f622`)

1. **Sign the verified unsigned `versionCode 12` phone bundle** in your own Terminal (replace `<upload-keystore>` with your upload keystore path; never commit the keystore or password):
   ```bash
   cd /Users/jab/MouthLife/android/app/build/outputs/bundle/release
   jarsigner -sigalg SHA256withRSA -digestalg SHA-256 \
     -keystore <upload-keystore> \
     -signedjar mouthlife-1.1.4-v12-449f622-signed.aab \
     mouthlife-1.1.4-v12-449f622-unsigned.aab upload
   jarsigner -verify mouthlife-1.1.4-v12-449f622-signed.aab
   cd /Users/jab/MouthLife
   npm run android:check-bundle -- android/app/build/outputs/bundle/release/mouthlife-1.1.4-v12-449f622-signed.aab --min-version-code 11
   ```
   *(Must end with `OK`.)*
2. **Apply for Production Access in Google Play Console:**
   - Paste the answers from **Section 7** above and submit.
3. **Complete Store Settings, Graphics, 10-Language Listings, and App Content:**
   - Verify **Store settings** (**Section 1**), all device screenshot slots including **Chromebook 16:9** (**Section 2**), **Main store listing** + **9 translations** (**Sections 3 & 4**), and all 13 **App content** cards (**Section 6**).
4. **Create the Production Release:**
   - Once Production track upload is unlocked (or upload to Closed Testing right away and promote to Production upon approval), upload `mouthlife-1.1.4-v12-449f622-signed.aab` and paste the **11-locale XML Release Notes** block from **Section 5** in one paste.
   - *(Wear OS note: `android/wear/build/outputs/bundle/release/mouthlife-wear-1.1.3-1000002-a70fc0e-signed.aab` has zero code changes since Dec 13; promote Wear OS to public production only after phone `versionCode 12` is live in phone production, per `docs/android-plan.md` §3.8.)*
