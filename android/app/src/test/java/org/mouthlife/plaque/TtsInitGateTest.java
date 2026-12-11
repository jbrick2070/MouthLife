package org.mouthlife.plaque;

import static org.junit.Assert.*;

import org.junit.Test;

public class TtsInitGateTest {

    @Test
    public void normalAsyncInitEmitsOnceWhenCallbackArrivesAfterAttach() {
        TtsInitGate<String> gate = new TtsInitGate<>();
        assertNull(gate.attachEngine("tts-engine"));
        TtsInitGate.ReadyAction<String> action = gate.onInit(0);
        assertNotNull(action);
        assertEquals("tts-engine", action.engine);
        assertEquals(0, action.status);
        assertNull(gate.onInit(0));
    }

    @Test
    public void syncOrFastBinderCallbackBeforeAttachIsDeferredUntilAttach() {
        TtsInitGate<String> gate = new TtsInitGate<>();
        assertNull(gate.onInit(0));
        TtsInitGate.ReadyAction<String> action = gate.attachEngine("tts-engine");
        assertNotNull(action);
        assertEquals("tts-engine", action.engine);
        assertEquals(0, action.status);
        assertNull(gate.onInit(0));
    }

    @Test
    public void errorStatusBeforeAttachStillDeliversOnce() {
        TtsInitGate<String> gate = new TtsInitGate<>();
        assertNull(gate.onInit(-1));
        TtsInitGate.ReadyAction<String> action = gate.attachEngine("tts-engine");
        assertNotNull(action);
        assertEquals("tts-engine", action.engine);
        assertEquals(-1, action.status);
        assertEquals("tts-engine", gate.clearFailedEngine(action.engine));
        assertNull(gate.currentEngine());
        assertNull(gate.clearFailedEngine(action.engine));
    }

    @Test
    public void destroyBeforeAttachPreventsLateActivation() {
        TtsInitGate<String> gate = new TtsInitGate<>();
        assertNull(gate.onInit(0));
        assertNull(gate.destroy());
        assertTrue(gate.isDestroyed());
        assertNull(gate.attachEngine("tts-engine"));
        assertNull(gate.currentEngine());
        assertNull(gate.onInit(0));
    }

    @Test
    public void destroyAfterAttachReturnsEngineAndIgnoresLateInit() {
        TtsInitGate<String> gate = new TtsInitGate<>();
        assertNull(gate.attachEngine("tts-engine"));
        assertEquals("tts-engine", gate.destroy());
        assertTrue(gate.isDestroyed());
        assertNull(gate.currentEngine());
        assertNull(gate.onInit(0));
    }
}
