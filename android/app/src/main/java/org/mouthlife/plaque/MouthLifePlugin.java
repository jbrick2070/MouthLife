package org.mouthlife.plaque;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.mouthlife.plaque.watch.WatchBridge;
import org.mouthlife.plaque.watch.WatchHub;
import org.mouthlife.plaque.watch.WatchSync;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Native Android bridge for MouthLife Phase 1:
 * - On-device TextToSpeech for the hands-free brushing coach (strictly offline voices only)
 * - Android 16 predictive back (OnBackPressedCallback)
 * - FLAG_KEEP_SCREEN_ON during brushing and city finales
 * - Outbound ACTION_VIEW intents for charity and store links (only after the grown-up gate passes)
 * - Subtle tactile haptics and app background/foreground lifecycle notifications
 * - The system share sheet (plain text, sent only where the user picks)
 * - The watch journal (docs/wearos-plan.md §3.4 item 3): snapshot, answer, erase, kept-copy bind,
 *   settings push, and a `watchRecords` event; each call is one JSON string each way (WatchBridge)
 */
@CapacitorPlugin(name = "MouthLifeAndroid")
public class MouthLifePlugin extends Plugin {

    private final Object ttsLock = new Object();
    private final TtsInitGate<TextToSpeech> ttsGate = new TtsInitGate<>();
    private boolean ttsReady = false;
    private List<Voice> cachedLocalVoices = Collections.emptyList();
    private OnBackPressedCallback backCallback;

    // Accessed on the Capacitor task queue, alongside listener registration and snapshot calls.
    private boolean gamepadWindowFocused;
    private long gamepadWindowFocusRevision;
    private final FoldBridge foldBridge = new FoldBridge();

    private WatchHub watchHub;
    private final WatchSync.Listener watchRecordsListener = () -> notifyListeners("watchRecords", new JSObject());

