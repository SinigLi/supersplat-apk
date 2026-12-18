package com.sinigli.supersplat;

import android.view.View;

import androidx.core.view.OnApplyWindowInsetsListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * v142 键盘高度探针（老板 2026-12-18：输入框被软键盘盖住）
 *
 * 背景：targetSdk=35，Android 15+ 强制 edge-to-edge，windowSoftInputMode=adjustResize
 * 单独不再收缩 WebView；页面侧 visualViewport 在部分 WebView 上也不收缩。
 * 这里把系统真实的 IME 高度（px）交给页面，并监听变化持续推送。
 *
 * ime()      → { height, navBottom } 当前键盘高度（px）与底部导航栏高度
 * watch()    → 注册监听；变化时向 window 派发 keyboardHeight 事件
 * unwatch()  → 移除监听
 *
 * 监听挂在 WebView 上（getBridge().getWebView()）。Capacitor 自带的 edgeToEdge 处理
 * 仅在 android.adjustMarginsForEdgeToEdge != "disable" 时才挂监听，本工程未开启，不冲突；
 * 监听返回原 insets（不消费），系统自身的处理照常。
 */
@CapacitorPlugin(name = "KeyboardInset")
public class KeyboardInsetPlugin extends Plugin {

    private OnApplyWindowInsetsListener listener;

    @PluginMethod
    public void ime(PluginCall call) {
        JSObject res = new JSObject();
        res.put("height", currentIme());
        res.put("navBottom", currentNavBottom());
        call.resolve(res);
    }

    @PluginMethod
    public void watch(PluginCall call) {
        if (listener != null) { call.resolve(); return; }
        final View root = webView();
        if (root == null) { call.reject("no webview"); return; }
        listener = new OnApplyWindowInsetsListener() {
            @Override
            public WindowInsetsCompat onApplyWindowInsets(View v, WindowInsetsCompat insets) {
                int h = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                int nav = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom;
                JSObject res = new JSObject();
                res.put("height", h);
                res.put("navBottom", nav);
                notifyListeners("keyboardHeight", res);
                return insets;   /* 不消费 */
            }
        };
        ViewCompat.setOnApplyWindowInsetsListener(root, listener);
        ViewCompat.requestApplyInsets(root);   /* 立刻取一次当前值 */
        call.resolve();
    }

    @PluginMethod
    public void unwatch(PluginCall call) {
        final View root = webView();
        if (root != null && listener != null) {
            ViewCompat.setOnApplyWindowInsetsListener(root, null);
        }
        listener = null;
        call.resolve();
    }

    private View webView() {
        try {
            return getBridge() == null ? null : getBridge().getWebView();
        } catch (Exception e) {
            return null;
        }
    }

    private int currentIme() {
        View root = webView();
        if (root == null) return 0;
        WindowInsetsCompat wi = ViewCompat.getRootWindowInsets(root);
        return wi == null ? 0 : wi.getInsets(WindowInsetsCompat.Type.ime()).bottom;
    }

    private int currentNavBottom() {
        View root = webView();
        if (root == null) return 0;
        WindowInsetsCompat wi = ViewCompat.getRootWindowInsets(root);
        return wi == null ? 0 : wi.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom;
    }
}
