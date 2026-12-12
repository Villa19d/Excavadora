package io.vehiculoiot.usuarios;

import android.app.Activity;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.SystemClock;
import android.view.Surface;

final class TiltInput implements SensorEventListener, AutoCloseable {
    interface Listener { void movement(int code, String hint); void error(String message); }
    private final Activity activity;
    private final SensorManager manager;
    private final Handler main;
    private final Listener listener;
    private final ControlRules.Tilt rules = new ControlRules.Tilt();
    private final float[] matrix = new float[9], remapped = new float[9], orientation = new float[3];
    private int calibration, rotation;
    private float centerX, centerY;
    private boolean bucket, closed;
    private long seen;
    private final Runnable watchdog = new Runnable() {
        @Override public void run() {
            if (closed) return;
            if (SystemClock.uptimeMillis() - seen > 400) { listener.error("Se interrumpió el sensor. Reactiva el giroscopio."); return; }
            main.postDelayed(this, 100);
        }
    };

    TiltInput(Activity activity, Handler main, Listener listener) {
        this.activity = activity; this.main = main; this.listener = listener;
        manager = (SensorManager) activity.getSystemService(Activity.SENSOR_SERVICE);
    }
    void start() {
        Sensor sensor = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);
        if (sensor == null && manager != null) sensor = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (sensor == null || !manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME, main)) {
            listener.error("Este dispositivo no ofrece un sensor de orientación compatible."); return;
        }
        rotation = activity.getWindowManager().getDefaultDisplay().getRotation();
        seen = SystemClock.uptimeMillis();
        calibrate(); main.postDelayed(watchdog, 400);
    }
    void calibrate() {
        calibration = 0; centerX = centerY = 0; rules.reset();
        listener.movement(0, "Mantén el teléfono quieto para calibrar…");
    }
    void target(boolean bucket) { this.bucket = bucket; calibrate(); }

    @Override public void onSensorChanged(SensorEvent event) {
        if (closed) return;
        seen = SystemClock.uptimeMillis();
        if (rotation != activity.getWindowManager().getDefaultDisplay().getRotation()) {
            listener.error("Cambió la orientación de pantalla. Reactiva el giroscopio para calibrar."); return;
        }
        SensorManager.getRotationMatrixFromVector(matrix, event.values);
        int x = SensorManager.AXIS_X, y = SensorManager.AXIS_Y;
        if (rotation == Surface.ROTATION_90) { x = SensorManager.AXIS_Y; y = SensorManager.AXIS_MINUS_X; }
        else if (rotation == Surface.ROTATION_180) { x = SensorManager.AXIS_MINUS_X; y = SensorManager.AXIS_MINUS_Y; }
        else if (rotation == Surface.ROTATION_270) { x = SensorManager.AXIS_MINUS_Y; y = SensorManager.AXIS_X; }
        SensorManager.remapCoordinateSystem(matrix, x, y, remapped);
        SensorManager.getOrientation(remapped, orientation);
        float horizontal = (float)Math.toDegrees(orientation[2]);
        float vertical = (float)Math.toDegrees(orientation[1]);
        if (calibration < 20) {
            centerX += horizontal / 20; centerY += vertical / 20;
            if (++calibration == 20) listener.movement(0, "Calibrado · " + (bucket ? "Pala" : "Vehículo") + ". Inclina para mover; centra para detener.");
            return;
        }
        float dx = angle(horizontal - centerX), dy = angle(vertical - centerY);
        listener.movement(rules.update(dx, dy, bucket), (bucket ? "Pala" : "Vehículo") + " · inclina para mover; centra para detener.");
    }
    private float angle(float degrees) { return (degrees + 540) % 360 - 180; }
    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }
    @Override public void close() { closed = true; main.removeCallbacks(watchdog); if (manager != null) manager.unregisterListener(this); }
}
