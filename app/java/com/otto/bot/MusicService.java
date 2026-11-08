package com.otto.bot;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.IBinder;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;

/**
 * Music mode: while music plays on the phone (any app: AudioManager.isMusicActive), the microphone hears it and the
 * robot gets 16 band levels + a beat flag ~20 times a second over UDP (port 4210): he dances and shows the spectrum.
 * No screen capture and no notification access (Play Protect blocks sideloaded apps that ask for it in Brazil).
 * The microphone is only open while music plays. Packet: 'O','T','M', 16 levels 0-255, flags (bit 0 = beat), loudness 0-255.
 * Levels and loudness are measured against the loudest of the last minute or so: turning the volume down (or a quiet
 * part of the song) shows as smaller bars and calmer eyes, instead of being scaled back up within a second.
 */
public class MusicService extends Service {
    static final int PORT = 4210, NOTE_ID = 3, RATE = 44100, N = 1024;
    static final String CHANNEL = "musica", STOP = "stop";
    volatile boolean running;
    // What the app shows on the Música button: really running (not a saved flag, which an update could leave stuck
    // on "on"), hearing music right now, packets sent to the robot
    static volatile boolean active, hearing;
    static volatile int sent;
    Thread worker;
    DatagramSocket sock;
    InetAddress robot;
    long robotAt, lastBeat;
    float bassAvg, ceiling = -60, loudTop = -60;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Ottobot dançando", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, MusicService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Ottobot dança com sua música 🎶")
                .setContentText("Toque uma música no alto-falante")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "Parar", stop).build())
                .setOngoing(true)
                .build();
        startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        active = true;
        sent = 0;
        if (worker == null) {
            running = true;
            worker = new Thread(this::listen, "music");
            worker.start();
        }
        return START_NOT_STICKY;
    }

    /** Opens the microphone only while the music plays; ~46 ms per packet */
    void listen() {
        short[] pcm = new short[N];
        float[] re = new float[N], im = new float[N];
        AudioRecord rec = null;
        int block = 0;
        while (running) {
            boolean on;
            try {
                on = getSystemService(AudioManager.class).isMusicActive();
                hearing = on;
            } catch (Exception e) {
                on = false;
            }
            if (!on) {
                if (rec != null) {
                    rec.stop();
                    rec.release();
                    rec = null;
                }
                sleep(400);
                continue;
            }
            try {
                if (rec == null) {
                    int buf = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), N * 4);
                    rec = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf);
                    rec.startRecording();
                }
                if (rec.read(pcm, 0, N) < N || ++block % 2 != 0) continue;
                for (int i = 0; i < N; i++) {
                    re[i] = pcm[i] / 32768f * (0.5f - 0.5f * (float) Math.cos(2 * Math.PI * i / (N - 1)));  // Hann window
                    im[i] = 0;
                }
                fft(re, im);
                send(levels(re, im, System.currentTimeMillis()));
                sent++;
            } catch (SecurityException | IllegalStateException e) {  // no microphone right now: try again in a bit
                Presence.put(this, "musicErr", e.getClass().getSimpleName());
                if (rec != null) rec.release();
                rec = null;
                sleep(2000);
            } catch (Exception e) {
                robot = null;  // the robot moved: look for him again
            }
        }
        if (rec != null) {
            try {
                rec.stop();
            } catch (Exception ignored) {
            }
            rec.release();
        }
    }

    static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }

    /** 16 log-spaced bands from 60 Hz to 12 kHz (40 dB window under the loudest recent band), beat, loudness */
    byte[] levels(float[] re, float[] im, long now) {
        float binHz = (float) RATE / N, top = -200, bass = 0, power = 0;
        for (int k = 1; k < N / 2; k++) power += re[k] * re[k] + im[k] * im[k];
        float loud = (float) (10 * Math.log10(power / N / N + 1e-12));
        float[] db = new float[16];
        for (int b = 0; b < 16; b++) {
            int from = Math.max(1, (int) (60 * Math.pow(200, b / 16.0) / binHz));
            int to = Math.max(from + 1, Math.min(N / 2, (int) (60 * Math.pow(200, (b + 1) / 16.0) / binHz)));
            float peak = 0;
            for (int k = from; k < to; k++) peak = Math.max(peak, (float) Math.hypot(re[k], im[k]));
            db[b] = (float) (20 * Math.log10(peak / N + 1e-9));
            top = Math.max(top, db[b]);
            if (b < 3) bass += peak / 3;
        }
        // Up at once when louder, down only ~0.6 dB/s: the volume and the quiet parts stay visible
        ceiling = Math.max(top, Math.max(ceiling - 0.03f, -70));
        loudTop = Math.max(loud, Math.max(loudTop - 0.03f, -70));
        byte[] p = new byte[21];
        p[0] = 'O';
        p[1] = 'T';
        p[2] = 'M';
        for (int b = 0; b < 16; b++) p[3 + b] = (byte) Math.max(0, Math.min(255, (db[b] - ceiling + 40) * 255 / 40));
        if (bass > bassAvg * 1.4f && bass > 0.5f && now - lastBeat > 250) {  // a kick: the bass jumps above its average
            p[19] = 1;
            lastBeat = now;
        }
        bassAvg = bassAvg * 0.9f + bass * 0.1f;
        p[20] = (byte) Math.max(0, Math.min(255, (loud - loudTop + 30) * 255 / 30));  // 30 dB under the loudest = silent
        return p;
    }

    /** In-place radix-2 FFT (n = power of two) */
    static void fft(float[] re, float[] im) {
        int n = re.length;
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                float t = re[i]; re[i] = re[j]; re[j] = t;
                t = im[i]; im[i] = im[j]; im[j] = t;
            }
        }
        for (int len = 2; len <= n; len <<= 1) {
            double a = -2 * Math.PI / len;
            float wr = (float) Math.cos(a), wi = (float) Math.sin(a);
            for (int i = 0; i < n; i += len) {
                float cr = 1, ci = 0;
                for (int k = 0; k < len / 2; k++) {
                    int u = i + k, v = u + len / 2;
                    float tr = re[v] * cr - im[v] * ci, ti = re[v] * ci + im[v] * cr;
                    re[v] = re[u] - tr; im[v] = im[u] - ti;
                    re[u] += tr; im[u] += ti;
                    float nr = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr;
                    cr = nr;
                }
            }
        }
    }

    void send(byte[] p) throws Exception {
        long now = System.currentTimeMillis();
        if (robot == null || now - robotAt > 10000) {  // where is he: the manual address, his beacon's IP, his own Wi-Fi
            String host = Presence.str(this, "manual", "");
            if (host.isEmpty()) host = Presence.str(this, "ip", "");
            if (host.isEmpty()) host = "192.168.4.1";
            robot = InetAddress.getByName(host.replaceAll("^https?://", "").replaceAll("[/:].*$", ""));
            robotAt = now;
        }
        if (sock == null) sock = new DatagramSocket();
        sock.send(new DatagramPacket(p, p.length, robot, PORT));
    }

    @Override
    public void onDestroy() {
        active = hearing = false;
        running = false;
        if (worker != null) {
            try {
                worker.join(800);
            } catch (InterruptedException ignored) {
            }
            worker = null;
        }
        if (sock != null) sock.close();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
