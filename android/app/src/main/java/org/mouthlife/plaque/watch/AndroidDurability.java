package org.mouthlife.plaque.watch;

import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import java.io.File;
import java.io.FileDescriptor;
import java.io.IOException;

/**
 * The journal's durable replace on Android, with the calls W0a confirmed for `:app`'s minSdk 24
 * (docs/wearos-plan.md §13): `Os.rename` (rename(2), API 21), and `Os.open` + `Os.fsync` on the
 * app-private directory opened read-only (API 21). `java.nio.file` needs API 26, so it is not used.
 */
public final class AndroidDurability implements DurableFileStore.Durability {
    public static final AndroidDurability INSTANCE = new AndroidDurability();

    private AndroidDurability() {}

    @Override
    public void rename(File from, File to) throws IOException {
        try {
            Os.rename(from.getPath(), to.getPath());
        } catch (ErrnoException e) {
            throw new IOException(e);
        }
    }

    @Override
    public void syncDirectory(File dir) throws IOException {
        FileDescriptor fd = null;
        try {
            fd = Os.open(dir.getPath(), OsConstants.O_RDONLY, 0);
            Os.fsync(fd);
        } catch (ErrnoException e) {
            throw new IOException(e);
        } finally {
            if (fd != null) {
                try {
                    Os.close(fd);
                } catch (ErrnoException ignored) {
                    // the sync above already returned or threw
                }
            }
        }
    }
}
