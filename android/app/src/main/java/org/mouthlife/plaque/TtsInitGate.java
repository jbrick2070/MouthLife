package org.mouthlife.plaque;

/**
 * Coordinates assigning a newly constructed TextToSpeech instance against its OnInitListener
 * callback so neither a synchronous in-constructor callback nor a fast binder-thread callback
 * can lose readiness, and teardown before initialization discards any late engine cleanly.
 */
final class TtsInitGate<T> {

    static final int NO_STATUS = Integer.MIN_VALUE;

    static final class ReadyAction<T> {

        final T engine;
        final int status;

        ReadyAction(T engine, int status) {
            this.engine = engine;
            this.status = status;
        }
    }

    private T engine;
    private int pendingStatus = NO_STATUS;
    private boolean initialized = false;
    private boolean destroyed = false;

    /** Records the constructed engine; returns a ReadyAction if onInit already fired. */
    ReadyAction<T> attachEngine(T instance) {
        if (destroyed || instance == null) {
            return null;
        }
        this.engine = instance;
        if (pendingStatus != NO_STATUS && !initialized) {
            int status = pendingStatus;
            pendingStatus = NO_STATUS;
            initialized = true;
            return new ReadyAction<>(engine, status);
        }
        return null;
    }

    /** Records an onInit callback; returns a ReadyAction if the engine is already attached. */
    ReadyAction<T> onInit(int status) {
        if (destroyed || initialized) {
            return null;
        }
        if (engine == null) {
            pendingStatus = status;
            return null;
        }
        initialized = true;
        return new ReadyAction<>(engine, status);
    }

    /** Detaches an engine whose initialization failed so it can be shut down immediately. */
    T clearFailedEngine(T failed) {
        if (failed != null && engine == failed) {
            engine = null;
            return failed;
        }
        return null;
    }

    /** Marks teardown and returns any attached engine so the caller can stop/shutdown it. */
    T destroy() {
        destroyed = true;
        pendingStatus = NO_STATUS;
        initialized = false;
        T old = engine;
        engine = null;
        return old;
    }

    boolean isDestroyed() {
        return destroyed;
    }

    T currentEngine() {
        return engine;
    }
}
