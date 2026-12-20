package com.sinigli.supersplat;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;

/**
 * v44 调试日记（真机排障链路，老板 2026-11-02 指定）
 *
 * append(text) → 追加到应用缓存目录 cache/moyutai/debug.log（自带时间戳）
 * read()       → 读回全文（调试弹层展示）
 * clear()      → 清空
 * send()       → SAF CREATE_DOCUMENT 用户挑位置导出（默认 moyutai-debug.log）→ 飞书发回
 * copy()       → 整段日志写进系统剪贴板（老板 2026-12-03：导出 txt 分享不到飞书，
 *                 复制能直接长按粘贴到飞书聊天框）
 *
 * release 版隐藏「🐞 日志」按钮（老板确认的工作流），插件本体保留无害。
 */
@CapacitorPlugin(name = "DebugLog")
public class DebugLogPlugin extends Plugin {

    private static final int REQ_SEND = 4402;
    private PluginCall pendingSend;

    private File logFile(Context ctx) {
        File dir = new File(ctx.getCacheDir(), "moyutai");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "debug.log");
    }

    private static final long MAX_LOG_BYTES = 2L * 1024 * 1024;

    /* 2026-12-03：日志轮转。以前只追加不设上限，连着开几天就能到几十 MB，
     * 真要查问题时全是被冲掉之后剩下的尾巴。超 2MB 搬一份旧的留底。 */
    private void rotateIfNeeded(File f) {
        try {
            if (f.exists() && f.length() > MAX_LOG_BYTES) {
                File old = new File(f.getParentFile(), "debug.1.log");
                if (old.exists()) old.delete();
                f.renameTo(old);
            }
        } catch (Exception ignore) { }
    }

    /* v151 老板 2026-12-20：每次重启清空日志。
     * 实际：app 进程冷启动时删掉上次会话的 debug.log（和 debug.1.log 留底），
     * 让日志窗口只呈现本次会话，复制出去的内容天然贴近当前问题。
     * 安卡种：只在冷启动时清（Activity 旋转/恢复不触发 onRestart→onDestroy 循环），
     * 否则每次切回 app 都丢日志。 */
    private static boolean clearedThisBoot = false;

    private void clearOnBootIfNeeded(Context ctx) {
        if (clearedThisBoot) return;
        clearedThisBoot = true;
        try {
            File f = logFile(ctx);
            File old = new File(f.getParentFile(), "debug.1.log");
            if (old.exists()) old.delete();
            if (f.exists()) f.delete();
        } catch (Exception ignore) { }
    }

    @PluginMethod
    public void append(PluginCall call) {
        String text = call.getString("text", "");
        Context ctx = getContext();
        clearOnBootIfNeeded(ctx);
        rotateIfNeeded(logFile(ctx));
        try (FileOutputStream fos = new FileOutputStream(logFile(ctx), true)) {
            String line = new SimpleDateFormat("MM-dd HH:mm:ss.SSS").format(new Date())
                    + " " + text + "\n";
            fos.write(line.getBytes(StandardCharsets.UTF_8));
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("path", logFile(ctx).getAbsolutePath());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("append failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        try (FileOutputStream fos = new FileOutputStream(logFile(ctx), false)) {
            fos.write(new byte[0]);
            call.resolve();
        } catch (Exception e) {
            call.reject("clear failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        Context ctx = getContext();
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(
                new InputStreamReader(new FileInputStream(logFile(ctx)), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line).append('\n');
            JSObject res = new JSObject();
            res.put("text", sb.toString());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("read failed: " + e.getMessage());
        }
    }

    /* 2026-12-03（老板）：导出 txt 分享不到飞书，复制按钮更直接。
     * 走系统剪贴板，长按即可粘贴到任何输入框。
     * v151 老板 2026-12-20：优先复制日志末尾（最新问题在末尾，开头是上个会话的旧内容）。
     * 实现：整段读出后若超过 LIMIT_BYTES，取末尾 LIMIT_BYTES 字节、保留首个完整行。 */
    private static final int COPY_TAIL_BYTES = 128 * 1024;

    private static String tailKeepingFirstLine(String s) {
        if (s.length() <= COPY_TAIL_BYTES) return s;
        String tail = s.substring(s.length() - COPY_TAIL_BYTES);
        int cut = tail.indexOf('\n');
        if (cut >= 0) tail = tail.substring(cut + 1);
        return tail;
    }

    @PluginMethod
    public void copy(PluginCall call) {
        String text = call.getString("text");
        Context ctx = getContext();
        try {
            StringBuilder sb = new StringBuilder();
            if (text != null && !text.isEmpty()) {
                sb.append(text);
            } else {
                /* 没传就用文件全文，省得 JS 层再读一遍 */
                try (BufferedReader r = new BufferedReader(
                        new InputStreamReader(new FileInputStream(logFile(ctx)), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line).append('\n');
                }
            }
            String payload = tailKeepingFirstLine(sb.toString());
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) { call.reject("剪贴板不可用"); return; }
            cm.setPrimaryClip(ClipData.newPlainText("moyutai-debug", payload));
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("bytes", payload.getBytes(StandardCharsets.UTF_8).length);
            res.put("lines", payload.isEmpty() ? 0 : payload.split("\n", -1).length);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("copy failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void send(PluginCall call) {
        pendingSend = call;
        Activity act = bridge.getActivity();
        Intent it = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        it.addCategory(Intent.CATEGORY_OPENABLE);
        it.setType("text/plain");
        it.putExtra(Intent.EXTRA_TITLE, "moyutai-debug.log");
        try {
            startActivityForResult(call, it, "sendResult");
        } catch (Exception e) {
            pendingSend = null;
            call.reject("no saver: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void sendResult(PluginCall call, ActivityResult result) {
        pendingSend = null;
        if (call == null) return;
        android.content.Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject res = new JSObject();
            res.put("cancelled", true);
            call.resolve(res);
            return;
        }
        Context ctx = getContext();
        Uri dest = data.getData();
        File src = logFile(ctx);
        try (InputStream in = new FileInputStream(src);
             OutputStream os = ctx.getContentResolver().openOutputStream(dest)) {
            if (os == null) throw new IllegalStateException("output stream null");
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            os.flush();
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("bytes", src.length());
            res.put("dest", dest.toString());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("export failed: " + e.getMessage());
        }
    }
}
