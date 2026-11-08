package com.otto.bot;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.IBinder;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Presence with the app closed: a foreground service (a quiet, fixed notification) keeps listening for the robot's
 * Bluetooth beacon. Android pauses the background scans of ordinary apps to save battery, so a scan handed to the
 * system alone only worked while the app was open on many phones. Each sighting goes to Presence.seen(), as before.
 * The scan comes back by itself when Bluetooth is switched off and on again.
 */
public class PresenceService extends Service {
    static final int NOTE_ID = 5;
    static final String CHANNEL = "presenca";
    ScanCallback scan;
    final ExecutorService pool = Executors.newSingleThreadExecutor();  // seen() may call the robot over Wi-Fi

    final BroadcastReceiver btState = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            int s = i.getIntExtra(BluetoothAdapter.EXTRA_STATE, -1);
            if (s == BluetoothAdapter.STATE_ON) startScan();
            else if (s == BluetoothAdapter.STATE_OFF) scan = null;  // the system dropped it
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        registerReceiver(btState, new IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!Presence.canScan(this) || !Presence.on(this, "watch", false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Ottobot por perto", NotificationManager.IMPORTANCE_MIN);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(this, 3, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Ottobot sabe quando você chega")
                .setContentText("Ouvindo o sinal dele pelo Bluetooth")
                .setContentIntent(open)
                .setOngoing(true)
                .build();
        try {
            startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        } catch (RuntimeException e) {  // not allowed right now (no Bluetooth permission, started from the background)
            stopSelf();
            return START_NOT_STICKY;
        }
        startScan();
        return START_STICKY;  // killed for memory: Android starts it again
    }

    void startScan() {
        BluetoothLeScanner sc = Presence.scanner(this);
        if (sc == null || scan != null) return;
        scan = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                Presence.Beacon b = Presence.parse(r);
                if (b != null) pool.execute(() -> Presence.seen(PresenceService.this, b));
            }
        };
        try {
            sc.startScan(Presence.filters(), new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(), scan);
        } catch (SecurityException e) {
            scan = null;
        }
    }

    @Override
    public void onDestroy() {
        unregisterReceiver(btState);
        BluetoothLeScanner sc = Presence.scanner(this);
        try {
            if (scan != null && sc != null) sc.stopScan(scan);
        } catch (SecurityException ignored) {
        }
        scan = null;
        pool.shutdown();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
