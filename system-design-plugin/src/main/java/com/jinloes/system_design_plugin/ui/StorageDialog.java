package com.jinloes.system_design_plugin.ui;

import com.intellij.ide.actions.RevealFileAction;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.ui.Messages;
import com.intellij.openapi.util.text.StringUtil;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace;
import com.jinloes.system_design_plugin.workspace.PracticeStorage;

import java.io.IOException;
import java.io.UncheckedIOException;

/** Shows practice disk use and offers snapshot cleanup. File work stays off the EDT. */
final class StorageDialog {
    private static final Logger LOG = Logger.getInstance(StorageDialog.class);
    private static final String TITLE = "Practice Storage";

    private StorageDialog() {
    }

    static void cleanIfDue() {
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            try {
                long freed = storage().cleanIfDue();
                if (freed > 0) {
                    LOG.info("Removed " + StringUtil.formatFileSize(freed) + " of old diagram snapshots");
                }
            } catch (IOException | RuntimeException exception) {
                LOG.warn("Could not clean up old diagram snapshots", exception);
            }
        });
    }

    static void show(Project project) {
        run(project, () -> {
            PracticeStorage.Usage usage = storage().usage();
            return () -> choose(project, usage);
        });
    }

    private static void choose(Project project, PracticeStorage.Usage usage) {
        String text = "Using " + StringUtil.formatFileSize(usage.totalBytes()) + " for " + usage.attempts()
                + " attempts and " + usage.snapshots() + " recovery snapshots.\n\n"
                + "Snapshots older than 30 days, or beyond 200 MB in total, are removed automatically. "
                + "Deleting old snapshots now frees " + StringUtil.formatFileSize(usage.reclaimableBytes())
                + " and keeps the newest one per attempt. Diagrams, notes, reviews and chats stay.\n\n"
                + "To remove a whole attempt, select it and use Delete."
                + (DesignWorkspace.sandboxRoot().isPresent()
                ? "\n\nThe sandbox IDE's own caches are separate and usually much larger. Close it, then run "
                + "./gradlew cleanSandbox." : "");
        String[] buttons = {"Delete Old Snapshots", "Open Folder", "Close"};
        switch (Messages.showDialog(project, text, TITLE, buttons, 2, Messages.getInformationIcon())) {
            case 0 -> run(project, () -> {
                long freed = storage().deleteOldSnapshots();
                return () -> Messages.showInfoMessage(project, "Freed " + StringUtil.formatFileSize(freed) + ".", TITLE);
            });
            case 1 -> RevealFileAction.openDirectory(storage().directory());
            default -> {
            }
        }
    }

    @FunctionalInterface
    private interface Work {
        /** Runs off the EDT and returns what to show on it. */
        Runnable run() throws IOException;
    }

    private static void run(Project project, Work work) {
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            Runnable next;
            try {
                next = work.run();
            } catch (IOException | UncheckedIOException exception) {
                LOG.warn("Practice storage action failed", exception);
                next = () -> Messages.showErrorDialog(project, exception.getMessage(), TITLE);
            }
            ApplicationManager.getApplication().invokeLater(next, project.getDisposed());
        });
    }

    private static PracticeStorage storage() {
        return ApplicationManager.getApplication().getService(DesignWorkspace.class).storage();
    }
}
