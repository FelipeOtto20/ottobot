package com.otto.bot;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/**
 * Every few hours (with the app closed too) looks at the update server's latest.json and, when there is a newer
 * firmware for the robot or a newer app, posts a notification with the news. Each version is announced once.
 * The server address comes from the page (pref "updUrl"); the robot's version from its last state (pref "robotFw").
 */
public class UpdateJob extends JobService {
    static final int JOB_ID = 42, NOTE_ID = 4;
    static final String CHANNEL = "updates";

    static void schedule(Context c) {
        try {  // optional: a refused job must never keep the app from opening
            JobScheduler js = c.getSystemService(JobScheduler.class);
            if (js.getPendingJob(JOB_ID) != null) return;
            js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, UpdateJob.class))
                    .setPeriodic(6 * 3600000L)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build());
        } catch (RuntimeException ignored) {
        }
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            check(this);
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    static void check(Context c) {
        String base = Presence.str(c, "updUrl", "");
        if (base.isEmpty()) return;
        try {
            int[] status = new int[1];
            JSONObject latest = new JSONObject(Presence.http("GET", base + "/latest.json", null, null, status));
            if (status[0] != 200) return;
            long app = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
            int fw = latest.optInt("fw"), newApp = latest.optInt("app");
            boolean robotNews = fw > Presence.num(c, "robotFw", 0) && Presence.num(c, "robotFw", 0) > 0 && fw > Presence.num(c, "notifiedFw", 0);
            boolean appNews = newApp > app && newApp > Presence.num(c, "notifiedApp", 0);
            if (!robotNews && !appNews) return;
            if (robotNews) Presence.put(c, "notifiedFw", fw);
            if (appNews) Presence.put(c, "notifiedApp", newApp);
            String notes = latest.optString("notes", "");
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Atualizações", NotificationManager.IMPORTANCE_DEFAULT));
            PendingIntent open = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class).putExtra("updates", true)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            nm.notify(NOTE_ID, new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat)
                    .setColor(0xFF4FE3FF)
                    .setContentTitle(robotNews ? "Atualização nova para o Ottobot ⬆️" : "Versão nova do app Ottobot ⬆️")
                    .setContentText(notes.isEmpty() ? "Toque para ver e atualizar" : notes)
                    .setStyle(new Notification.BigTextStyle().bigText(notes.isEmpty() ? "Toque para ver e atualizar" : notes))
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .build());
        } catch (Exception ignored) {  // offline, no server yet: next time
        }
    }
}
