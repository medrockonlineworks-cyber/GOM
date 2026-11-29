package com.gom.globalonlinemarket;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * Native Capacitor plugin enabling Android APK push/local notifications
 * with full Android 13+ (API 33+) POST_NOTIFICATIONS runtime permission handling
 * and Android 8+ NotificationChannel support.
 */
@CapacitorPlugin(
        name = "AppNotifications",
        permissions = {
                @Permission(
                        alias = "notifications",
                        strings = { Manifest.permission.POST_NOTIFICATIONS }
                )
        }
)
public class AppNotificationsPlugin extends Plugin {

    static final String DEFAULT_CHANNEL_ID = "gom_alerts";
    static final String DEFAULT_CHANNEL_NAME = "GOM Updates & Alerts";
    static final String DEFAULT_CHANNEL_DESC = "Account activity, announcements, and app update alerts.";
    private static final AtomicInteger NEXT_NOTIFICATION_ID = new AtomicInteger(1000);

    @Override
    public void load() {
        super.load();
        ensureDefaultChannel();
    }

    private void ensureDefaultChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        Context context = getContext();
        if (context == null) {
            return;
        }
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        NotificationChannel existing = manager.getNotificationChannel(DEFAULT_CHANNEL_ID);
        if (existing == null) {
            NotificationChannel channel = new NotificationChannel(
                    DEFAULT_CHANNEL_ID,
                    DEFAULT_CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription(DEFAULT_CHANNEL_DESC);
            channel.enableVibration(true);
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
    }

    private boolean hasRuntimeNotificationPermission() {
        Context context = getContext();
        if (context == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private JSObject buildPermissionResult() {
        Context context = getContext();
        boolean systemEnabled = context != null && NotificationManagerCompat.from(context).areNotificationsEnabled();
        boolean runtimeGranted = hasRuntimeNotificationPermission();
        boolean granted = runtimeGranted && systemEnabled;

        String state;
        if (granted) {
            state = "granted";
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState permState = getPermissionState("notifications");
            if (permState == PermissionState.DENIED) {
                state = "denied";
            } else if (permState == PermissionState.GRANTED && !systemEnabled) {
                state = "denied";
            } else {
                state = "prompt";
            }
        } else {
            state = systemEnabled ? "granted" : "denied";
        }

        JSObject result = new JSObject();
        result.put("granted", granted);
        result.put("state", state);
        result.put("systemEnabled", systemEnabled);
        return result;
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        call.resolve(buildPermissionResult());
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (hasRuntimeNotificationPermission()) {
                call.resolve(buildPermissionResult());
                return;
            }
            requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
        } else {
            call.resolve(buildPermissionResult());
        }
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        ensureDefaultChannel();
        call.resolve(buildPermissionResult());
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Context context = getContext();
            if (context == null) {
                call.reject("Context unavailable.");
                return;
            }
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Unable to open notification settings.");
        }
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable.");
            return;
        }

        if (!hasRuntimeNotificationPermission() || !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            JSObject result = new JSObject();
            result.put("shown", false);
            result.put("reason", "permission_denied");
            call.resolve(result);
            return;
        }

        String title = call.getString("title", "GOM");
        String body = call.getString("body", "");
        String tag = call.getString("tag", null);
        int notificationId = call.getInt("id", NEXT_NOTIFICATION_ID.incrementAndGet());

        if (title == null || title.trim().isEmpty()) {
            title = "GOM";
        }
        if (body == null) {
            body = "";
        }

        try {
            ensureDefaultChannel();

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

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, DEFAULT_CHANNEL_ID)
                    .setSmallIcon(smallIcon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_STATUS)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setContentIntent(contentIntent);

            NotificationManagerCompat manager = NotificationManagerCompat.from(context);
            if (tag != null && !tag.trim().isEmpty()) {
                manager.notify(tag.trim(), notificationId, builder.build());
            } else {
                manager.notify(notificationId, builder.build());
            }

            JSObject result = new JSObject();
            result.put("shown", true);
            result.put("id", notificationId);
            call.resolve(result);
        } catch (SecurityException se) {
            JSObject result = new JSObject();
            result.put("shown", false);
            result.put("reason", "security_exception");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Unable to display notification.");
        }
    }

    @PluginMethod
    public void scheduleNotification(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable.");
            return;
        }

        if (!hasRuntimeNotificationPermission() || !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            JSObject result = new JSObject();
            result.put("scheduled", false);
            result.put("reason", "permission_denied");
            call.resolve(result);
            return;
        }

        String title = call.getString("title", "GOM");
        String body = call.getString("body", "");
        String tag = call.getString("tag", null);
        int notificationId = call.getInt("id", 5501);
        long delayMs = call.getLong("delayMs", 0L);

        if (title == null || title.trim().isEmpty()) {
            title = "GOM";
        }
        if (body == null || body.trim().isEmpty() || delayMs <= 0L) {
            JSObject result = new JSObject();
            result.put("scheduled", false);
            call.resolve(result);
            return;
        }

        try {
            ensureDefaultChannel();

            Intent intent = new Intent(context, ScheduledNotificationReceiver.class);
            intent.putExtra(ScheduledNotificationReceiver.EXTRA_ID, notificationId);
            intent.putExtra(ScheduledNotificationReceiver.EXTRA_TITLE, title);
            intent.putExtra(ScheduledNotificationReceiver.EXTRA_BODY, body);
            if (tag != null && !tag.trim().isEmpty()) {
                intent.putExtra(ScheduledNotificationReceiver.EXTRA_TAG, tag.trim());
            }

            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getBroadcast(
                    context,
                    notificationId,
                    intent,
                    pendingFlags
            );

            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) {
                JSObject result = new JSObject();
                result.put("scheduled", false);
                call.resolve(result);
                return;
            }

            long triggerAtMillis = System.currentTimeMillis() + delayMs;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
            }

            JSObject result = new JSObject();
            result.put("scheduled", true);
            result.put("id", notificationId);
            call.resolve(result);
        } catch (Exception e) {
            JSObject result = new JSObject();
            result.put("scheduled", false);
            call.resolve(result);
        }
    }

    @PluginMethod
    public void cancelScheduledNotification(PluginCall call) {
        Context context = getContext();
        int notificationId = call.getInt("id", 5501);
        if (context != null) {
            try {
                Intent intent = new Intent(context, ScheduledNotificationReceiver.class);
                int pendingFlags = PendingIntent.FLAG_NO_CREATE;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pendingIntent = PendingIntent.getBroadcast(
                        context,
                        notificationId,
                        intent,
                        pendingFlags
                );
                if (pendingIntent != null) {
                    AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
                    if (alarmManager != null) {
                        alarmManager.cancel(pendingIntent);
                    }
                    pendingIntent.cancel();
                }
            } catch (Exception ignored) {
                // Ignore cancel errors
            }
        }
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    @PluginMethod
    public void cancelAllNotifications(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            NotificationManagerCompat.from(context).cancelAll();
        }
        JSObject result = new JSObject();
        result.put("cleared", true);
        call.resolve(result);
    }
}
