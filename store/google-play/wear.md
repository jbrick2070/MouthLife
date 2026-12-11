# MouthLife for Wear OS: Google Play listing text and screenshots

Drafted 5 December 2026 (slice W8, `docs/wearos-plan.md` §21) for the first Wear OS release on the
**Wear OS closed-testing track**: watch versionCode 1000001, versionName 1.1.0, beside the phone build
with the watch receiver (versionCode 7). The owner pastes these into Play Console; nothing here has
been entered there. How to build, check, sign and upload the watch bundle: `docs/android-plan.md` §3,
"The Wear OS bundle".

The Wear OS app shares the phone app's listing (same package). Google asks that the listing names the
app's main features, mentions the Tile and the complication, and is localized in the app's languages
(Wear OS quality item WO-G2), and that it says "Wear OS". The section below goes into the full
description (`listing.md`), after PLAY / LEARN, in each language.

**Owner check, one line of the current full description:** "KIND BY DESIGN ... Nothing leaves your
device." With the watch, a finished watch brush goes from the watch to the phone through Google's
encrypted watch connection (Data Items relayed by Google Play services, `docs/wearos-plan.md` §21).
A possible replacement, for the owner to choose (with the Q5 privacy sentence): "No ads, no accounts,
no tracking, and no in-app purchases. Your game stays on your phone, and watch brushes go only to your
phone."

## Wear OS screenshots (`wear/`)

Six screenshots, 454 × 454 (1:1, above Play's 384 × 384 minimum), 24-bit PNG with no alpha, the
app's own screens only: no device frame, no added text, no mask (the corners outside the round
screen are the emulator's own black). Captured on 5 December 2026 with `adb exec-out screencap` from
the `org.mouthlife.plaque.wearqa` debug build of this commit's watch app on the Wear OS 6 emulator
(`mouthlife-wear36-round`, large round), English, default text size; the alpha channel (fully opaque
throughout) was dropped by a lossless rewrite. Each was looked at.

| File | Screen |
| --- | --- |
| `1-ready.png` | Ready: the mouth, 2:00, brush → floss → rinse, Start |
| `2-brushing.png` | Brushing, first quarter, "Inside", 1:35, 1/4 |
| `3-floss-start-card.png` | The floss Start card (waits for a tap) |
| `4-rinse-start-card.png` | The rinse Start card (waits for a tap) |
| `5-done-reward.png` | Done after a full brush: "+100 F⁻ ★ All clean!" |
| `6-brush-tile.png` | The Brush tile |

The Done screen's answer came from the debug build's shell stand-in for the phone
(`QaPhoneAckReceiver`, debug builds only) because only the watch emulator was running; it sent the
answer the phone gave a full ritual in the paired run (W5b: 100 Fluoride Ions and a Habit Stamp), and
the face drew it as it draws a real one. Upload them in this order; Play allows up to eight.

## English (`en-US`)

Listing section:

```text
WEAR OS WATCH
Brush along from your wrist with MouthLife for Wear OS. The watch times the 2-minute brush one quarter at a time, with a tap on your wrist at every change, one-word voice cues and the brushing music. Floss and rinse each wait on a Start card and begin only when you tap Start. Finished brushes go to MouthLife on your phone, which adds your Fluoride Ions the next time it is open, and the watch then shows what you earned. A Brush tile and a watch-face complication open the timer in one tap. The watch app works with MouthLife on a paired Android phone and follows the phone's language, voice and rinse settings.
```

Release notes for Wear OS closed testing (Play allows 500 characters; this is 359):

```text
First test of MouthLife for Wear OS. Brush along on your watch: a 2-minute timer by quarters with wrist taps, voice cues and music. Floss and rinse wait for your tap on Start. Each brush goes to MouthLife on your phone, which adds the reward when it is open. Adds a Brush tile and complication. Needs the latest MouthLife test build on a paired Android phone.
```

What each claim rests on: the quarters, wrist taps, one-word voice and three stage songs (W4, §17);
floss and rinse only on a tap on their Start card (owner rule, §17); the reward paid by the phone app
when it is next open, and shown on the watch's Done screen (Q4, §19); the Tile and complication (W4b,
§17); language, voice and rinse from the phone (§19, case C). The rinse step appears only when it is
on in the phone's settings.

## The nine other Play languages

