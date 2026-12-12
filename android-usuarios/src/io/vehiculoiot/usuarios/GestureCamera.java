package io.vehiculoiot.usuarios;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.widget.FrameLayout;
import androidx.activity.ComponentActivity;
import androidx.camera.core.AspectRatio;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.components.containers.Category;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.gesturerecognizer.GestureRecognizer;
import com.google.mediapipe.tasks.vision.gesturerecognizer.GestureRecognizerResult;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Cámara e inferencia locales. Nunca envía imágenes a la API. */
final class GestureCamera implements AutoCloseable {
    interface Listener {
        void movement(int code, String hint);
        void error(String message);
    }
    private final ComponentActivity activity;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ControlRules.Palm palm = new ControlRules.Palm();
    private final PreviewView previewView;
    private final Overlay overlay;
    private ProcessCameraProvider provider;
    private GestureRecognizer recognizer;
    private Preview preview;
    private ImageAnalysis analysis;
    private volatile boolean closed;
    private boolean mirror = true;
    private long lastResult;
    private final Runnable watchdog = new Runnable() {
        @Override public void run() {
            if (closed) return;
            if (SystemClock.uptimeMillis() - lastResult >= 300) {
                palm.reset();
                overlay.points = Collections.emptyList();
                overlay.invalidate();
                listener.movement(0, "Seguimiento en pausa. Vuelve a centrar la mano.");
            }
            main.postDelayed(this, 100);
        }
    };

    GestureCamera(ComponentActivity activity, FrameLayout container, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        previewView = new PreviewView(activity);
        previewView.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        previewView.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        overlay = new Overlay(activity);
        container.removeAllViews();
        container.addView(previewView, new FrameLayout.LayoutParams(-1, -1));
        container.addView(overlay, new FrameLayout.LayoutParams(-1, -1));
    }

    void start() {
        lastResult = SystemClock.uptimeMillis();
        main.post(watchdog);
        worker.execute(() -> {
            try {
                recognizer = GestureRecognizer.createFromOptions(activity,
                        GestureRecognizer.GestureRecognizerOptions.builder()
                                .setBaseOptions(BaseOptions.builder().setModelAssetPath("gesture_recognizer.task").build())
                                .setRunningMode(RunningMode.VIDEO).setNumHands(2)
                                .setMinHandDetectionConfidence(.65f).setMinTrackingConfidence(.65f).build());
                main.post(() -> { if (!closed) bind(); });
            } catch (RuntimeException | LinkageError error) {
                main.post(() -> { if (!closed) listener.error("No se pudo iniciar el reconocimiento de manos."); });
            }
        });
    }

