package com.otto.bot;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * Presence: the system listens for the robot's Bluetooth beacon for us (a scan handed to Android with a
 * PendingIntent keeps running with the app closed and the screen off). Each sighting lands in seen():
 * a strong signal after a while away means you just came into the room, so the robot gets a "hello"; while you
 * stay, a "near" ping every minute (questions, reminders, medals and countdowns wait for you to be there to read);
 * a needy robot (low love) becomes a notification.
 *
 * Beacon = manufacturer data, company 0xFFFF: 'O','T','B', IPv4 on the home Wi-Fi (0.0.0.0 if none), love 0-100, mode,
 * then (newer firmware) hw 1 OLED / 2 480 and his id (2 bytes, the end of his Wi-Fi MAC).
 * Settings live in one SharedPreferences file as strings, shared with the page (Android.get / Android.set).
 */
public class Presence extends BroadcastReceiver {
    static final int COMPANY = 0xFFFF;
    static final int MODE_SLEEPING = 6;  // the sketch's Mode enum
    static final String ACTION = "com.otto.bot.SCAN", CHANNEL = "ottobot";

    static class Beacon {
        int rssi, love, mode, hw;
        String ip, id = "";

        String json() {
            return "{\"rssi\":" + rssi + ",\"love\":" + love + ",\"mode\":" + mode + ",\"hw\":" + hw + ",\"ip\":\"" + ip + "\",\"id\":\"" + id + "\"}";
        }
    }

