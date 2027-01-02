package fr.edm28.stock.kiosk;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String SITE_URL = "https://edm28.fr/admin?source=garage-stock-kiosk";
    private static final String EXIT_PIN = "28410";
    private static final int HOTSPOT_TAPS_REQUIRED = 7;

    private final Handler handler = new Handler();
    private WebView webView;
    private int hotspotTaps;
    private long firstHotspotTap;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enterImmersiveMode();

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        configureWebView();
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        TextView maintenanceHotspot = new TextView(this);
        maintenanceHotspot.setBackgroundColor(Color.TRANSPARENT);
        maintenanceHotspot.setOnClickListener(view -> registerHotspotTap());
        FrameLayout.LayoutParams hotspotParams = new FrameLayout.LayoutParams(64, 64);
        hotspotParams.gravity = Gravity.TOP | Gravity.START;
        root.addView(maintenanceHotspot, hotspotParams);

        setContentView(root);
        webView.loadUrl(SITE_URL);
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setBackgroundColor(Color.WHITE);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !isAllowedUrl(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request != null && !isAllowedUrl(request.getUrl().toString());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                focusStockPage();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    Toast.makeText(MainActivity.this,
                            "Connexion EDM28 indisponible",
                            Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    private boolean isAllowedUrl(String url) {
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            return "edm28.fr".equalsIgnoreCase(host)
                    || "www.edm28.fr".equalsIgnoreCase(host);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void focusStockPage() {
        handler.postDelayed(() -> {
            if (webView == null) {
                return;
            }

            String script = "(function(){"
                    + "var b=document.querySelector('[data-page=\\\"stock\\\"]');"
                    + "if(b){b.click();"
                    + "var i=document.getElementById('stockScanInput');"
                    + "if(i){i.focus();}"
                    + "return 'stock';}"
                    + "return 'waiting';"
                    + "})()";

            webView.evaluateJavascript(script, value -> {
                if (value == null || !value.contains("stock")) {
                    handler.postDelayed(this::focusStockPage, 1500);
                }
            });
        }, 1200);
    }

    private void registerHotspotTap() {
        long now = System.currentTimeMillis();
        if (now - firstHotspotTap > 3500) {
            firstHotspotTap = now;
            hotspotTaps = 0;
        }

        hotspotTaps++;
        if (hotspotTaps >= HOTSPOT_TAPS_REQUIRED) {
            hotspotTaps = 0;
            showExitDialog();
        }
    }

    private void showExitDialog() {
        final EditText input = new EditText(this);
        input.setInputType(2);
        input.setHint("Code de maintenance");

        new AlertDialog.Builder(this)
                .setTitle("Quitter le mode kiosque")
                .setView(input)
                .setNegativeButton("Annuler", null)
                .setPositiveButton("Valider", (dialog, which) -> {
                    if (EXIT_PIN.equals(input.getText().toString().trim())) {
                        stopKioskAndLeave();
                    } else {
                        Toast.makeText(this, "Code incorrect", Toast.LENGTH_SHORT).show();
                    }
                })
                .show();
    }

    private void stopKioskAndLeave() {
        try {
            stopLockTask();
        } catch (Exception ignored) {
        }
        moveTaskToBack(true);
    }

    private void enterImmersiveMode() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        );
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();

        DevicePolicyManager manager =
                (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        ComponentName admin = new ComponentName(this, KioskDeviceAdminReceiver.class);

        try {
            if (manager != null && manager.isDeviceOwnerApp(getPackageName())) {
                manager.setLockTaskPackages(admin, new String[]{getPackageName()});
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    manager.setLockTaskFeatures(admin, 0);
                }
                startLockTask();
            }
        } catch (SecurityException ignored) {
            Toast.makeText(this,
                    "Mode kiosque non autorisé",
                    Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }
}