    @Override
    public void load() {
        super.load();

        // The watch journal: told of new records from here on, then reconciled once (§3.3, §3.4).
        watchHub = WatchHub.get(getContext());
        watchHub.sync.addListener(watchRecordsListener);
        watchHub.sync.reconcileSoon();

        // Register AndroidX OnBackPressedCallback for predictive back support (API 33+/36) and
        // Jetpack WindowManager FoldingFeature + Hinge listener for foldable dual-screen layouts.
        foldBridge.setListener(snap -> notifyListeners("foldLayout", FoldBridge.toJsObject(snap)));
        getBridge().executeOnMainThread(() -> {
            backCallback = new OnBackPressedCallback(false) {
                @Override
                public void handleOnBackPressed() {
                    notifyListeners("backPressed", new JSObject());
                }
            };
            getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), backCallback);
            foldBridge.start(getActivity());
        });

        // Warm up the system's on-device TextToSpeech engine.
        Context appCtx = getContext().getApplicationContext();
        TextToSpeech instance = new TextToSpeech(appCtx, status -> {
            JSObject payload = null;
            TextToSpeech failedEngine = null;
            synchronized (ttsLock) {
                TtsInitGate.ReadyAction<TextToSpeech> action = ttsGate.onInit(status);
                if (action != null) {
                    payload = applyTtsInitLocked(action);
                    if (action.status != TextToSpeech.SUCCESS) {
                        failedEngine = ttsGate.clearFailedEngine(action.engine);
                    }
                }
            }
            if (failedEngine != null) {
                shutdownTtsQuietly(failedEngine);
            }
            if (payload != null) {
                notifyListeners("ttsReady", payload, true);
            }
        });
        JSObject deferredPayload = null;
        TextToSpeech engineToShutdown = null;
        synchronized (ttsLock) {
            if (ttsGate.isDestroyed()) {
                engineToShutdown = instance;
            } else {
                TtsInitGate.ReadyAction<TextToSpeech> action = ttsGate.attachEngine(instance);
                if (action != null) {
                    deferredPayload = applyTtsInitLocked(action);
                    if (action.status != TextToSpeech.SUCCESS) {
                        engineToShutdown = ttsGate.clearFailedEngine(action.engine);
                    }
                }
            }
        }
        if (engineToShutdown != null) {
            shutdownTtsQuietly(engineToShutdown);
        }
        if (deferredPayload != null) {
            notifyListeners("ttsReady", deferredPayload, true);
        }
    }

    private static void shutdownTtsQuietly(TextToSpeech engine) {
        try {
            engine.stop();
            engine.shutdown();
        } catch (Exception ignored) {
            // Ignore shutdown errors on failed init or teardown.
        }
    }

    private JSObject applyTtsInitLocked(TtsInitGate.ReadyAction<TextToSpeech> action) {
        JSArray langs = new JSArray();
        boolean ok = (action.status == TextToSpeech.SUCCESS && action.engine != null);
        if (ok) {
            ttsReady = true;
            action.engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    // Music is already ducked before speak() is called.
                }

                @Override
                public void onDone(String utteranceId) {
                    emitTtsUtterance(utteranceId, "done");
                }

                @Override
                @SuppressWarnings("deprecation")
                public void onError(String utteranceId) {
                    emitTtsUtterance(utteranceId, "error");
                }

                @Override
                public void onError(String utteranceId, int errorCode) {
                    emitTtsUtterance(utteranceId, "error");
                }

                @Override
                public void onStop(String utteranceId, boolean interrupted) {
                    emitTtsUtterance(utteranceId, "stop");
                }
            });
            refreshLocalVoicesLocked(action.engine);
            for (String tag : collectLocalLanguageTagsLocked()) {
                langs.put(tag);
            }
        }
        JSObject payload = new JSObject();
        payload.put("ready", ok);
        payload.put("languages", langs);
        return payload;
    }

    private void emitTtsUtterance(String utteranceId, String state) {
        if (utteranceId == null) return;
        JSObject payload = new JSObject();
        payload.put("utteranceId", utteranceId);
        payload.put("state", state);
        notifyListeners("ttsUtterance", payload);
    }

    private static boolean isLocalVoice(Voice voice) {
        if (voice == null || voice.getLocale() == null) return false;
        if (voice.isNetworkConnectionRequired()) return false;
        Set<String> features = voice.getFeatures();
        if (features != null && features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) {
            return false;
        }
        return true;
    }

    private void refreshLocalVoicesLocked(TextToSpeech engine) {
        List<Voice> local = new ArrayList<>();
        if (engine != null && ttsReady) {
            try {
                Set<Voice> voices = engine.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        if (isLocalVoice(v)) {
                            local.add(v);
                        }
                    }
                }
            } catch (Exception ignored) {
                // Some stripped-down OEM engines throw if TTS data isn't installed yet.
            }
        }
        cachedLocalVoices = local;
    }

    private Set<String> collectLocalLanguageTagsLocked() {
        Set<String> tags = new LinkedHashSet<>();
        TextToSpeech engine = ttsGate.currentEngine();
        if (engine == null || !ttsReady) return tags;
        if (cachedLocalVoices.isEmpty()) {
            refreshLocalVoicesLocked(engine);
        }
        for (Voice v : cachedLocalVoices) {
            tags.add(v.getLocale().toLanguageTag());
        }
        return tags;
    }

    private Voice pickBestLocalVoiceLocked(String bcp47) {
        TextToSpeech engine = ttsGate.currentEngine();
        if (engine == null || !ttsReady || bcp47 == null || bcp47.isEmpty()) return null;
        if (cachedLocalVoices.isEmpty()) {
            refreshLocalVoicesLocked(engine);
        }
        if (cachedLocalVoices.isEmpty()) return null;
        String want = bcp47.toLowerCase(Locale.ROOT).replace('_', '-');
        Voice best = null;
        int bestScore = 0;
        int bestQuality = -1;
        for (Voice v : cachedLocalVoices) {
            String tag = v.getLocale().toLanguageTag().toLowerCase(Locale.ROOT).replace('_', '-');
            // exact locale, then the same speech (for Chinese: Mandarin or Cantonese), then quality
            int score = VoiceMatch.score(tag, want);
            if (score == 0) continue;
            int quality = v.getQuality();
            if (score > bestScore || (score == bestScore && quality > bestQuality)) {
                best = v;
                bestScore = score;
                bestQuality = quality;
            }
        }
        return best;
    }

    private void stopTtsInternal() {
        synchronized (ttsLock) {
            TextToSpeech engine = ttsGate.currentEngine();
            if (engine != null && ttsReady) {
                try {
                    engine.stop();
                } catch (Exception ignored) {
                    // Best-effort silence on stop/pause.
                }
            }
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        Context context = getContext();
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            JSObject version = new JSObject();
            version.put("version", info.versionName != null ? info.versionName : "");
            version.put("build", Long.toString(PackageInfoCompat.getLongVersionCode(info)));
            call.resolve(version);
        } catch (PackageManager.NameNotFoundException ex) {
            call.reject("MouthLife package version is unavailable.", ex);
        }
    }

    @PluginMethod
    public void ttsGetLocalLanguages(PluginCall call) {
        JSArray langs = new JSArray();
        boolean ready;
        synchronized (ttsLock) {
            ready = ttsReady;
            for (String tag : collectLocalLanguageTagsLocked()) {
                langs.put(tag);
            }
        }
        JSObject ret = new JSObject();
        ret.put("ready", ready);
        ret.put("languages", langs);
        call.resolve(ret);
    }

    @PluginMethod
    public void ttsSpeak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-US");
        Double volObj = call.getDouble("volume", 1.0);
        Double rateObj = call.getDouble("rate", 1.0);
        Double pitchObj = call.getDouble("pitch", 1.03);
        String utteranceId = call.getString("utteranceId", "ml_" + System.nanoTime());

        float volume = (float) Math.max(0.0, Math.min(1.0, volObj != null ? volObj : 1.0));
        float rate = (float) Math.max(0.5, Math.min(2.0, rateObj != null ? rateObj : 1.0));
        float pitch = (float) Math.max(0.5, Math.min(2.0, pitchObj != null ? pitchObj : 1.03));

        boolean spoken = false;
        if (text != null && !text.isEmpty() && volume > 0.001f) {
            synchronized (ttsLock) {
                TextToSpeech engine = ttsGate.currentEngine();
                Voice voice = pickBestLocalVoiceLocked(lang);
                if (engine != null && ttsReady && voice != null) {
                    try {
                        engine.setVoice(voice);
                        engine.setSpeechRate(rate);
                        engine.setPitch(pitch);
                        Bundle params = new Bundle();
                        params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
                        params.putString(TextToSpeech.Engine.KEY_FEATURE_NETWORK_SYNTHESIS, "false");
                        int result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                        spoken = (result == TextToSpeech.SUCCESS);
                    } catch (Exception ignored) {
                        spoken = false;
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("spoken", spoken);
        call.resolve(ret);
    }

    @PluginMethod
    public void ttsStop(PluginCall call) {
        stopTtsInternal();
        call.resolve();
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getBridge().executeOnMainThread(() -> {
            if (getActivity() != null && getActivity().getWindow() != null) {
                if (enabled) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String raw = call.getString("url", "");
        if (raw == null || raw.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        Uri uri = Uri.parse(raw);
        String scheme = uri.getScheme();
        if (scheme == null || (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme))) {
            call.reject("Only http/https URLs are allowed");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            try {
                if (getActivity() == null) {
                    call.reject("The game is not on screen");
                    return;
                }
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                call.resolve();
            } catch (ActivityNotFoundException ex) {
                call.reject("No browser installed to open external link");
            } catch (RuntimeException ex) {
                call.reject("Could not open external link");
            }
        });
    }

    /**
     * Hands plain text to the system share sheet (ACTION_SEND through the chooser), used by the
     * grown-up-gated Share button in Settings and by a test build's diary. The user picks where it
     * goes; the app itself sends nothing and has no network permission.
     */
    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "");
        getBridge().executeOnMainThread(() -> {
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text != null ? text : "");
                if (title != null && !title.isEmpty()) {
                    send.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                Intent chooser = Intent.createChooser(send, title);
                if (getActivity() == null) {
                    call.reject("The game is not on screen");
                    return;
                }
                getActivity().startActivity(chooser);
                call.resolve();
            } catch (ActivityNotFoundException ex) {
                call.reject("Nothing can share text on this device");
            } catch (RuntimeException ex) {
                // Anything else (a payload too large to hand over or a restricted profile) must not
                // stop the game, and the page must hear back so it can fall back to the clipboard.
                call.reject("Could not open share sheet");
            }
        });
    }

    @PluginMethod
    public void setBackInterceptEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        getBridge().executeOnMainThread(() -> {
            if (backCallback != null) {
                backCallback.setEnabled(enabled);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void moveTaskToBack(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (getActivity() != null) {
                getActivity().moveTaskToBack(true);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void hapticImpact(PluginCall call) {
        Double strengthObj = call.getDouble("strength01", 0.5);
        Integer durObj = call.getInt("durationMs", 40);
        double strength = Math.max(0.05, Math.min(1.0, strengthObj != null ? strengthObj : 0.5));
        int rawMs = durObj != null ? durObj : 40;
        // Scale gamepad-sized rumble durations down to crisp phone haptics.
        int ms = Math.max(12, Math.min(65, Math.round(rawMs * 0.35f)));
        int amplitude = Math.max(20, Math.min(220, (int) Math.round(strength * 200.0)));

        getBridge().executeOnMainThread(() -> {
            try {
                Vibrator vibrator = getVibrator();
                if (vibrator != null && vibrator.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        int amp = vibrator.hasAmplitudeControl() ? amplitude : VibrationEffect.DEFAULT_AMPLITUDE;
                        vibrator.vibrate(VibrationEffect.createOneShot(ms, amp));
                    } else {
                        @SuppressWarnings("deprecation")
                        long legacyMs = ms;
                        vibrator.vibrate(legacyMs);
                    }
                } else if (getBridge() != null && getBridge().getWebView() != null) {
                    View view = getBridge().getWebView();
                    view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK);
                }
            } catch (Exception ignored) {
                // Haptics are optional; never crash if the device denies vibration.
            }
            call.resolve();
        });
    }

    private Vibrator getVibrator() {
        Context ctx = getContext();
        if (ctx == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        @SuppressWarnings("deprecation")
        Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
        return v;
    }

    void setGamepadWindowFocus(boolean focused) {
        if (gamepadWindowFocused == focused) return;
        gamepadWindowFocused = focused;
        gamepadWindowFocusRevision++;
        notifyListeners("gamepadWindowFocus", gamepadWindowFocusState());
    }

    @PluginMethod
    public void getGamepadWindowFocus(PluginCall call) {
        call.resolve(gamepadWindowFocusState());
    }

    @PluginMethod
    public void getFoldLayout(PluginCall call) {
        call.resolve(FoldBridge.toJsObject(foldBridge.snapshot()));
    }

    private JSObject gamepadWindowFocusState() {
        JSObject payload = new JSObject();
        payload.put("focused", gamepadWindowFocused);
        payload.put("revision", gamepadWindowFocusRevision);
        return payload;
    }

    // ------------------------------------------------------------------ the watch journal (W5)

    private interface WatchCall {
        String run(WatchBridge bridge, String json) throws IOException;
    }

    /** One JSON string in (`{json}`), one out; a bad argument or an unreadable journal rejects. */
    private void watchCall(PluginCall call, WatchCall body) {
        String json = call.getString("json", "{}");
        try {
            JSObject out = new JSObject();
            out.put("json", body.run(watchHub.bridge, json));
            call.resolve(out);
        } catch (IllegalArgumentException e) {
            call.reject("bad watch journal call: " + e.getMessage());
        } catch (IOException e) {
            call.reject("watch journal unreadable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void watchJournal(PluginCall call) {
        watchCall(call, (bridge, json) -> bridge.snapshot());
    }

    @PluginMethod
    public void watchAnswered(PluginCall call) {
        watchCall(call, WatchBridge::answered);
    }

    @PluginMethod
    public void watchErased(PluginCall call) {
        watchCall(call, WatchBridge::erased);
    }

    @PluginMethod
    public void watchBindCapture(PluginCall call) {
        watchCall(call, WatchBridge::bindCapture);
    }

    @PluginMethod
    public void watchPushSettings(PluginCall call) {
        watchCall(call, (bridge, json) -> bridge.pushSettings(json));
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        foldBridge.stop();
        stopTtsInternal();
        JSObject payload = new JSObject();
        payload.put("active", false);
        notifyListeners("appLifecycle", payload);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        foldBridge.start(getActivity());
        JSObject payload = new JSObject();
        payload.put("active", true);
        notifyListeners("appLifecycle", payload);
        if (watchHub != null) watchHub.sync.reconcileSoon();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        foldBridge.setListener(null);
        foldBridge.stop();
        if (watchHub != null) watchHub.sync.removeListener(watchRecordsListener);
        synchronized (ttsLock) {
            TextToSpeech old = ttsGate.destroy();
            ttsReady = false;
            cachedLocalVoices = Collections.emptyList();
            if (old != null) {
                shutdownTtsQuietly(old);
            }
        }
        if (backCallback != null) {
            backCallback.remove();
            backCallback = null;
        }
    }
}
