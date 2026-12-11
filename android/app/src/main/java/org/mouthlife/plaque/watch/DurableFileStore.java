package org.mouthlife.plaque.watch;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * The journal's file, replaced whole at every change (docs/wearos-plan.md §3.4 item 1, W0a record):
 * written to {@code journal.json.tmp}, synced (fsync), renamed over {@code journal.json} (rename(2),
 * atomic within one directory), then the directory synced, so the rename itself is on the disk. A
 * write caught mid-way leaves the old file; a leftover temporary file is never read.
 */
public final class DurableFileStore implements WatchJournal.Store {
    public static final String FILE_NAME = "journal.json";
    private static final String TMP_NAME = FILE_NAME + ".tmp";

    /** The two steps a plain JVM cannot do the Android way (see {@link AndroidDurability}). */
    public interface Durability {
        /** Puts {@code from} in place of {@code to} in one step. */
        void rename(File from, File to) throws IOException;

        /** Flushes the directory, so the rename is on the disk. */
        void syncDirectory(File dir) throws IOException;
    }

    private final File dir;
    private final Durability durability;

    public DurableFileStore(File dir, Durability durability) {
        this.dir = dir;
        this.durability = durability;
    }

    @Override
    public String read() throws IOException {
        File file = new File(dir, FILE_NAME);
        if (!file.exists()) return null;
        try (FileInputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    @Override
    public void write(String text) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) throw new IOException("cannot make " + dir);
        File tmp = new File(dir, TMP_NAME);
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            out.flush();
            out.getFD().sync();
        }
        durability.rename(tmp, new File(dir, FILE_NAME));
        durability.syncDirectory(dir);
    }
}
