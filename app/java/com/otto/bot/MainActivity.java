package com.otto.bot;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The whole UI is assets/index.html in a WebView. This activity only adds what a page cannot do,
 * through the "Android" bridge: Bluetooth (live beacon + background presence), notifications permission,
 * voice typing, settings storage, and HTTP without CORS (robot API and the AI).
 * Answers go back to the page as calls to window functions (onBeacon, onHeard, onPerms, __http).
 */
public class MainActivity extends Activity {
    static final int REQ_PERMS = 1, REQ_SPEECH = 2, REQ_AUDIO = 3, REQ_FIRMWARE = 4;
    String firmwareTo, firmwarePass;  // the robot to send a picked .bin to, and his Wi-Fi password (it guards updates)
    WebView web;
    ScanCallback live;
    String insets = "{\"top\":24,\"bottom\":0,\"ime\":0}";
    final ExecutorService pool = Executors.newCachedThreadPool();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        w.setDecorFitsSystemWindows(false);  // draw behind the bars; the page pads itself with insets
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0A0E17);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setOnApplyWindowInsetsListener((v, in) -> {
            Insets bars = in.getInsets(WindowInsets.Type.systemBars()), ime = in.getInsets(WindowInsets.Type.ime());
            float d = getResources().getDisplayMetrics().density;
            insets = "{\"top\":" + bars.top / d + ",\"bottom\":" + bars.bottom / d + ",\"ime\":" + ime.bottom / d + "}";
            js("window.setInsets&&setInsets(" + insets + ")");
            return in;
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        UpdateJob.schedule(this);
        if (getIntent().getBooleanExtra("updates", false)) web.postDelayed(() -> js("window.openUpdates&&openUpdates()"), 1500);
    }

    @Override
    protected void onNewIntent(Intent intent) {  // tapped the update notification with the app open
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("updates", false)) js("window.openUpdates&&openUpdates()");
    }

    void js(String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Presence.on(this, "watch", false)) Presence.start(this);
        js("window.onResumeApp&&onResumeApp()");
    }

    @Override
    protected void onPause() {
        super.onPause();
        stopLive();
    }

    @Override
    protected void onDestroy() {
        pool.shutdown();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        js("window.goBack&&goBack()");  // the page goes back to the home tab, or calls Android.exit()
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_AUDIO) {
            if (granted(Manifest.permission.RECORD_AUDIO)) startMusic();
            else js("window.onMusic&&onMusic(false,'audio')");
            return;
        }
        if (Presence.canScan(this) && !"0".equals(Presence.str(this, "watch", ""))) {  // first grant switches presence on
            Presence.put(this, "watch", 1);
            Presence.start(this);
        }
        js("onPerms(" + perms() + ")");
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == REQ_FIRMWARE) {  // a .bin picked by hand: copy it and send it to the robot
            if (result != RESULT_OK || data == null || data.getData() == null) return;
            Uri uri = data.getData();
            pool.execute(() -> {
                try {
                    File f = new File(getCacheDir(), "ottobot.bin");
                    try (InputStream in = getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(f)) {
                        byte[] b = new byte[16384];
                        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                    }
                    js("onFlash('send',0)");
                    int st = upload(firmwareTo + "/api/update?pass=" + URLEncoder.encode(firmwarePass, "UTF-8"), f,
                            pct -> js("onFlash('send'," + pct + ")"));
                    js("onFlash('" + (st == 200 ? "ok" : "err") + "','HTTP " + st + "')");
                } catch (Exception e) {
                    js("onFlash('err'," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                }
            });
            return;
        }
        if (code != REQ_SPEECH) return;
        ArrayList<String> said = data == null ? null : data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        js("onHeard(" + (said == null || said.isEmpty() ? "null" : JSONObject.quote(said.get(0))) + ")");
    }

    String perms() {
        BluetoothManager bm = getSystemService(BluetoothManager.class);
        boolean btOn = bm != null && bm.getAdapter() != null && bm.getAdapter().isEnabled();
        boolean notify = Build.VERSION.SDK_INT < 33 || granted(Manifest.permission.POST_NOTIFICATIONS);
        boolean battery = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        return "{\"scan\":" + Presence.canScan(this) + ",\"notify\":" + notify + ",\"btOn\":" + btOn + ",\"battery\":" + battery + "}";
    }

    void startMusic() {
        startForegroundService(new Intent(this, MusicService.class));
    }

    /** How far a transfer got, 0-100 (called only when the number changes) */
    interface Progress { void at(int pct); }

    static class Counter {
        final long total;
        final Progress p;
        long done;
        int last = -1;
        Counter(long total, Progress p) { this.total = total; this.p = p; }
        void add(int n) {
            done += n;
            int pct = total > 0 ? (int) (done * 100 / total) : -1;
            if (p != null && pct >= 0 && pct != last) p.at(last = pct);
        }
    }

    static void download(String url, File to, Progress p) throws IOException {
        HttpURLConnection c = (HttpURLConnection) URI.create(url).toURL().openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("servidor respondeu " + c.getResponseCode());
            Counter k = new Counter(c.getContentLengthLong(), p);
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(to)) {
                byte[] b = new byte[16384];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    k.add(n);
                }
            }
        } finally {
            c.disconnect();
        }
    }

    /** multipart/form-data POST of one file (what the robot's /api/update reads); returns the HTTP status */
    static int upload(String url, File f, Progress p) throws IOException {
        String boundary = "----ottobot" + System.currentTimeMillis();
        byte[] head = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"firmware\"; filename=\"ottobot.bin\"\r\n"
                + "Content-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        byte[] tail = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
        HttpURLConnection c = (HttpURLConnection) URI.create(url).toURL().openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(90000);
        c.setDoOutput(true);
        c.setRequestMethod("POST");
        c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
        c.setFixedLengthStreamingMode(head.length + f.length() + tail.length);
        try {
            Counter k = new Counter(f.length(), p);
            try (OutputStream out = c.getOutputStream(); InputStream in = new FileInputStream(f)) {
                out.write(head);
                byte[] b = new byte[8192];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);  // the robot writes it to flash as it comes: this is his progress too
                    k.add(n);
                }
                out.write(tail);
            }
            return c.getResponseCode();
        } finally {
            c.disconnect();
        }
    }

    boolean granted(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    /** Fast scan while the app is open: feeds the radar and the "in the room" chip. */
    void startLive() {
        BluetoothLeScanner sc = Presence.scanner(this);
        if (sc == null || live != null || !Presence.canScan(this)) return;
        live = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                Presence.Beacon b = Presence.parse(r);
                if (b == null) return;
                pool.execute(() -> Presence.seen(MainActivity.this, b));
                js("window.onBeacon&&onBeacon(" + b.json() + ")");
            }
        };
        try {
            sc.startScan(Presence.filters(), new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), live);
        } catch (SecurityException e) {
            live = null;
        }
    }

    void stopLive() {
        BluetoothLeScanner sc = Presence.scanner(this);
        try {
            if (live != null && sc != null) sc.stopScan(live);
        } catch (SecurityException ignored) {
        }
        live = null;
    }

    class Bridge {
        @JavascriptInterface
        public String get(String key) {
            return Presence.str(MainActivity.this, key, null);
        }

        @JavascriptInterface
        public void set(String key, String value) {
            Presence.put(MainActivity.this, key, value);
        }

        @JavascriptInterface
        public String insets() {
            return insets;
        }

        @JavascriptInterface
        public int version() {
            try {
                return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
            } catch (PackageManager.NameNotFoundException e) {
                return 0;
            }
        }

        @JavascriptInterface
        public String perms() {
            return MainActivity.this.perms();
        }

        /** Free the app from battery saving, so presence keeps working with the app closed (asks the user) */
        @JavascriptInterface
        public void askBattery() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (ActivityNotFoundException e) {
                    startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                }
            });
        }

        /** Bluetooth + notifications permission; with Bluetooth off, opens its settings instead. */
        @JavascriptInterface
        public void askPerms() {
            runOnUiThread(() -> {
                List<String> need = new ArrayList<>();
                if (!Presence.canScan(MainActivity.this)) need.add(Manifest.permission.BLUETOOTH_SCAN);
                if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS))
                    need.add(Manifest.permission.POST_NOTIFICATIONS);
                if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), REQ_PERMS);
                else if (Presence.scanner(MainActivity.this) == null) startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
                else js("onPerms(" + MainActivity.this.perms() + ")");
            });
        }

        /** Background presence on/off (keeps running with the app closed, restarts after a reboot). */
        @JavascriptInterface
        public void watch(boolean on) {
            Presence.put(MainActivity.this, "watch", on ? 1 : 0);
            if (on) Presence.start(MainActivity.this);
            else Presence.stop(MainActivity.this);
        }

        @JavascriptInterface
        public void live(boolean on) {
            runOnUiThread(() -> {
                if (on) startLive();
                else stopLive();
            });
        }

        /** Voice typing (Google's recognizer); the text comes back in onHeard(text or null). */
        @JavascriptInterface
        public void listen() {
            runOnUiThread(() -> {
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
                        .putExtra(RecognizerIntent.EXTRA_PROMPT, "Fale com o Ottobot");
                try {
                    startActivityForResult(i, REQ_SPEECH);
                } catch (ActivityNotFoundException e) {
                    js("onHeard(null)");
                }
            });
        }

        /** Music mode on/off. Asks for the microphone the first time. */
        @JavascriptInterface
        public void music(boolean on) {
            runOnUiThread(() -> {
                if (!on) {
                    stopService(new Intent(MainActivity.this, MusicService.class));
                    return;
                }
                if (granted(Manifest.permission.RECORD_AUDIO)) startMusic();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
            });
        }

        /** Update from the update server: downloads the firmware and sends it to the robot (/api/update, with his
         *  Wi-Fi password). Progress: onFlash(stage, detail) with stage down / send (detail = percent) / ok / err. */
        @JavascriptInterface
        public void flash(String binUrl, String robotBase, String pass) {
            pool.execute(() -> {
                try {
                    js("onFlash('down',0)");
                    File f = new File(getCacheDir(), "ottobot.bin");
                    download(binUrl, f, pct -> js("onFlash('down'," + pct + ")"));
                    js("onFlash('send',0)");
                    int code = upload(robotBase + "/api/update?pass=" + URLEncoder.encode(pass, "UTF-8"), f,
                            pct -> js("onFlash('send'," + pct + ")"));
                    js("onFlash('" + (code == 200 ? "ok" : "err") + "','HTTP " + code + "')");
                } catch (Exception e) {
                    js("onFlash('err'," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                }
            });
        }

        /** Pick a firmware file (.bin) on the phone and send it to the robot */
        @JavascriptInterface
        public void pickFirmware(String robotBase, String pass) {
            firmwareTo = robotBase;
            firmwarePass = pass;
            runOnUiThread(() -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*"), REQ_FIRMWARE));
        }

        @JavascriptInterface
        public String musicError() {
            return Presence.str(MainActivity.this, "musicErr", "");
        }

        @JavascriptInterface
        public boolean musicOn() {
            return MusicService.active;
        }

        /** {on, hearing, sent}: for the Música button */
        @JavascriptInterface
        public String musicStatus() {
            return "{\"on\":" + MusicService.active + ",\"hearing\":" + MusicService.hearing + ",\"sent\":" + MusicService.sent + "}";
        }

        @JavascriptInterface
        public void open(String url) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (ActivityNotFoundException ignored) {
                }
            });
        }

        /** The game controle turns the screen sideways while it is open (the user's choice), then back */
        @JavascriptInterface
        public void landscape(boolean on) {
            runOnUiThread(() -> setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(() -> moveTaskToBack(true));
        }

        /** HTTP in the background; answers with __http(id, status, body). Status 0 = no connection. */
        @JavascriptInterface
        public void http(String id, String method, String url, String headers, String body) {
            pool.execute(() -> {
                int[] status = new int[1];
                String out;
                try {
                    out = Presence.http(method, url, new JSONObject(headers), body, status);
                } catch (Exception e) {
                    status[0] = 0;
                    out = e.getClass().getSimpleName() + ": " + e.getMessage();
                }
                js("__http(" + JSONObject.quote(id) + "," + status[0] + "," + JSONObject.quote(out) + ")");
            });
        }
    }
}
