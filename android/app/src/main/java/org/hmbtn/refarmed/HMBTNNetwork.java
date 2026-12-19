package org.hmbtn.refarmed;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;
import org.json.JSONArray;

import java.util.concurrent.ConcurrentHashMap;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

import java.util.concurrent.TimeUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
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
    private String reconnectUrl, reconnectToken, reconnectZone, reconnectName;
    private boolean reconnectEnabled;
    private int reconnectAttempt;
    private final Runnable reconnectTask = () -> {
        synchronized (HMBTNNetwork.this) {
            if (reconnectEnabled && socket == null) openSocket();
        }
    };
    private volatile String localPlayerId = "";
    private volatile JSONObject sharedWorldClock;
    private final ConcurrentHashMap<String, JSONObject> visiblePlayers = new ConcurrentHashMap<>();

    public synchronized void connect(String url, String sessionToken,
                                     String zoneId, String displayName,
                                     Listener callback) {
        disconnect();
        if (url == null || !url.startsWith("wss://") || sessionToken == null ||
            sessionToken.isEmpty() || zoneId == null || zoneId.isEmpty()) {
            throw new IllegalArgumentException("WSS URL, session token, and zone are required");
        }
        reconnectUrl = url;
        reconnectToken = sessionToken;
        reconnectZone = zoneId;
        reconnectName = displayName == null ? "Farmer" : displayName;
        listener = callback;
        reconnectEnabled = true;
        reconnectAttempt = 0;
        inputSequence.set(0);
        visiblePlayers.clear();
        sharedWorldClock = null;
        localPlayerId = "";
        openSocket();
    }

    private synchronized void openSocket() {
        if (!reconnectEnabled || socket != null) return;
        Request request = new Request.Builder().url(reconnectUrl).build();
        socket = client.newWebSocket(request, new WebSocketListener() {
            @Override public void onOpen(WebSocket webSocket, Response response) {
                JSONObject join = new JSONObject();
                try {
                    join.put("protocol", 1);
                    join.put("type", "join");
                    join.put("sessionToken", reconnectToken);
                    join.put("zoneId", reconnectZone);
                    join.put("name", reconnectName);
                } catch (Exception ignored) { return; }
                webSocket.send(join.toString());
            }
            @Override public void onMessage(WebSocket webSocket, String text) {
                try {
                    JSONObject event = new JSONObject(text);
                    updateVisiblePlayers(event);
                    if ("owner_kicked".equals(event.optString("type"))) {
                        synchronized (HMBTNNetwork.this) {
                            reconnectEnabled = false;
                            main.removeCallbacks(reconnectTask);
                        }
                    }
                    if ("joined".equals(event.optString("type"))) {
                        synchronized (HMBTNNetwork.this) { reconnectAttempt = 0; }
                        postConnected();
                    }
                } catch (Exception ignored) { }
                postMessage(text);
            }
            @Override public void onFailure(WebSocket webSocket, Throwable error, Response response) {
                synchronized (HMBTNNetwork.this) {
                    if (socket == webSocket) socket = null;
                    scheduleReconnect();
                }
                postFailure(error == null ? "WebSocket failure" : error.getMessage());
            }
            @Override public void onClosed(WebSocket webSocket, int code, String reason) {
                synchronized (HMBTNNetwork.this) {
                    if (socket == webSocket) socket = null;
                    scheduleReconnect();
                }
                postClosed();
            }
        });
    }

    private synchronized void scheduleReconnect() {
        if (!reconnectEnabled) return;
        main.removeCallbacks(reconnectTask);
        long delay = Math.min(15000L, 1500L << Math.min(reconnectAttempt, 3));
        reconnectAttempt++;
        main.postDelayed(reconnectTask, delay);
    }

        private void updateVisiblePlayers(JSONObject event) {
        String type = event.optString("type");
        if ("joined".equals(type)) {
            visiblePlayers.clear();
            localPlayerId = event.optString("playerId", "");
            JSONObject clock = event.optJSONObject("worldClock");
            sharedWorldClock = copyJsonObject(clock);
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
        } else if ("player_cosmetics".equals(type)) {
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
        if (!id.isEmpty() && !id.equals(localPlayerId)) visiblePlayers.put(id, player);
    }

    /** Latest authoritative world-calendar snapshot from the successful zone join, or null. */
    public JSONObject getSharedWorldClock() {
        JSONObject snapshot = sharedWorldClock;
        return copyJsonObject(snapshot);
    }

    private static JSONObject copyJsonObject(JSONObject source) {
        if (source == null) return null;
        try { return new JSONObject(source.toString()); }
        catch (org.json.JSONException ignored) { return null; }
    }

    /** Snapshot of currently visible remote farmers; safe to read from the UI thread. */
    public JSONArray getVisiblePlayers() {
        JSONArray snapshot = new JSONArray();
        for (JSONObject player : visiblePlayers.values()) snapshot.put(player);
        return snapshot;
    }

    /**
     * Little-endian native snapshot: u16 count, then 68-byte records:
     * id[36], name[20], x[i32], z[i32], direction[u8], reserved[3].
     */
    public byte[] getVisiblePlayersBinary(int localX, int localZ) {
        // Render the nearest farmers first so the native 16-avatar draw budget does not
        // depend on ConcurrentHashMap iteration order when a busy zone has >16 players.
        List<JSONObject> ordered = new ArrayList<>(visiblePlayers.values());
        Collections.sort(ordered, new Comparator<JSONObject>() {
            @Override public int compare(JSONObject a, JSONObject b) {
                long adx = (long)a.optInt("x", 0) - localX;
                long adz = (long)a.optInt("y", 0) - localZ;
                long bdx = (long)b.optInt("x", 0) - localX;
                long bdz = (long)b.optInt("y", 0) - localZ;
                long da = adx * adx + adz * adz;
                long db = bdx * bdx + bdz * bdz;
                if (da != db) return Long.compare(da, db);
                return a.optString("id", "").compareTo(b.optString("id", ""));
            }
        });
        int count = Math.min(64, ordered.size());
        ByteBuffer buffer = ByteBuffer.allocate(2 + count * 68).order(ByteOrder.LITTLE_ENDIAN);
        buffer.putShort((short)count);
        for (int i = 0; i < count; i++) {
            JSONObject player = ordered.get(i);
            putFixed(buffer, player.optString("id", ""), 36, StandardCharsets.US_ASCII);
            putFixed(buffer, player.optString("nameplate", player.optString("name", "Farmer")), 20, StandardCharsets.UTF_8);
            buffer.putInt(player.optInt("x", 0));
            buffer.putInt(player.optInt("y", 0));
            String direction = player.optString("direction", "down");
            int directionCode = "up".equals(direction) ? 0 :
                "down".equals(direction) ? 1 : "left".equals(direction) ? 2 : 3;
            buffer.put((byte)directionCode);
            buffer.put((byte)Math.max(0, Math.min(11, player.optInt("outfit", 0))));
            String hat = player.optString("hat", "none");
            int hatCode = "straw".equals(hat) ? 1 : "blue_cap".equals(hat) ? 2 :
                "bandana".equals(hat) ? 3 : 0;
            buffer.put((byte)hatCode).put((byte)(player.optBoolean("isOwner", false) ? 1 : 0));
        }
        return buffer.array();
    }

    private static void putFixed(ByteBuffer buffer, String value, int width,
                                 java.nio.charset.Charset charset) {
        byte[] encoded = value.getBytes(charset);
        int length = Math.min(width, encoded.length);
        buffer.put(encoded, 0, length);
        for (int i = length; i < width; i++) buffer.put((byte)0);
    }

    /** Notifies the server to reload canonical cosmetics after a wardrobe change. */
    /** Requests an Owner GM kick; authorization is enforced by the server session. */
    public synchronized boolean sendOwnerKick(String playerId) {
        if (socket == null || playerId == null || playerId.trim().isEmpty()) return false;
        JSONObject message = new JSONObject();
        try {
            message.put("protocol", 1);
            message.put("type", "owner_kick");
            message.put("playerId", playerId.trim());
        } catch (Exception ignored) { return false; }
        return socket.send(message.toString());
    }

    public synchronized boolean refreshCosmetics() {
        if (socket == null) return false;
        JSONObject message = new JSONObject();
        try {
            message.put("protocol", 1);
            message.put("type", "cosmetics_refresh");
        } catch (Exception ignored) { return false; }
        return socket.send(message.toString());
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

    /** Sends a message to every authenticated player, regardless of current zone. */
    public synchronized boolean sendGlobalChat(String text) {
        if (socket == null || text == null || text.trim().isEmpty()) return false;
        JSONObject message = new JSONObject();
        try {
            message.put("protocol", 1);
            message.put("type", "global_chat");
            message.put("text", text.trim());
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
        reconnectEnabled = false;
        main.removeCallbacks(reconnectTask);
        if (socket != null) {
            WebSocket current = socket;
            socket = null;
            current.close(1000, "Client disconnect");
        }
        sharedWorldClock = null;
        visiblePlayers.clear();
        localPlayerId = "";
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
