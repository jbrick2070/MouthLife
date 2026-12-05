package org.mouthlife.plaque.watch;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;

/** The shared fixture files (tests/fixtures), read with the journal's own JSON reader. */
final class Fixtures {
    private Fixtures() {}

    static File dir() {
        String dir = System.getProperty("mouthlife.fixtures");
        if (dir == null) throw new IllegalStateException("mouthlife.fixtures is not set (see app/build.gradle)");
        return new File(dir);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> read(String name) throws IOException {
        byte[] bytes = Files.readAllBytes(new File(dir(), name).toPath());
        return (Map<String, Object>) MiniJson.parse(new String(bytes, StandardCharsets.UTF_8));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(Object o) {
        return (Map<String, Object>) o;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object o) {
        return (List<Object>) o;
    }

    static double num(Object o) {
        return ((Number) o).doubleValue();
    }

    /** Plain JVM file moves for the desk (Android uses `Os.rename` and a directory fsync). */
    static final DurableFileStore.Durability JVM = new DurableFileStore.Durability() {
        @Override
        public void rename(File from, File to) throws IOException {
            Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        }

        @Override
        public void syncDirectory(File dir) {
            // the JVM cannot fsync a directory portably; the Android build does (AndroidDurability)
        }
    };
}
