package com.gom.globalonlinemarket;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(AppNotificationsPlugin.class);
        registerPlugin(DevicePasskeyPlugin.class);
        super.onCreate(savedInstanceState);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            // Block native Android WebView long-press "Download image" / "Save image" menu
            webView.setOnLongClickListener(v -> {
                WebView.HitTestResult hit = webView.getHitTestResult();
                if (hit != null) {
                    int type = hit.getType();
                    if (type == WebView.HitTestResult.IMAGE_TYPE
                            || type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE) {
                        return true;
                    }
                }
                return false;
            });

            // Block WebView-initiated image downloads (in-app APK updates use native AppUpdaterPlugin)
            webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                String lowerUrl = url != null ? url.toLowerCase() : "";
                String lowerMime = mimetype != null ? mimetype.toLowerCase() : "";
                boolean isImageDownload =
                        lowerMime.startsWith("image/")
                                || lowerUrl.startsWith("data:image/")
                                || lowerUrl.startsWith("blob:")
                                || lowerUrl.matches(".*\\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)(\\?.*|#.*)?$");
                if (isImageDownload) {
                    // Silently block image downloads
                    return;
                }
            });
        }
    }
}