Translated with Antigravity (`agy`, model `gemini-4-neon-high`, headless, `--mode plan --sandbox`,
no tools, worktree unchanged before and after), given the in-app terms (Fluoride Ions, Start,
Floss, Rinse) as the app has them. One change after it: Japanese 歯みがき written 歯磨き, as the
watch's own copy writes it. A model translation, not a native-speaker review. Play locale codes as
the Console names them; the owner may prefer `es-ES` to `es-419` for Spanish (the app's Spanish
uses neutral wording).

### Spanish (Latin America) (`es-419`)

Listing section:

```text
RELOJ WEAR OS
Cepíllate desde tu muñeca con MouthLife para Wear OS. El reloj cronometra el cepillado de 2 minutos un cuarto a la vez, con un toque en tu muñeca en cada cambio, indicaciones de voz de una palabra y la música de cepillado. El hilo dental y el enjuague esperan cada uno en una pantalla con el botón Empezar y solo comienzan cuando tocas Empezar. Los cepillados terminados se envían a MouthLife en tu teléfono, que suma tus Iones de flúor la próxima vez que esté abierto, y luego el reloj muestra lo que ganaste. Una tarjeta de cepillado y una complicación de la cara del reloj abren el temporizador con un toque. La app del reloj funciona con MouthLife en un teléfono Android vinculado y sigue la configuración de idioma, voz y enjuague del teléfono.
```

Release notes (452 characters):

```text
Primera prueba de MouthLife para Wear OS. Cepíllate con tu reloj: un temporizador de 2 minutos por cuartos con toques en la muñeca, indicaciones de voz y música. El hilo dental y el enjuague esperan a que toques Empezar. Cada cepillado se envía a MouthLife en tu teléfono, que suma la recompensa cuando está abierto. Agrega una tarjeta de cepillado y una complicación. Requiere la última versión de prueba de MouthLife en un teléfono Android vinculado.
```

### French (`fr-FR`)

Listing section:

```text
MONTRE WEAR OS
Brossez-vous les dents depuis votre poignet avec MouthLife pour Wear OS. La montre chronomètre les 2 minutes de brossage un quart à la fois, avec une vibration au poignet à chaque changement, des indications vocales d'un mot et la musique de brossage. Le fil dentaire et le rinçage attendent chacun sur un écran Go et ne commencent que lorsque vous appuyez sur Go. Les brossages terminés sont envoyés à MouthLife sur votre téléphone, qui ajoute vos Ions fluor la prochaine fois qu'il est ouvert, puis la montre affiche ce que vous avez gagné. Une carte Brossage et une complication de cadran ouvrent le minuteur d'un simple appui. L'application de la montre fonctionne avec MouthLife sur un téléphone Android associé et suit les paramètres de langue, de voix et de rinçage du téléphone.
```

Release notes (470 characters):

```text
Premier test de MouthLife pour Wear OS. Brossez-vous les dents avec la montre : minuteur de 2 minutes par quarts avec vibrations au poignet, indications vocales et musique. Le fil dentaire et le rinçage attendent votre appui sur Go. Chaque brossage est envoyé à MouthLife sur votre téléphone, qui ajoute la récompense quand il est ouvert. Ajoute une carte Brossage et une complication. Nécessite la dernière version de test de MouthLife sur un téléphone Android associé.
```

### German (`de-DE`)

Listing section:

```text
WEAR OS-UHR
Putze deine Zähne direkt vom Handgelenk aus mit MouthLife für Wear OS. Die Uhr stoppt die 2-minütige Putzzeit Viertel für Viertel, mit einem leichten Klopfen am Handgelenk bei jedem Wechsel, Ein-Wort-Sprachhinweisen und der Putzmusik. Zahnseide und Spülen warten jeweils auf einer „Los“-Karte und beginnen erst, wenn du auf „Los“ tippst. Abgeschlossene Putzdurchgänge werden an MouthLife auf deinem Smartphone gesendet, das deine Fluorid-Ionen hinzufügt, wenn es das nächste Mal geöffnet ist, und die Uhr zeigt dir anschließend, was du erhalten hast. Eine Zähneputzen-Kachel und eine Zifferblatt-Komplikation öffnen den Timer mit einem Tippen. Die App auf der Uhr funktioniert mit MouthLife auf einem gekoppelten Android-Smartphone und übernimmt die Einstellungen des Smartphones für Sprache, Stimme und Spülen.
```

Release notes (450 characters):