    private void bind() {
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(activity);
        future.addListener(() -> {
            if (closed) return;
            try {
                provider = future.get();
                CameraSelector selector = CameraSelector.DEFAULT_FRONT_CAMERA;
                if (!provider.hasCamera(selector)) { selector = CameraSelector.DEFAULT_BACK_CAMERA; mirror = false; }
                int rotation = activity.getWindowManager().getDefaultDisplay().getRotation();
                preview = new Preview.Builder().setTargetAspectRatio(AspectRatio.RATIO_4_3).setTargetRotation(rotation).build();
                preview.setSurfaceProvider(previewView.getSurfaceProvider());
                analysis = new ImageAnalysis.Builder().setTargetAspectRatio(AspectRatio.RATIO_4_3)
                        .setTargetRotation(rotation).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).build();
                analysis.setAnalyzer(worker, this::analyze);
                provider.bindToLifecycle(activity, selector, preview, analysis);
            } catch (Exception error) { listener.error("No se pudo abrir la cámara. Revisa su permiso y disponibilidad."); }
        }, ContextCompat.getMainExecutor(activity));
    }

    private void analyze(ImageProxy image) {
        Bitmap padded = null, cropped = null, rotated = null;
        MPImage input = null;
        long started = SystemClock.uptimeMillis();
        try {
            if (closed) return;
            ImageProxy.PlaneProxy plane = image.getPlanes()[0];
            if (plane.getPixelStride() != 4) throw new IllegalStateException("Formato de cámara incompatible.");
            int rowBytes = image.getWidth() * 4;
            byte[] rgba = new byte[rowBytes * image.getHeight()];
            java.nio.ByteBuffer buffer = plane.getBuffer().duplicate();
            for (int row = 0; row < image.getHeight(); row++) {
                buffer.position(row * plane.getRowStride());
                buffer.get(rgba,row * rowBytes,rowBytes);
            }
            padded = Bitmap.createBitmap(image.getWidth(),image.getHeight(),Bitmap.Config.ARGB_8888);
            padded.copyPixelsFromBuffer(java.nio.ByteBuffer.wrap(rgba));
            cropped = padded;
            Matrix rotation = new Matrix();
            rotation.postRotate(image.getImageInfo().getRotationDegrees());
            rotated = Bitmap.createBitmap(cropped, 0, 0, cropped.getWidth(), cropped.getHeight(), rotation, true);
            input = new BitmapImageBuilder(rotated).build();
            GestureRecognizerResult result = recognizer.recognizeForVideo(input, started);
            int width = rotated.getWidth(), height = rotated.getHeight();
            main.post(() -> {
                if (closed || SystemClock.uptimeMillis() - started >= 250) return;
                lastResult = SystemClock.uptimeMillis();
                overlay.points = result.landmarks();
                overlay.imageWidth = width; overlay.imageHeight = height;
                overlay.invalidate();
                if (result.landmarks().size() != 1 || result.gestures().isEmpty() || result.gestures().get(0).isEmpty()) {
                    palm.reset(); listener.movement(0, "Muestra una sola mano y céntrala."); return;
                }
                Category gesture = result.gestures().get(0).get(0);
                List<NormalizedLandmark> points = result.landmarks().get(0);
                float x = 0, y = 0;
                for (int i : new int[] {0, 5, 9, 13, 17}) { x += points.get(i).x(); y += points.get(i).y(); }
                x /= 5; y /= 5;
                int code = palm.update(gesture.score() >= .65 ? gesture.categoryName() : null, mirror ? 1 - x : x, y);
                String part = "Pointing_Up".equals(palm.mode) ? "Pala" : "Vehículo";
                listener.movement(code, palm.mode == null ? "Abre la palma o levanta solo el índice."
                        : (palm.centered ? part + " · seguimiento activo" : part + " · centra la mano primero"));
            });
        } catch (RuntimeException error) {
            main.post(() -> { if (!closed) { palm.reset(); listener.movement(0, "Seguimiento en pausa. Centra de nuevo la mano."); } });
        } finally {
            if (input != null) input.close();
            if (rotated != null && rotated != cropped) rotated.recycle();
            if (cropped != null && cropped != padded) cropped.recycle();
            if (padded != null) padded.recycle();
            image.close();
        }
    }

    @Override public void close() {
        if (closed) return;
        closed = true;
        main.removeCallbacks(watchdog);
        if (analysis != null) analysis.clearAnalyzer();
        if (provider != null && preview != null && analysis != null) provider.unbind(preview, analysis);
        worker.execute(() -> { if (recognizer != null) { recognizer.close(); recognizer = null; } });
        worker.shutdown();
    }

    private final class Overlay extends View {
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        List<List<NormalizedLandmark>> points = Collections.emptyList();
        int imageWidth = 1, imageHeight = 1;
        final int[][] connections = {{0,1},{1,2},{2,3},{3,4},{0,5},{5,6},{6,7},{7,8},{5,9},{9,10},{10,11},{11,12},
                {9,13},{13,14},{14,15},{15,16},{13,17},{0,17},{17,18},{18,19},{19,20}};
        Overlay(ComponentActivity context) { super(context); setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO); }
        @Override protected void onDraw(Canvas canvas) {
            float scale = Math.min(getWidth() / (float)imageWidth, getHeight() / (float)imageHeight);
            float width = imageWidth * scale, height = imageHeight * scale;
            float left = (getWidth() - width) / 2, top = (getHeight() - height) / 2;
            paint.setColor(0xff5dffc1); paint.setStrokeWidth(4);
            for (List<NormalizedLandmark> hand : points) {
                for (int[] edge : connections) {
                    NormalizedLandmark a = hand.get(edge[0]), b = hand.get(edge[1]);
                    canvas.drawLine(left + (mirror ? 1-a.x() : a.x())*width, top+a.y()*height,
                            left+(mirror ? 1-b.x() : b.x())*width, top+b.y()*height, paint);
                }
                for (NormalizedLandmark point : hand)
                    canvas.drawCircle(left+(mirror ? 1-point.x() : point.x())*width, top+point.y()*height, 5, paint);
            }
        }
    }
}
