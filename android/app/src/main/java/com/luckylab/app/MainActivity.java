package com.luckylab.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.util.Log;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String MAP_TILES_HOST = "tiles.openfreemap.org";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int PICK_DRAW_SCREENSHOT = 410;
    private WebView webView;
    private ShakeInput shakeInput;
    private ValueCallback<Uri[]> screenshotCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(247, 248, 246));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets.consumeSystemWindowInsets();
        });
        webView = new WebView(this);
        shakeInput = new ShakeInput(this, webView);
        webView.setBackgroundColor(Color.rgb(247, 248, 246));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        webView.addJavascriptInterface(new NativeActions(), "LuckyLab");
        webView.setWebViewClient(new LocalClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (screenshotCallback != null) screenshotCallback.onReceiveValue(null);
                screenshotCallback = callback;
                Intent picker = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(picker, PICK_DRAW_SCREENSHOT);
                } catch (ActivityNotFoundException error) {
                    screenshotCallback = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "사진을 선택할 앱을 찾을 수 없어요.", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    Log.e("LuckyLab", message.sourceId() + ":" + message.lineNumber() + " " + message.message());
                }
                return true;
            }
        });
        root.addView(webView, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.requestApplyInsets();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        }
        if (state == null || webView.restoreState(state) == null) {
            webView.loadUrl(HOME);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_DRAW_SCREENSHOT || screenshotCallback == null) return;
        ValueCallback<Uri[]> callback = screenshotCallback;
        screenshotCallback = null;
        Uri image = resultCode == RESULT_OK && data != null ? data.getData() : null;
        callback.onReceiveValue(image != null && "content".equals(image.getScheme()) ? new Uri[] {image} : null);
    }

    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("(() => { const dialog = document.querySelector('dialog[open]'); if (dialog) { dialog.close(); return true; } if (document.querySelector('.manual-ready')) { document.querySelector('[data-action=manual-settings]').click(); return true; } if (location.hash && location.hash !== '#draw') { location.hash = 'draw'; return true; } return false; })()", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        webView.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    protected void onPause() {
        shakeInput.setForeground(false);
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        shakeInput.setForeground(true);
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (screenshotCallback != null) {
            screenshotCallback.onReceiveValue(null);
            screenshotCallback = null;
        }
        shakeInput.setRequested(false);
        webView.removeJavascriptInterface("LuckyLab");
        webView.destroy();
        super.onDestroy();
    }

    private final class NativeActions {
        @JavascriptInterface
        public void setShakeEnabled(boolean enabled) {
            runOnUiThread(() -> {
                if (!isDestroyed()) shakeInput.setRequested(enabled);
            });
        }

        @JavascriptInterface
        public void copyNumbers(String value) {
            if (value == null || value.length() > 200 || !value.matches("[0-9, ]+")) return;
            runOnUiThread(() -> {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                clipboard.setPrimaryClip(ClipData.newPlainText("Lucky Lab", value));
            });
        }

        @JavascriptInterface
        public void openNaverMap(String query) {
            if (query == null || query.trim().isEmpty() || query.length() > 400) return;
            runOnUiThread(() -> {
                Uri appUri = new Uri.Builder().scheme("nmap").authority("search")
                        .appendQueryParameter("query", query).appendQueryParameter("appname", getPackageName()).build();
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, appUri).setPackage("com.nhn.android.nmap"));
                } catch (ActivityNotFoundException error) {
                    Uri webUri = new Uri.Builder().scheme("https").authority("map.naver.com")
                            .appendPath("p").appendPath("search").appendPath(query).build();
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, webUri));
                    } catch (ActivityNotFoundException unavailable) {
                        Toast.makeText(MainActivity.this, "네이버지도를 열 수 없어요.", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void haptic() {
            runOnUiThread(() -> webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP));
        }
    }

    private final class LocalClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String resource = uri.getPath();
            if (!"https".equals(uri.getScheme()) || uri.getPort() != -1 || resource == null || resource.contains("..") || resource.contains("\\") || !"GET".equals(request.getMethod())) return emptyResponse();
            if (!request.isForMainFrame() && MAP_TILES_HOST.equals(uri.getHost()) && isMapAsset(resource)) return null;
            if (!HOST.equals(uri.getHost())) return emptyResponse();
            if ("/".equals(resource)) resource = "/index.html";
            String mime = resource.endsWith(".js") ? "text/javascript" : resource.endsWith(".css") ? "text/css" : resource.endsWith(".json") ? "application/json" : resource.endsWith(".svg") ? "image/svg+xml" : resource.endsWith(".gz") ? "application/gzip" : resource.endsWith(".wasm") ? "application/wasm" : "text/html";
            try {
                return new WebResourceResponse(mime, "UTF-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open("www" + resource));
            } catch (IOException error) {
                return emptyResponse();
            }
        }

        private boolean isMapAsset(String path) {
            return "/styles/liberty".equals(path) || "/planet".equals(path) || path.startsWith("/planet/")
                || path.startsWith("/fonts/") || path.startsWith("/sprites/") || path.startsWith("/natural_earth/");
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1) return false;
            if (request.isForMainFrame() && request.hasGesture() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (android.content.ActivityNotFoundException error) {
                    Toast.makeText(MainActivity.this, "링크를 열 수 있는 브라우저가 없어요.", Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        }

        private WebResourceResponse emptyResponse() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