```text
Erster Test von MouthLife für Wear OS. Putze mit deiner Uhr: 2-Minuten-Timer im Vierteltakt mit Klopfen am Handgelenk, Sprachhinweisen und Musik. Zahnseide und Spülen warten, bis du auf „Los“ tippst. Jeder Putzdurchgang geht an MouthLife auf deinem Smartphone, das die Belohnung hinzufügt, wenn es geöffnet ist. Fügt eine Zähneputzen-Kachel und Komplikation hinzu. Erfordert die neueste MouthLife-Testversion auf einem gekoppelten Android-Smartphone.
```

### Japanese (`ja-JP`)

Listing section:

```text
Wear OS ウォッチ
Wear OS 版 MouthLife で、手首のウォッチと一緒に歯磨きができます。2分間の歯磨きを4分の1ずつ計測し、切り替わるたびに手首への振動と一言の音声ガイド、歯磨き音楽でお知らせします。フロスとうがいはそれぞれスタートカードで待機し、「スタート」をタップしたときだけ開始します。完了した歯磨きはスマートフォンの MouthLife に送られ、次回アプリが開いているときにフッ素イオンが加算され、その後獲得分がウォッチに表示されます。歯磨きタイルとウォッチフェイスのコンプリケーションから、1タップでタイマーを開けます。ウォッチアプリはペアリング済みの Android スマートフォンの MouthLife と連携し、スマートフォン側の言語・音声・うがいの設定に従います。
```

Release notes (238 characters):

```text
Wear OS 版 MouthLife の最初のテストです。ウォッチで一緒に歯磨きができます。4分の1ずつの2分間タイマーに、手首への振動、音声ガイド、音楽を備えています。フロスとうがいは「スタート」をタップするまで待機します。各歯磨きはスマートフォンの MouthLife に送られ、アプリが開いているときに報酬が加算されます。歯磨きタイルとコンプリケーションを追加しました。ペアリング済みの Android スマートフォンに最新の MouthLife テスト版が必要です。
```

### Korean (`ko-KR`)

Listing section:

```text
Wear OS 워치
Wear OS용 MouthLife와 함께 손목에서 바로 양치해 보세요. 워치가 2분 양치 시간을 4분의 1씩 나누어 측정하며, 구간이 바뀔 때마다 손목 진동 알림, 한 단어 음성 안내, 양치 음악을 제공합니다. 치실과 가글은 각각 시작 카드에서 대기하며, '시작'을 탭할 때만 시작됩니다. 완료된 양치 기록은 휴대전화의 MouthLife로 전송되어 다음에 앱이 열려 있을 때 불소 이온을 추가하며, 이후 워치에 획득한 내역이 표시됩니다. 양치 타일과 시계 화면 정보 표시를 통해 한 번의 탭으로 타이머를 열 수 있습니다. 워치 앱은 페어링된 Android 휴대전화의 MouthLife와 함께 작동하며, 휴대전화의 언어, 음성, 가글 설정을 따릅니다.
```

Release notes (258 characters):

```text
Wear OS용 MouthLife의 첫 번째 테스트입니다. 워치에서 함께 양치해 보세요. 손목 진동, 음성 안내, 음악과 함께 4분의 1씩 나누어 측정하는 2분 타이머를 제공합니다. 치실과 가글은 '시작'을 탭할 때까지 대기합니다. 각 양치 기록은 휴대전화의 MouthLife로 전송되며, 앱이 열려 있을 때 보상이 추가됩니다. 양치 타일과 시계 화면 정보 표시를 추가했습니다. 페어링된 Android 휴대전화에 최신 MouthLife 테스트 빌드가 필요합니다.
```

### Portuguese (Brazil) (`pt-BR`)

Listing section:

```text
RELÓGIO WEAR OS
Escove os dentes direto do seu pulso com o MouthLife para Wear OS. O relógio cronometra os 2 minutos de escovação um quarto de cada vez, com um toque no pulso a cada mudança, avisos de voz de uma palavra e a música de escovação. O fio dental e o enxágue aguardam, cada um, em um cartão Começar e só começam quando você toca em Começar. As escovações concluídas vão para o MouthLife no seu celular, que adiciona seus Íons de Flúor na próxima vez em que estiver aberto, e o relógio mostra o que você ganhou. Um bloco de escovação e uma complicação do mostrador abrem o temporizador com um toque. O app do relógio funciona com o MouthLife em um celular Android pareado e segue as configurações de idioma, voz e enxágue do celular.
```

Release notes (442 characters):

