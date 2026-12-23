package com.jinloes.system_design_plugin.state;

import com.google.gson.Gson;
import com.google.gson.JsonParseException;
import com.intellij.openapi.diagnostic.Logger;
import com.jinloes.system_design_plugin.state.DesignProgress.Data;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Optional;
import java.util.function.Supplier;

/** Progress kept outside a disposable sandbox IDE. Failures are logged; the IDE's own copy still works. */
final class ProgressFile {
    static final String UNREADABLE = "progress-unreadable.json";
    private static final Logger LOG = Logger.getInstance(ProgressFile.class);
    private static final Gson GSON = new Gson();

    private final Path path;
    private boolean writable = true;

    ProgressFile(Path path) {
        this.path = path;
    }

    /** Stored progress. Malformed content is set aside; content that cannot be read is never overwritten. */
    synchronized Optional<Data> read() {
        if (Files.notExists(path, LinkOption.NOFOLLOW_LINKS)) {
            return Optional.empty();
        }
        try {
            Data data = parse(Files.readString(path));
            if (data != null) {
                return Optional.of(data);
            }
            Files.move(path, path.resolveSibling(UNREADABLE), StandardCopyOption.REPLACE_EXISTING);
            LOG.warn("Set aside malformed practice progress as " + UNREADABLE);
        } catch (IOException exception) {
            writable = false;
            LOG.warn("Could not read practice progress; leaving it unchanged", exception);
        }
        return Optional.empty();
    }

    /** Takes the state while holding the lock, so concurrent saves always end with the latest one. */
    synchronized void write(Supplier<Data> state) {
        if (!writable) {
            return;
        }
        try {
            Files.createDirectories(path.getParent());
            Path temporary = Files.createTempFile(path.getParent(), ".progress-", ".tmp");
            try {
                Files.writeString(temporary, GSON.toJson(state.get()));
                Files.move(temporary, path, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException exception) {
            LOG.warn("Could not save practice progress", exception);
        }
    }

    private static Data parse(String json) {
        try {
            return GSON.fromJson(json, Data.class);
        } catch (JsonParseException malformed) {
            return null;
        }
    }
}
