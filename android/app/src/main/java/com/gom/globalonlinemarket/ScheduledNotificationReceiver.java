package com.gom.globalonlinemarket;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * BroadcastReceiver triggered by AlarmManager to deliver scheduled notifications
 * (such as the 5-minute order cooldown completion alert) even when the app is backgrounded.
 */
public class ScheduledNotificationReceiver extends BroadcastReceiver {

    public static final String EXTRA_ID = "notification_id";
    public static final String EXTRA_TITLE = "notification_title";
    public static final String EXTRA_BODY = "notification_body";
    public static final String EXTRA_TAG = "notification_tag";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) {
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        NotificationManagerCompat managerCompat = NotificationManagerCompat.from(context);
        if (!managerCompat.areNotificationsEnabled()) {
            return;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String tag = intent.getStringExtra(EXTRA_TAG);
        int notificationId = intent.getIntExtra(EXTRA_ID, 5501);

        if (title == null || title.trim().isEmpty()) {
            title = "GOM";
        }
        if (body == null || body.trim().isEmpty()) {
            return;
        }

        ensureChannel(context);

        try {
            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentIntent = PendingIntent.getActivity(
                    context,
                    notificationId,
                    launchIntent,
                    pendingFlags
            );

            int smallIcon = context.getApplicationInfo().icon;
            if (smallIcon == 0) {
                smallIcon = android.R.drawable.ic_dialog_info;
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(
                    context,
                    AppNotificationsPlugin.DEFAULT_CHANNEL_ID
            )
                    .setSmallIcon(smallIcon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setContentIntent(contentIntent);

            if (tag != null && !tag.trim().isEmpty()) {
                managerCompat.notify(tag.trim(), notificationId, builder.build());
            } else {
                managerCompat.notify(notificationId, builder.build());
            }
        } catch (SecurityException ignored) {
            // Permission revoked before alarm fired
        }
    }

    private void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        if (manager.getNotificationChannel(AppNotificationsPlugin.DEFAULT_CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(
                    AppNotificationsPlugin.DEFAULT_CHANNEL_ID,
                    AppNotificationsPlugin.DEFAULT_CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription(AppNotificationsPlugin.DEFAULT_CHANNEL_DESC);
            channel.enableVibration(true);
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
    }
}
