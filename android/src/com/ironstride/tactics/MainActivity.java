package com.ironstride.tactics;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.FilterInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

// Full-screen WebView that serves the game from assets/www under a private https
// origin, so ES modules, fetch() and localStorage behave exactly as on the web.
public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidplatform.net";
  private static final String START = "https://" + HOST + "/index.html";
  private WebView web;
  private PermissionRequest pendingCamera;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) {
      WindowManager.LayoutParams lp = getWindow().getAttributes();
      lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      getWindow().setAttributes(lp);
    }
    web = new WebView(this);
    web.setBackgroundColor(0xff05060d);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
        return serve(req);
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
        Uri u = req.getUrl();
        if (HOST.equals(u.getHost())) return false;
        // credits links and the like open in the phone's browser
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onPermissionRequest(final PermissionRequest req) {
        runOnUiThread(new Runnable() { public void run() { handlePermission(req); } });
      }
    });
    setContentView(web);
    immersive();
    if (state != null) web.restoreState(state);
    else web.loadUrl(START);
  }

  private WebResourceResponse serve(WebResourceRequest req) {
    Uri u = req.getUrl();
    if (u == null || !HOST.equals(u.getHost())) return null;
    String path = u.getPath();
    if (path == null || path.isEmpty() || path.equals("/")) path = "/index.html";
    Map<String, String> headers = new HashMap<>();
    headers.put("Access-Control-Allow-Origin", "*");
    headers.put("Cache-Control", "no-cache");
    try {
      InputStream in = getAssets().open("www" + path);
      String mime = mime(path);
      // Songs stream: the media player asks for byte ranges as it plays and seeks, and
      // gives up part-way through if it gets the whole file back instead.
      if (mime.startsWith("audio/") || mime.startsWith("video/")) { in.close(); return media(req, "www" + path, mime, headers); }
      boolean text = mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript") || mime.contains("svg");
      WebResourceResponse res = new WebResourceResponse(mime, text ? "utf-8" : null, in);
      res.setResponseHeaders(headers);
      return res;
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, null);
    }
  }

  private final Map<String, Long> sizes = new HashMap<>();

  private long assetSize(String asset) throws IOException {
    Long known = sizes.get(asset);
    if (known != null) return known;
    long len;
    try (AssetFileDescriptor fd = getAssets().openFd(asset)) { len = fd.getLength(); }
    catch (IOException compressed) {
      len = 0;
      try (InputStream in = getAssets().open(asset)) { byte[] b = new byte[65536]; int r; while ((r = in.read(b)) > 0) len += r; }
    }
    sizes.put(asset, len);
    return len;
  }

  private WebResourceResponse media(WebResourceRequest req, String asset, String mime, Map<String, String> headers) throws IOException {
    long total = assetSize(asset);
    headers.put("Accept-Ranges", "bytes");
    String range = null;
    for (Map.Entry<String, String> h : req.getRequestHeaders().entrySet()) if ("range".equalsIgnoreCase(h.getKey())) range = h.getValue();
    long start = 0, end = total - 1;
    boolean partial = false;
    if (range != null && range.startsWith("bytes=")) {
      try {
        String[] se = range.substring(6).split(",")[0].trim().split("-", -1);
        if (se[0].isEmpty()) { start = Math.max(0, total - Long.parseLong(se[1])); }
        else { start = Long.parseLong(se[0]); if (se.length > 1 && !se[1].isEmpty()) end = Math.min(end, Long.parseLong(se[1])); }
        partial = true;
      } catch (NumberFormatException ignored) { start = 0; end = total - 1; }
    }
    if (start > end || start >= total) {
      headers.put("Content-Range", "bytes */" + total);
      return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", headers, null);
    }
    InputStream in = getAssets().open(asset);
    long skip = start;
    while (skip > 0) { long n = in.skip(skip); if (n <= 0) { if (in.read() < 0) break; n = 1; } skip -= n; }
    long len = end - start + 1;
    headers.put("Content-Length", String.valueOf(len));
    if (partial) headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
    return new WebResourceResponse(mime, null, partial ? 206 : 200, partial ? "Partial Content" : "OK", headers, new Bounded(in, len));
  }

  // an asset stream cut off after a set number of bytes (the requested range)
  private static final class Bounded extends FilterInputStream {
    private long left;
    Bounded(InputStream in, long n) { super(in); left = n; }
    @Override public int read() throws IOException { if (left <= 0) return -1; int b = super.read(); if (b >= 0) left--; return b; }
    @Override public int read(byte[] b, int off, int len) throws IOException {
      if (left <= 0) return -1;
      int n = super.read(b, off, (int) Math.min(len, left));
      if (n > 0) left -= n;
      return n;
    }
    @Override public int available() throws IOException { return (int) Math.min(super.available(), left); }
  }

  private static String mime(String path) {
    String p = path.toLowerCase();
    int dot = p.lastIndexOf('.');
    String ext = dot >= 0 ? p.substring(dot + 1) : "";
    switch (ext) {
      case "html": return "text/html";
      case "js": case "mjs": return "text/javascript";
      case "css": return "text/css";
      case "json": return "application/json";
      case "webmanifest": return "application/manifest+json";
      case "svg": return "image/svg+xml";
      case "png": return "image/png";
      case "jpg": case "jpeg": return "image/jpeg";
      case "webp": return "image/webp";
      case "gif": return "image/gif";
      case "glb": return "model/gltf-binary";
      case "gltf": return "model/gltf+json";
      case "bin": return "application/octet-stream";
      case "mp3": return "audio/mpeg";
      case "ogg": return "audio/ogg";
      case "wav": return "audio/wav";
      case "m4a": return "audio/mp4";
      case "woff2": return "font/woff2";
      case "woff": return "font/woff";
      case "ttf": return "font/ttf";
      case "hdr": return "application/octet-stream";
      case "wasm": return "application/wasm";
      default: return "application/octet-stream";
    }
  }

  // camera for scanning multiplayer QR codes, only for the game's own page
  private void handlePermission(PermissionRequest req) {
    boolean ours = req.getOrigin() != null && HOST.equals(req.getOrigin().getHost());
    boolean camera = false;
    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) camera = true;
    if (!ours || !camera) { req.deny(); return; }
    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      req.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
      return;
    }
    pendingCamera = req;
    requestPermissions(new String[] { Manifest.permission.CAMERA }, 1);
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
    if (pendingCamera == null) return;
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingCamera.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
    else pendingCamera.deny();
    pendingCamera = null;
  }

  // Back closes the top popup or goes back a screen; with nothing to close it leaves the app running
  @Override
  public void onBackPressed() {
    String js = "(function(){var b=document.querySelector('.olayer [data-o=\"close\"]')||document.querySelector('#screens [data-go=\"cancel\"]')||document.querySelector('#screens [data-go=\"back\"]');if(b&&!b.disabled){b.click();return 'y';}return 'n';})()";
    web.evaluateJavascript(js, new ValueCallback<String>() {
      public void onReceiveValue(String v) { if (!"\"y\"".equals(v)) moveTaskToBack(true); }
    });
  }

  private void immersive() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
      | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
      | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
  }

  @Override
  public void onWindowFocusChanged(boolean focus) {
    super.onWindowFocusChanged(focus);
    if (focus) immersive();
  }

  @Override
  protected void onPause() {
    web.evaluateJavascript("window.__appPause&&window.__appPause(true)", null);
    web.onPause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
    web.evaluateJavascript("window.__appPause&&window.__appPause(false)", null);
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  @Override
  protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }
}
