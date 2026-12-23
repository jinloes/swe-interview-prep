package com.jinloes.coding_plugin.ui;

import com.google.gson.Gson;
import com.google.gson.JsonParseException;
import com.google.gson.stream.JsonReader;
import com.google.gson.stream.JsonToken;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.run.CheckResult;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;
import com.jinloes.coding_plugin.workspace.ManagedPracticeWorkspace;

import java.io.IOException;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class PracticeTransfer {
    private static final Gson JSON = new Gson();
    private static final int LIMIT = 32 * 1024 * 1024;

    record History(String exercise, String revision, String origin, String status, String checkedAt,
                   String lastPassedAt, int hints, boolean usedCoach, boolean viewedEditorial,
                   String mistake, String reflection, String outcome, long day, long order,
                   int limit, int elapsed, String mock, int tests, int failures) {
        static History from(String id, Entry e) {
            return new History(e.exerciseId, e.revision, e.origin.isEmpty() ? id : e.origin,
                    e.status, e.checkedAt, e.lastPassedAt, e.hintsRevealed, e.usedCoach || !e.coachHistory.isEmpty(),
                    e.viewedEditorial, e.mistake, e.reflection, e.studyOutcome, e.studyDay, e.studyOrder,
                    e.mockLimitSeconds, e.mockElapsedSeconds, e.mockResult, e.tests, e.failures);
        }

        Entry restore() {
            var e = new Entry();
            e.exerciseId = exercise;
            e.revision = revision;
            e.origin = origin;
            e.status = status;
            e.checkedAt = checkedAt;
            e.lastPassedAt = lastPassedAt;
            e.hintsRevealed = hints;
            e.usedCoach = usedCoach;
            e.viewedEditorial = viewedEditorial;
            e.mistake = mistake;
            e.reflection = reflection;
            e.studyOutcome = outcome;
            e.studyDay = day;
            e.studyOrder = order;
            e.mockLimitSeconds = limit;
            e.mockElapsedSeconds = elapsed;
            e.mockResult = mock;
            e.tests = tests;
            e.failures = failures;
            return e;
        }

        void validate() throws IOException {
            var question = ExerciseCatalog.find(exercise);
            require(revision.equals(ManagedPracticeWorkspace.REVISION)
                    && origin.matches(java.util.regex.Pattern.quote(exercise) + "-[0-9a-f]{32}"));
            CheckResult.Status.valueOf(status);
            require(status.equals("NOT_RUN") == checkedAt.isEmpty());
            if (checkedAt.isEmpty()) {
                require(lastPassedAt.isEmpty() && mock.isEmpty() && outcome.isEmpty());
            } else {
                Instant checked = Instant.parse(checkedAt);
                if (!lastPassedAt.isEmpty()) {
                    require(!Instant.parse(lastPassedAt).isAfter(checked));
                }
            }
            // The latest check can fail after a successful first mock or study pass.
            if (status.equals("PASSED")) {
                require(lastPassedAt.equals(checkedAt) && failures == 0 && !outcome.equals("Learning"));
            }
            if (mock.equals("PASSED") || Set.of("Assisted", "One hint", "Independent", "Proficient").contains(outcome)) {
                require(!lastPassedAt.isEmpty() && !outcome.equals("Learning"));
            }
            if (outcome.equals("Proficient")) {
                require(mock.equals("PASSED") && elapsed <= limit);
            }
            require(hints >= 0 && hints <= question.hints().size() && StudySession.validCategory(mistake)
                    && reflection.length() <= 65536 && tests >= 0 && failures >= 0 && failures <= tests);
            require(Set.of("", "Learning", "Assisted", "One hint", "Independent", "Proficient").contains(outcome));
            require(day >= 0 && day <= LocalDate.of(9999, 12, 31).toEpochDay() && order >= 0);
            require(limit >= 0 && elapsed >= 0 && (mock.isEmpty() || limit > 0 && Set.of(
                    "PASSED", "ASSERTION_FAILED", "COMPILATION_FAILED", "RUNTIME_ERROR", "TIMED_OUT").contains(mock)));
        }
    }

    record Saved(History history, String source) {}
    record Input(String exercise, String name, String value) {}
    record Archive(int version, List<Saved> attempts, List<Input> inputs) {
        Archive {
            attempts = List.copyOf(attempts);
            inputs = List.copyOf(inputs);
        }

        long conflicts(ManagedPracticeProgress progress) {
            return inputs.stream().filter(input -> {
                var existing = progress.getState().inputsByExercise.get(input.exercise);
                return existing != null && existing.cases.containsKey(input.name);
            }).count();
        }

        Restored restore(ManagedPracticeWorkspace workspace) {
            var completed = new LinkedHashMap<String, Entry>();
            for (var saved : attempts) {
                try {
                    var attempt = workspace.create(ExerciseCatalog.find(saved.history.exercise), saved.source);
                    completed.put(attempt.id(), saved.history.restore());
                } catch (IOException failure) {
                    return new Restored(completed, List.of(), "Stopped before importing inputs: " + failure.getMessage());
                }
            }
            return new Restored(completed, inputs, "");
        }
    }

    record Restored(Map<String, Entry> completed, List<Input> inputs, String error) {
        String publish(ManagedPracticeProgress progress) {
            progress.getState().attempts.putAll(completed);
            int skipped = 0;
            for (var input : inputs) {
                if (progress.savedInputs(input.exercise).putIfAbsent(input.name, input.value) != null) skipped++;
            }
            return "Added " + completed.size() + " attempts and " + (inputs.size() - skipped)
                    + " inputs. Skipped " + skipped + " conflicting names.\n" + error;
        }
    }

    record Snapshot(Map<String, History> history, List<Input> inputs) {
        void write(ManagedPracticeWorkspace workspace, Path file) throws IOException {
            var saved = new ArrayList<Saved>();
            long remaining = LIMIT;
            for (var pair : history.entrySet()) {
                var attempt = workspace.read(pair.getKey());
                require(attempt.exerciseId().equals(pair.getValue().exercise));
                var source = readText(attempt.solution(), (int) remaining);
                remaining -= source.getBytes(StandardCharsets.UTF_8).length;
                saved.add(new Saved(pair.getValue(), source));
            }
            var text = JSON.toJson(new Archive(1, saved, inputs));
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (bytes.length > LIMIT) throw new IOException("Backup exceeds 32 MiB.");
            parse(text);
            Files.write(file, bytes, StandardOpenOption.CREATE_NEW);
        }
    }

    static Snapshot snapshot(ManagedPracticeProgress progress) {
        var history = new LinkedHashMap<String, History>();
        progress.getState().attempts.forEach((id, entry) -> history.put(id, History.from(id, entry)));
        var inputs = new ArrayList<Input>();
        progress.getState().inputsByExercise.forEach((exercise, cases) ->
                cases.cases.forEach((name, value) -> inputs.add(new Input(exercise, name, value))));
        return new Snapshot(history, inputs);
    }

    private static String readText(Path path, int limit) throws IOException {
        try (var stream = Files.newInputStream(path)) {
            var bytes = stream.readNBytes(limit + 1);
            if (bytes.length > limit) throw new IOException("Backup exceeds 32 MiB.");
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        }
    }

    static Archive read(Path file) throws IOException {
        return parse(readText(file, LIMIT));
    }

    private static Archive parse(String text) throws IOException {
        try (var reader = new JsonReader(new StringReader(text))) {
            checkRecord(reader, Archive.class);
            require(reader.peek() == JsonToken.END_DOCUMENT);
            var archive = JSON.fromJson(text, Archive.class);
            require(archive.version == 1);
            for (var saved : archive.attempts) saved.history.validate();
            var names = new HashSet<List<String>>();
            for (var input : archive.inputs) {
                ExerciseCatalog.find(input.exercise);
                var normalized = new CustomInputPrompt.NamedInput(input.name, input.value);
                require(normalized.name().equals(input.name) && normalized.value().equals(input.value)
                        && names.add(List.of(input.exercise, input.name)));
            }
            return archive;
        } catch (IllegalArgumentException | IllegalStateException | JsonParseException | DateTimeException failure) {
            throw new IOException("Invalid practice backup: " + failure.getMessage(), failure);
        }
    }

    // Gson normally ignores extra members and coerces scalar types. Check the exact wire shape first.
    private static void checkRecord(JsonReader reader, Class<?> record) throws IOException {
        var fields = new HashMap<String, Class<?>>();
        for (var field : record.getRecordComponents()) fields.put(field.getName(), field.getType());
        reader.beginObject();
        while (reader.hasNext()) {
            String name = reader.nextName();
            var type = fields.remove(name);
            require(type != null);
            if (type == List.class) {
                reader.beginArray();
                while (reader.hasNext()) checkRecord(reader, name.equals("attempts") ? Saved.class : Input.class);
                reader.endArray();
            } else if (type.isRecord()) {
                checkRecord(reader, type);
            } else if (type == String.class) {
                require(reader.peek() == JsonToken.STRING);
                String value = reader.nextString();
                require(value.codePoints().noneMatch(c -> c >= 0xd800 && c <= 0xdfff
                        || c == 0xfffe || c == 0xffff || c < 32 && c != 9 && c != 10 && c != 13));
            } else if (type == boolean.class) {
                require(reader.peek() == JsonToken.BOOLEAN);
                reader.nextBoolean();
            } else {
                require(reader.peek() == JsonToken.NUMBER);
                String number = reader.nextString();
                if (type == int.class) Integer.parseInt(number);
                else Long.parseLong(number);
            }
        }
        reader.endObject();
        require(fields.isEmpty());
    }

    private static void require(boolean condition) throws IOException {
        if (!condition) throw new IOException("Invalid or unsupported practice backup.");
    }
}
