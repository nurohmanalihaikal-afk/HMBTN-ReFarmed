package org.hmbtn.refarmed;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/** Authenticated client for the prototype realtime protocol (protocol version 1). */
public final class HMBTNNetwork {
    public interface Listener {
        void onConnected();
        void onMessage(String message);
        void onFailure(String reason);
        void onClosed();
    }

    private final OkHttpClient client = new OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicLong inputSequence = new AtomicLong();
    private WebSocket socket;
    private Listener listener;

    public synchronized void connect(String url, String sessionToken,
                                     String zoneId, String displayName,
                                     Listener callback) {
        disconnect();
        if (url == null || !url.startsWith("wss://") ||
            sessionToken == null || sessionToken.isEmpty() ||
            zoneId == null || zoneId.isEmpty()) {
            throw new IllegalArgumentException("WSS URL, session token, and zone are required");
        }
        listener = callback;
        inputSequence.set(0);
        Request request = new Request.Builder().url(url).build();
        socket = client.newWebSocket(request, new WebSocketListener() {
            @Override public void onOpen(WebSocket webSocket, Response response) {
                JSONObject join = new JSONObject();
                try {
                    join.put("protocol", 1);
                    join.put("type", "join");
                    join.put("sessionToken", sessionToken);
                    join.put("zoneId", zoneId);
                    join.put("name", displayName == null ? "Farmer" : displayName);
                } catch (Exception ignored) { return; }
                webSocket.send(join.toString());
            }

            @Override public void onMessage(WebSocket webSocket, String text) {
                try {
                    JSONObject event = new JSONObject(text);
                    if ("joined".equals(event.optString("type"))) postConnected();
                } catch (Exception ignored) { }
                postMessage(text);
            }

            @Override public void onFailure(WebSocket webSocket, Throwable error, Response response) {
                postFailure(error == null ? "WebSocket failure" : error.getMessage());
            }

            @Override public void onClosed(WebSocket webSocket, int code, String reason) {
                postClosed();
            }
        });
    }

    public synchronized boolean sendMove(int x, int y, String direction) {
        if (socket == null) return false;
        JSONObject message = new JSONObject();
        try {
            message.put("protocol", 1);
            message.put("type", "move");
            message.put("inputSequence", inputSequence.incrementAndGet());
            message.put("x", x);
            message.put("y", y);
            message.put("direction", direction);
        } catch (Exception ignored) { return false; }
        return socket.send(message.toString());
    }

    public synchronized boolean sendChat(String text) {
        if (socket == null || text == null || text.trim().isEmpty()) return false;
        JSONObject message = new JSONObject();
        try {
            message.put("protocol", 1);
            message.put("type", "chat");
            message.put("text", text.trim());
        } catch (Exception ignored) { return false; }
        return socket.send(message.toString());
    }

    public synchronized void disconnect() {
        if (socket != null) {
            socket.close(1000, "Client disconnect");
            socket = null;
        }
    }

    private void postConnected() {
        main.post(() -> { Listener l = listener; if (l != null) l.onConnected(); });
    }
    private void postMessage(String message) {
        main.post(() -> { Listener l = listener; if (l != null) l.onMessage(message); });
    }
    private void postFailure(String reason) {
        main.post(() -> { Listener l = listener; if (l != null) l.onFailure(reason); });
    }
    private void postClosed() {
        main.post(() -> { Listener l = listener; if (l != null) l.onClosed(); });
    }
}
