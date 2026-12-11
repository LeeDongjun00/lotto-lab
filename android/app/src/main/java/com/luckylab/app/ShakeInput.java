package com.luckylab.app;

import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Surface;
import android.webkit.WebView;

final class ShakeInput implements SensorEventListener {
    private final Activity activity;
    private final WebView view;
    private final SensorManager manager;
    private final Sensor sensor;
    private final float[] gravity = new float[3];
    private boolean requested, foreground, listening;
    private long lastSample;

    ShakeInput(Activity activity, WebView view) {
        this.activity = activity;
        this.view = view;
        manager = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
        Sensor accelerometer = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        sensor = accelerometer != null ? accelerometer : manager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
    }

    void setRequested(boolean enabled) {
        requested = enabled;
        update();
    }

    void setForeground(boolean active) {
        foreground = active;
        update();
    }

    private void update() {
        boolean needed = foreground && requested && sensor != null;
        if (needed == listening) return;
        lastSample = 0;
        if (needed) {
            listening = manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME);
        } else {
            manager.unregisterListener(this);
            listening = false;
        }
    }

    @Override public void onSensorChanged(SensorEvent event) {
        if (!listening) return;
        if (lastSample == 0) {
            System.arraycopy(event.values, 0, gravity, 0, 3);
            lastSample = event.timestamp;
            return;
        }
        float dt = (event.timestamp - lastSample) * 1e-9f;
        if (dt < .025f) return;
        lastSample = event.timestamp;
        float x = event.values[0], y = event.values[1], z = event.values[2];
        if (sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
            float blend = dt / (.28f + dt);
            for (int i = 0; i < 3; i++) gravity[i] += blend * (event.values[i] - gravity[i]);
            x -= gravity[0]; y -= gravity[1]; z -= gravity[2];
        }
        if (x*x + y*y + z*z < 1.21f) return;
        float sx = x, sy = y;
        switch (activity.getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90: sx = -y; sy = x; break;
            case Surface.ROTATION_180: sx = -x; sy = -y; break;
            case Surface.ROTATION_270: sx = y; sy = -x; break;
            default: break;
        }
        view.evaluateJavascript("window.onLuckyLabMotion?.(" + sx + "," + sy + "," + z + "," + dt + ")", null);
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}
}
