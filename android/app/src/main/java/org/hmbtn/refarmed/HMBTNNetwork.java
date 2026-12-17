package org.hmbtn.refarmed;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;
import org.json.JSONArray;

import java.util.concurrent.ConcurrentHashMap;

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
    private final ConcurrentHashMap<String, JSONObject> visiblePlayers = new ConcurrentHashMap<>();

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
        visiblePlayers.clear();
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
                    updateVisiblePlayers(event);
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

    private void updateVisiblePlayers(JSONObject event) {
        String type = event.optString("type");
        if ("joined".equals(type)) {
            visiblePlayers.clear();
            JSONArray players = event.optJSONArray("players");
            if (players != null) for (int i = 0; i < players.length(); i++) {
                JSONObject player = players.optJSONObject(i);
                if (player != null) putVisiblePlayer(player);
            }
        } else if ("player_joined".equals(type) || "player_entered".equals(type)) {
            JSONArray players = event.optJSONArray("players");
            if (players != null) for (int i = 0; i < players.length(); i++) {
                JSONObject player = players.optJSONObject(i);
                if (player != null) putVisiblePlayer(player);
            }
            JSONObject player = event.optJSONObject("player");
            if (player != null) putVisiblePlayer(player);
        } else if ("player_moved".equals(type)) {
            JSONObject player = event.optJSONObject("player");
            if (player != null) putVisiblePlayer(player);
        } else if ("player_left".equals(type)) {
            String playerId = event.optString("playerId", "");
            if (!playerId.isEmpty()) visiblePlayers.remove(playerId);
        }
    }

    private void putVisiblePlayer(JSONObject player) {
        String id = player.optString("id", "");
        if (!id.isEmpty()) visiblePlayers.put(id, new JSONObject(player.toString()));
    }

    /** Snapshot of currently visible remote farmers; safe to read from the UI thread. */
    public JSONArray getVisiblePlayers() {
        JSONArray snapshot = new JSONArray();
        for (JSONObject player : visiblePlayers.values()) snapshot.put(new JSONObject(player.toString()));
        return snapshot;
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
