package io.vehiculoiot.usuarios;

import java.text.Normalizer;
import java.util.Locale;

/** Reglas independientes de Android: mismos códigos y umbrales que assist.js. */
final class ControlRules {
    static final int[] VEHICLE = {2, 3, 10, 13};
    static final int[] BUCKET = {11, 12, 1, 4};

    static int direction(float x, float y, boolean bucket) {
        int[] codes = bucket ? BUCKET : VEHICLE;
        return Math.abs(y) >= Math.abs(x) ? codes[y < 0 ? 0 : 1] : codes[x < 0 ? 2 : 3];
    }

    static final class Palm {
        String mode;
        boolean centered;
        int previous;
        int update(String gesture, float x, float y) {
            if (!("Open_Palm".equals(gesture) || "Pointing_Up".equals(gesture))
                    || !Float.isFinite(x) || !Float.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
                reset(); return 0;
            }
            if (!gesture.equals(mode)) { reset(); mode = gesture; }
            boolean bucket = "Pointing_Up".equals(gesture);
            float dx = x * 2 - 1, dy = y * 2 - 1;
            double distance = Math.hypot(dx, dy);
            if (distance <= (bucket ? .22 : .32)) { centered = true; return previous = 0; }
            if (!centered || (previous == 0 && distance <= (bucket ? .32 : .44))) return 0;
            int[] codes = bucket ? BUCKET : VEHICLE;
            int horizontal = codes[dx < 0 ? 2 : 3], vertical = codes[dy < 0 ? 0 : 1];
            if (Math.abs(Math.abs(dx) - Math.abs(dy)) < (bucket ? .14 : .10)
                    && (previous == horizontal || previous == vertical)) return previous;
            return previous = direction(dx, dy, bucket);
        }
        void reset() { mode = null; centered = false; previous = 0; }
    }

    static final class Tilt {
        int previous;
        int update(float xDegrees, float yDegrees, boolean bucket) {
            if (!Float.isFinite(xDegrees) || !Float.isFinite(yDegrees)
                    || Math.abs(xDegrees) > 65 || Math.abs(yDegrees) > 65) return previous = 0;
            float max = Math.max(Math.abs(xDegrees), Math.abs(yDegrees));
            if (max < 7 || (previous == 0 && max < 12)) return previous = 0;
            // Bajar el borde superior avanza o agarra; subirlo retrocede o suelta.
            return previous = direction(xDegrees, -yDegrees, bucket);
        }
        void reset() { previous = 0; }
    }

    static final class Wake {
        long until;
        String accept(String raw, long now) {
            String phrase = Normalizer.normalize(raw, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                    .toLowerCase(Locale.ROOT).replaceAll("^[\\s\\p{P}]+|[\\s\\p{P}]+$", "");
            boolean woke = phrase.matches("^kiwi(?:$|[\\s\\p{P}].*)");
            if (isStop(phrase)) { until = 0; return "para"; }
            if (!woke && now >= until) return null;
            String command = woke ? phrase.substring(4).replaceAll("^[\\s\\p{P}]+", "") : phrase;
            if (command.isEmpty()) { until = now + 7000; return null; }
            until = 0;
            return command;
        }
        static boolean isStop(String phrase) {
            return phrase.matches("(?:para|parar|detente|detener|alto|stop)(?: por favor)?");
        }
    }

    static boolean movement(int code) {
        return code == 1 || code == 2 || code == 3 || code == 4 || code >= 10 && code <= 13;
    }
    static void validateStep(int code, int duration, int pause) {
        if (!movement(code) || duration < 100 || duration > 5000 || pause < 100 || pause > 1000)
            throw new IllegalArgumentException("El plan contiene un movimiento o duración fuera del contrato.");
    }
}
