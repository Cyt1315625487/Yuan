package io.github.cyt1315625487.chouchoule;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.WebChromeClient.FileChooserParams;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.OutputStream;

/**
 * 抽抽乐 Android 版：用系统 WebView 加载打包在 APK 里的页面。
 * 应用没有申请任何权限，页面所需的一切都在 APK 内部；所有数据只写入应用自己的私有目录，
 * 卸载应用时由系统一并删除。
 */
public class MainActivity extends Activity {

    private static final int REQ_CHOOSE_FILE = 1;
    private static final int REQ_SAVE_FILE = 2;
    private static final String START_URL = "file:///android_asset/index.html";

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;
    private byte[] pendingSaveBytes;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setupWebView();
        setContentView(web);
        web.loadUrl(START_URL);
    }

    private void setupWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);              // localStorage / IndexedDB
        s.setAllowFileAccess(false);               // 只允许读取 APK 内部的 assets
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setBlockNetworkLoads(true);              // 页面发起的任何网络请求一律拦截
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100);

        web.addJavascriptInterface(new LocalBridge(), "CclAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 应用内只有一个页面，不允许跳转到其他地址
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                boolean isAsset = "file".equals(uri.getScheme()) && path != null && path.startsWith("/android_asset/");
                if (isAsset) return null;
                // assets 以外的任何资源（包括外部图片链接）都返回空内容
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            /** 页面里的「选择文件」：选配图、导入备份。系统选择器不需要任何存储权限。 */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = callback;
                boolean imageOnly = false;
                for (String type : params.getAcceptTypes()) {
                    if (type != null && type.toLowerCase().startsWith("image/")) imageOnly = true;
                }
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(imageOnly ? "image/*" : "*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_CHOOSE_FILE);
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CHOOSE_FILE && pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(FileChooserParams.parseResult(resultCode, data));
            pendingFileCallback = null;
        } else if (requestCode == REQ_SAVE_FILE) {
            boolean saved = false;
            Uri uri = data == null ? null : data.getData();
            if (resultCode == RESULT_OK && uri != null && pendingSaveBytes != null) {
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(pendingSaveBytes);
                    out.flush();
                    saved = true;
                } catch (Exception ignored) {
                    saved = false;
                }
            }
            pendingSaveBytes = null;
            notifySaveResult(saved);
        }
    }

    private void notifySaveResult(boolean saved) {
        web.evaluateJavascript("window.__cclSaved && window.__cclSaved(" + saved + ")", null);
    }

    /** 安卓返回键：先问页面有没有弹层要关、能不能返回上一级，都没有才退出应用。 */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
                "(function(){ try { return !!(window.__cclBack && window.__cclBack()); } catch (e) { return false; } })()",
                handled -> {
                    if (!"true".equals(handled)) MainActivity.super.onBackPressed();
                });
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** 提供给页面的本地能力，对应页面里的 window.CclAndroid。 */
    public class LocalBridge {

        /** 把页面生成的文件（备份）交给系统“保存到”对话框，由用户决定保存位置。 */
        @JavascriptInterface
        public void saveFile(String name, String mime, String base64) {
            final byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                pendingSaveBytes = bytes;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime == null ? "application/octet-stream" : mime)
                        .putExtra(Intent.EXTRA_TITLE, name == null ? "chouchoule.json" : name);
                try {
                    startActivityForResult(intent, REQ_SAVE_FILE);
                } catch (Exception e) {
                    pendingSaveBytes = null;
                    notifySaveResult(false);
                }
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager manager = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (manager != null) manager.setPrimaryClip(ClipData.newPlainText("text", text));
            });
        }

        /** 页面切换深浅色时，同步系统状态栏和导航栏的颜色与图标明暗。 */
        @JavascriptInterface
        public void setTheme(boolean dark) {
            runOnUiThread(() -> {
                int color = dark ? 0xFF0F1115 : 0xFFF4F5F9;
                View decor = getWindow().getDecorView();
                int flags = decor.getSystemUiVisibility();
                flags = dark ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                             : flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    int lightNav = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    flags = dark ? flags & ~lightNav : flags | lightNav;
                }
                decor.setSystemUiVisibility(flags);
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
            });
        }
    }
}
