package io.vehiculoiot.usuarios;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

final class NativeVoice implements RecognitionListener, AutoCloseable {
    interface Listener { void command(String phrase); void hint(String message); void error(String message); }
    private final Context context;
    private final Handler main;
    private final Listener listener;
    private final ControlRules.Wake wake = new ControlRules.Wake();
    private SpeechRecognizer recognizer;
    private boolean closed;
    private int failures;
    private final Runnable restart = this::listen;
    NativeVoice(Context context, Handler main, Listener listener) { this.context=context; this.main=main; this.listener=listener; }
    void start() {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) { listener.error("Instala o habilita un servicio de reconocimiento de voz de Android."); return; }
        try {
            recognizer = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
                    ? SpeechRecognizer.createOnDeviceSpeechRecognizer(context) : SpeechRecognizer.createSpeechRecognizer(context);
            recognizer.setRecognitionListener(this);
            listen();
        } catch (RuntimeException error) { listener.error("No se pudo iniciar el servicio de voz de Android."); }
    }
    private void listen() {
        if (closed || recognizer == null) return;
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"es-MX");
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true);
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);
        try { recognizer.startListening(intent); }
        catch (RuntimeException error) { listener.error("No se pudo abrir el micrófono. Reactiva Kiwi."); }
    }
    @Override public void onResults(Bundle results) {
        if (closed) return;
        failures = 0;
        ArrayList<String> phrases = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (phrases != null && !phrases.isEmpty()) {
            String command = wake.accept(phrases.get(0), SystemClock.uptimeMillis());
            if (command != null) listener.command(command);
            else listener.hint(wake.until > SystemClock.uptimeMillis() ? "Kiwi · te escucho…" : "Di «Kiwi» y tu orden. «Kiwi, para» detiene el mando.");
        }
        if (!closed) main.postDelayed(restart,300);
    }
    @Override public void onPartialResults(Bundle results) {
        if (closed) return;
        ArrayList<String> phrases = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (phrases == null || phrases.isEmpty()) return;
        String phrase = phrases.get(0).toLowerCase(java.util.Locale.ROOT).trim();
        if (phrase.matches("(?:kiwi[, ]+)?(?:para|parar|detente|detener|alto|stop)(?: por favor)?[.!]?") ) listener.command("para");
    }
    @Override public void onError(int error) {
        if (closed) return;
        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            main.postDelayed(restart,300); return;
        }
        if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && ++failures < 3) { main.postDelayed(restart,1000); return; }
        listener.error(error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "Kiwi necesita permiso de micrófono."
                : "Se interrumpió el reconocimiento de voz. Revisa el servicio de voz o su conexión y reactiva Kiwi.");
    }
    @Override public void onReadyForSpeech(Bundle params) { if (!closed) listener.hint("Di «Kiwi» y tu orden. «Kiwi, para» detiene el mando."); }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float rmsdB) { }
    @Override public void onBufferReceived(byte[] buffer) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onEvent(int eventType, Bundle params) { }
    @Override public void close() {
        closed=true; main.removeCallbacks(restart);
        if (recognizer != null) { recognizer.cancel(); recognizer.destroy(); recognizer=null; }
    }
}