```text
Primeiro teste do MouthLife para Wear OS. Escove os dentes com o relógio: temporizador de 2 minutos por quartos com toques no pulso, avisos de voz e música. O fio dental e o enxágue aguardam seu toque em Começar. Cada escovação vai para o MouthLife no seu celular, que adiciona a recompensa quando está aberto. Adiciona um bloco de escovação e uma complicação. Requer a versão de teste mais recente do MouthLife em um celular Android pareado.
```

### Chinese (Simplified) (`zh-CN`)

Listing section:

```text
Wear OS 手表
使用 Wear OS 版 MouthLife，抬腕即可跟着刷牙。手表会将 2 分钟刷牙时间按四分之一分段计时，每次切换时轻震手腕提醒，并配有单个词语语音提示和刷牙音乐。牙线和漱口各自停留在“开始”卡片上，只有在您轻点“开始”后才会启动。完成的刷牙记录会发送到手机上的 MouthLife，下次该应用打开时会加上您的氟离子，随后手表会显示您获得的数量。通过“刷牙”功能块和表盘复杂功能，轻点一下即可打开计时器。手表应用配合已配对 Android 手机上的 MouthLife 使用，并沿用手机的语言、语音和漱口设置。
```

Release notes (181 characters):

```text
Wear OS 版 MouthLife 首次测试。在手表上跟着刷牙：按四分之一分段的 2 分钟计时器，支持手腕轻震提醒、语音提示和音乐。牙线和漱口会在您轻点“开始”后才启动。每次刷牙记录都会发送到手机上的 MouthLife，应用打开时会加上奖励。新增“刷牙”功能块和表盘复杂功能。需要在已配对的 Android 手机上安装最新版 MouthLife 测试版本。
```

### Chinese (Traditional, Taiwan) (`zh-TW`)

Listing section:

```text
Wear OS 手錶
透過 Wear OS 版 MouthLife，從手腕跟著一起刷牙。手錶會將 2 分鐘的刷牙時間分為四分之一分段計時，每次切換時輕震手腕提醒，並搭配單一字詞語音提示與刷牙音樂。牙線與漱口各自停留在「開始」卡片上，只有在您輕觸「開始」時才會開始。完成的刷牙紀錄會傳送至手機上的 MouthLife，下次該應用程式開啟時會加入您的氟離子，之後手錶便會顯示您獲得的數量。「刷牙」資訊方塊與錶面複雜功能讓您輕觸一下即可開啟計時器。手錶應用程式可搭配已配對 Android 手機上的 MouthLife 使用，並沿用手機的語言、語音與漱口設定。
```

Release notes (179 characters):

```text
Wear OS 版 MouthLife 首次測試。在手錶上跟著刷牙：分為四分之一分段的 2 分鐘計時器，提供手腕輕震提醒、語音提示與音樂。牙線與漱口會等待您輕觸「開始」。每次刷牙紀錄會傳送至手機上的 MouthLife，應用程式開啟時會加入獎勵。新增「刷牙」資訊方塊與複雜功能。需要在已配對的 Android 手機上安裝最新的 MouthLife 測試版本。
```

### Chinese (Traditional, Hong Kong) (`zh-HK`)

Listing section:

```text
Wear OS 手錶
使用 Wear OS 版 MouthLife，在手腕上跟著一起刷牙。手錶會將 2 分鐘刷牙時間按四分之一分段計時，每次轉換時輕震手腕提示，並配有單一字詞語音提示及刷牙音樂。牙線及漱口各自停留在「開始」卡片上，只會在你輕按「開始」時才開始。完成的刷牙紀錄會傳送至手機上的 MouthLife，下次該應用程式開啟時會加入你的氟離子，然後手錶會顯示你獲得的數量。「刷牙」資訊方塊及錶面複雜功能讓你輕按一下即可開啟計時器。手錶應用程式配合已配對 Android 手機上的 MouthLife 使用，並跟隨手機的語言、語音及漱口設定。
```

Release notes (178 characters):

```text
Wear OS 版 MouthLife 首次測試。在手錶上跟著刷牙：按四分之一分段的 2 分鐘計時器，備有手腕輕震提示、語音提示及音樂。牙線及漱口會等待你輕按「開始」。每次刷牙紀錄會傳送至手機上的 MouthLife，在應用程式開啟時加入獎勵。新增「刷牙」資訊方塊及複雜功能。需要在已配對的 Android 手機上安裝最新的 MouthLife 測試版本。
```