    // ---------- settings ----------

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("ottobot", Context.MODE_PRIVATE);
    }

    static String str(Context c, String key, String def) {
        return prefs(c).getString(key, def);
    }

    static long num(Context c, String key, long def) {
        try {
            return Long.parseLong(prefs(c).getString(key, ""));
        } catch (NumberFormatException e) {
            return def;
        }
    }

    static void put(Context c, String key, Object value) {
        if (value == null) prefs(c).edit().remove(key).apply();
        else prefs(c).edit().putString(key, String.valueOf(value)).apply();
    }

    static boolean on(Context c, String key, boolean def) {
        return "1".equals(str(c, key, def ? "1" : "0"));
    }

    // ---------- scanning ----------

    static List<ScanFilter> filters() {
        byte[] magic = {'O', 'T', 'B'}, mask = {-1, -1, -1};
        return Collections.singletonList(new ScanFilter.Builder().setManufacturerData(COMPANY, magic, mask).build());
    }

    static BluetoothLeScanner scanner(Context c) {
        BluetoothManager m = c.getSystemService(BluetoothManager.class);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        return a == null || !a.isEnabled() ? null : a.getBluetoothLeScanner();
    }

    static boolean canScan(Context c) {
        return c.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
    }

    static PendingIntent pending(Context c) {
        Intent i = new Intent(c, Presence.class).setAction(ACTION);
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
    }

    /** Presence with the app closed: the foreground service (PresenceService). The scan handed to the system that
     *  older versions used is cleared here (many phones paused it with the app closed). */
    static void start(Context c) {
        stopSystemScan(c);
        if (!canScan(c)) return;
        try {
            c.startForegroundService(new Intent(c, PresenceService.class));
        } catch (RuntimeException ignored) {  // not allowed from the background right now: the app starts it when opened
        }
    }

    static void stop(Context c) {
        stopSystemScan(c);
        c.stopService(new Intent(c, PresenceService.class));
    }

    static void stopSystemScan(Context c) {
        BluetoothLeScanner s = scanner(c);
        if (s == null || !canScan(c)) return;
        try {
            s.stopScan(pending(c));
        } catch (SecurityException ignored) {
        }
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            if (on(c, "watch", false)) start(c);
            return;
        }
        if (!ACTION.equals(action)) return;
        List<ScanResult> results = Build.VERSION.SDK_INT >= 33
                ? intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT, ScanResult.class)
                : intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT);
        if (results == null) return;
        PendingResult pr = goAsync();  // seen() may call the robot over Wi-Fi
        new Thread(() -> {
            for (ScanResult r : results) {
                Beacon b = parse(r);
                if (b != null) seen(c, b);
            }
            pr.finish();
        }).start();
    }

    static Beacon parse(ScanResult r) {
        ScanRecord rec = r.getScanRecord();
        byte[] d = rec == null ? null : rec.getManufacturerSpecificData(COMPANY);
        if (d == null || d.length < 9 || d[0] != 'O' || d[1] != 'T' || d[2] != 'B') return null;
        Beacon b = new Beacon();
        b.rssi = r.getRssi();
        b.ip = (d[3] & 255) == 0 ? "" : (d[3] & 255) + "." + (d[4] & 255) + "." + (d[5] & 255) + "." + (d[6] & 255);
        b.love = d[7] & 255;
        b.mode = d[8] & 255;
        b.hw = d.length > 9 && d[9] == 2 ? 2 : 1;
        if (d.length > 11) b.id = String.format("%02X%02X", d[10] & 255, d[11] & 255);
        return b;
    }

    /** One sighting, from the background scan or the app's live scan. Off the main thread: it may call the robot. */
    static synchronized void seen(Context c, Beacon b) {
        // the page keeps the chosen robot in rid (his id), rhw (1 OLED, 2 480), ip and rtwin (another one with his screen)
        String rid = str(c, "rid", ""), expectedIp = str(c, "ip", "");
        if (!rid.isEmpty() && !b.id.isEmpty()) {
            if (!rid.equals(b.id)) return;
        } else {
            if (("2".equals(str(c, "rhw", "1")) ? 2 : 1) != b.hw) return;
            boolean twin = "1".equals(str(c, "rtwin", "0"));
            if (twin && (b.ip.isEmpty() || !expectedIp.isEmpty() && !expectedIp.equals(b.ip))) return;  // two of a kind: the home IP
        }
        long now = System.currentTimeMillis();
        // a little smoothing, so one loud packet through an open door is not "in the room"
        long rssi = now - num(c, "seenAt", 0) < 30000 ? (num(c, "rssi", b.rssi) * 2 + b.rssi) / 3 : b.rssi;
        SharedPreferences.Editor e = prefs(c).edit()
                .putString("rssi", "" + rssi).putString("seenAt", "" + now)
                .putString("love", "" + b.love).putString("mode", "" + b.mode);
        if (!b.ip.isEmpty()) e.putString("ip", b.ip);
        e.apply();
        if (!on(c, "watch", false)) return;

        boolean inRoom = rssi >= num(c, "near", -70);
        if (inRoom) {
            if (now - num(c, "nearPing", 0) > 60000) {  // "you are here": what he has to show you waits for this
                put(c, "nearPing", now);
                tellRobot(c, b, "what=near");
            }
            long inAt = num(c, "inAt", 0);
            put(c, "inAt", now);
            if (now - inAt > num(c, "awayMin", 10) * 60000) arrived(c, b, inAt == 0 ? 0 : now - inAt);
            maybeJoke(c, b);
        }
        if (b.love < 30 && b.mode != MODE_SLEEPING && on(c, "notify", true) && now - num(c, "needyAt", 0) > 3 * 3600000L) {
            put(c, "needyAt", now);
            notify(c, 2, "O Ottobot está carente 🥺",
                    b.love < 10 ? "Ele está chorando de saudade. Faz um carinho nele?" : "Segura a cabecinha dele um pouco ou vem conversar.");
        }
    }

    /** You came into the room: note it in the history and tell the robot (hello = fanfare, laughing, sparkles). */
    static void arrived(Context c, Beacon b, long awayMs) {
        try {
            JSONArray h = new JSONArray(str(c, "history", "[]"));
            h.put(new JSONObject().put("t", System.currentTimeMillis()).put("away", awayMs).put("rssi", b.rssi));
            while (h.length() > 30) h.remove(0);
            put(c, "history", h);
        } catch (JSONException ignored) {
        }
        if (on(c, "hello", true)) tellRobot(c, b, "what=act&a=hello");
    }

    /**
     * Three jokes a day at random times between 10:00 and 22:00, each told the first time you are in the room
     * (and he is awake) after its time. Times are drawn when the day changes; a missed one waits for you that day.
     */
    static void maybeJoke(Context c, Beacon b) {
        if (!on(c, "jokes", true) || b.mode != 0) return;
        Calendar cal = Calendar.getInstance();
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        String today = String.format(Locale.US, "%tF", cal);
        if (!today.equals(str(c, "jokeDay", ""))) {
            cal.set(Calendar.HOUR_OF_DAY, 10);
            cal.set(Calendar.MINUTE, 0);
            long from = cal.getTimeInMillis();
            StringBuilder times = new StringBuilder();
            for (int i = 0; i < 3; i++) times.append(i > 0 ? "," : "").append(from + (long) (Math.random() * 12 * 3600000L));
            put(c, "jokeDay", today);
            put(c, "jokeTimes", times);
        }
        if (hour < 10 || hour >= 22) return;
        long now = System.currentTimeMillis();
        List<String> left = new ArrayList<>(Arrays.asList(str(c, "jokeTimes", "").split(",")));
        for (String t : left) {
            if (t.isEmpty() || Long.parseLong(t) > now) continue;
            left.remove(t);  // one joke per sighting; the next due one waits for a later one
            put(c, "jokeTimes", String.join(",", left));
            tellRobot(c, b, "what=act&a=joke");
            return;
        }
    }

    /** Same, with the IP his beacon showed last */
    static void tellRobot(Context c, String body) {
        Beacon b = new Beacon();
        b.ip = str(c, "ip", "");
        tellRobot(c, b, body);
    }

    /** POST /api/do to the robot: the IP from his beacon, then the manual address, then his own Wi-Fi. */
    static void tellRobot(Context c, Beacon b, String body) {
        sendRobot(c, b, "/api/do", body);
    }

    static boolean sendRobot(Context c, String endpoint, String body) {
        Beacon b = new Beacon();
        b.ip = str(c, "ip", "");
        return sendRobot(c, b, endpoint, body);
    }

    static boolean sendRobot(Context c, Beacon b, String endpoint, String body) {
        JSONObject form = new JSONObject();
        try {
            form.put("Content-Type", "application/x-www-form-urlencoded");
        } catch (JSONException ignored) {
        }
        int[] status = new int[1];
        String[] hosts = {b.ip, str(c, "manual", ""), str(c, "ip", ""), "192.168.4.1"};
        for (String host : hosts) {
            if (host == null || host.isEmpty()) continue;
            try {
                http("POST", base(host) + endpoint, form, body, status);
                if (status[0] == 200) return true;
            } catch (IOException | IllegalArgumentException ignored) {
            }
        }
        return false;
    }

    static String base(String host) {
        String h = host.trim().replaceAll("/+$", "");
        return h.startsWith("http") ? h : "http://" + h;
    }

    // ---------- helpers ----------

    static void notify(Context c, int id, String title, String text) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Ottobot", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(id, new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF4FE3FF)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }

    /** Plain HTTP for the robot and the AI. status[0] gets the HTTP code; the body (or error body) is returned. */
    static String http(String method, String url, JSONObject headers, String body, int[] status) throws IOException {
        HttpURLConnection con = (HttpURLConnection) URI.create(url).toURL().openConnection();
        con.setConnectTimeout(3000);
        con.setReadTimeout(40000);
        con.setRequestMethod(method);
        if (headers != null) {
            for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
                String k = it.next();
                con.setRequestProperty(k, headers.optString(k));
            }
        }
        if (body != null && !body.isEmpty()) {
            con.setDoOutput(true);
            try (OutputStream out = con.getOutputStream()) {
                out.write(body.getBytes(StandardCharsets.UTF_8));
            }
        }
        try {
            status[0] = con.getResponseCode();
            InputStream in = status[0] < 400 ? con.getInputStream() : con.getErrorStream();
            if (in == null) return "";
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            for (int n; (n = in.read(chunk)) > 0; ) buf.write(chunk, 0, n);
            return buf.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }
}
