package com.gom.globalonlinemarket;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.Executor;

/**
 * Native Capacitor plugin for device passkey / screen lock authentication
 * (Fingerprint, Face ID / Face Unlock, PIN, Pattern, or Device Password).
 */
@CapacitorPlugin(name = "DevicePasskey")
public class DevicePasskeyPlugin extends Plugin {

    private boolean isDeviceSecure(Context context) {
        if (context == null) return false;
        KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    private boolean hasBiometricsEnrolled(Context context) {
        if (context == null) return false;
        BiometricManager bm = BiometricManager.from(context);
        int res = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.BIOMETRIC_WEAK
        );
        return res == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            JSObject result = new JSObject();
            result.put("available", false);
            result.put("hasBiometrics", false);
            result.put("hasDeviceCredential", false);
            result.put("methodsLabel", "");
            call.resolve(result);
            return;
        }

        boolean hasBiometrics = hasBiometricsEnrolled(context);
        boolean hasDeviceCredential = isDeviceSecure(context);

        boolean available;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager bm = BiometricManager.from(context);
            int status = bm.canAuthenticate(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                            | BiometricManager.Authenticators.BIOMETRIC_WEAK
                            | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            );
            available = (status == BiometricManager.BIOMETRIC_SUCCESS) || hasDeviceCredential;
        } else {
            available = hasBiometrics || hasDeviceCredential;
        }

        String label;
        if (hasBiometrics && hasDeviceCredential) {
            label = "Fingerprint, Face ID, PIN, Pattern, or Password";
        } else if (hasBiometrics) {
            label = "Fingerprint or Face ID";
        } else if (hasDeviceCredential) {
            label = "Device PIN, Pattern, or Password";
        } else {
            label = "No screen lock set";
        }

        JSObject result = new JSObject();
        result.put("available", available);
        result.put("hasBiometrics", hasBiometrics);
        result.put("hasDeviceCredential", hasDeviceCredential);
        result.put("methodsLabel", label);
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        Activity rawActivity = getActivity();
        Context context = getContext();
        if (!(rawActivity instanceof FragmentActivity) || context == null) {
            JSObject result = new JSObject();
            result.put("verified", false);
            result.put("cancelled", false);
            result.put("message", "Device authentication is unavailable right now.");
            call.resolve(result);
            return;
        }

        boolean hasBiometrics = hasBiometricsEnrolled(context);
        boolean hasDeviceCredential = isDeviceSecure(context);
        if (!hasBiometrics && !hasDeviceCredential) {
            JSObject result = new JSObject();
            result.put("verified", false);
            result.put("cancelled", false);
            result.put("message", "Please set up a Fingerprint, Face ID, PIN, Pattern, or Password in your phone security settings first.");
            call.resolve(result);
            return;
        }

        String title = call.getString("title", "Verify it's you");
        String subtitle = call.getString("subtitle", "Use your device fingerprint, Face ID, PIN, or pattern");
        FragmentActivity activity = (FragmentActivity) rawActivity;

        // On Android 7-9 without biometrics, confirm device credential directly via KeyguardManager
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && !hasBiometrics) {
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                @SuppressWarnings("deprecation")
                Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
                if (intent != null) {
                    startActivityForResult(call, intent, "handleDeviceCredentialResult");
                    return;
                }
            }
        }

        activity.runOnUiThread(() -> {
            try {
                Executor executor = ContextCompat.getMainExecutor(activity);
                BiometricPrompt biometricPrompt = new BiometricPrompt(
                        activity,
                        executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult authResult) {
                                JSObject result = new JSObject();
                                result.put("verified", true);
                                result.put("cancelled", false);
                                call.resolve(result);
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                                boolean cancelled =
                                        errorCode == BiometricPrompt.ERROR_USER_CANCELED
                                                || errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                                || errorCode == BiometricPrompt.ERROR_CANCELED;
                                JSObject result = new JSObject();
                                result.put("verified", false);
                                result.put("cancelled", cancelled);
                                result.put("errorCode", errorCode);
                                result.put("message", errString != null ? errString.toString() : "Verification failed.");
                                call.resolve(result);
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // System prompt remains open for retry; do not resolve yet.
                            }
                        }
                );

                BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(title)
                        .setSubtitle(subtitle)
                        .setConfirmationRequired(false);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG
                                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    );
                } else {
                    @SuppressWarnings("deprecation")
                    BiometricPrompt.PromptInfo.Builder ignored = builder.setDeviceCredentialAllowed(true);
                }

                biometricPrompt.authenticate(builder.build());
            } catch (Exception ex) {
                JSObject result = new JSObject();
                result.put("verified", false);
                result.put("cancelled", false);
                result.put("message", ex.getMessage() != null ? ex.getMessage() : "Could not open device verification prompt.");
                call.resolve(result);
            }
        });
    }

    @ActivityCallback
    private void handleDeviceCredentialResult(PluginCall call, ActivityResult activityResult) {
        if (call == null) return;
        boolean verified = activityResult != null && activityResult.getResultCode() == Activity.RESULT_OK;
        JSObject result = new JSObject();
        result.put("verified", verified);
        result.put("cancelled", !verified);
        if (!verified) {
            result.put("message", "Device verification was cancelled.");
        }
        call.resolve(result);
    }
}
