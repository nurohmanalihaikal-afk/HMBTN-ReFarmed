package org.hmbtn.refarmed;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.content.pm.ActivityInfo;
import android.util.Log;
import android.view.View;
import android.view.Gravity;
import android.view.inputmethod.InputMethodManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Button;
import android.text.InputType;
import org.json.JSONObject;
import org.json.JSONArray;
import android.widget.Toast;
import android.app.AlertDialog;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.OutputStream;
import java.io.BufferedReader;
import java.io.InputStreamReader;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import java.io.IOException;

public class HMBTNActivity extends SDLActivity {
    private static final String TAG = "HMBTN";
    private static final long REMOTE_ROSTER_SYNC_INTERVAL_MS = 200L;
    private boolean gameDataReady;
    private LinearLayout chatMessages;
    private EditText chatInput;
    private TextView chatStatus;
    private TextView chatPreview;
    private LinearLayout chatPanel;
    private boolean chatConnected;
    private boolean chatMinimized;
    private String cosmeticsServerBase;
    private String cosmeticsSessionToken;
    private TextView wardrobeStatus;

    /* Returns a stable binary snapshot: count (u32 LE), generation (u64 LE), then 11-byte field records. */
    public static native byte[] nativeReadFarmSnapshot();
    public static native int[] nativeReadPlayerPosition();
    public static native void nativeSetRemotePlayers(byte[] snapshot);
    public static native void nativeSetLocalOutfit(int outfit);
    public static native void nativeSetOwnerPrivileges(boolean enabled);
    public static native void nativeSetLocalName(String name, boolean isOwner);
    public static native void nativeStartTextureDump();
    public static native String nativeGetTextureDumpPath();
    private static final int REQUEST_EXPORT_TEXTURE_DUMP = 7402;
    private HMBTNNetwork multiplayer;
    private final Handler multiplayerHandler = new Handler(Looper.getMainLooper());
    private boolean positionSyncRunning;
    private boolean remoteRosterSyncRunning;
    private int lastDiagnosticRosterCount = -1;
    private int lastDiagnosticMapId = Integer.MIN_VALUE;
    private boolean lastDiagnosticPositionAvailable;
    private int trackedMapId = Integer.MIN_VALUE;
    private int expectedMultiplayerMapId = Integer.MIN_VALUE;
    private int lastPlayerX;
    private int lastPlayerZ;
    private final Runnable multiplayerRosterPoll = new Runnable() {
        @Override public void run() {
            if (!remoteRosterSyncRunning) return;
            if (multiplayer != null) {
                int[] position = nativeReadPlayerPosition();
                boolean positionAvailable = position != null && position.length == 3;
                int mapId = positionAvailable ? position[0] : Integer.MIN_VALUE;
                int localX = positionAvailable ? position[1] : 0;
                int localZ = positionAvailable ? position[2] : 0;
                byte[] snapshot = multiplayer.getVisiblePlayersBinary(localX, localZ);
                nativeSetRemotePlayers(snapshot);
                int remoteCount = snapshot.length >= 2
                    ? (snapshot[0] & 0xFF) | ((snapshot[1] & 0xFF) << 8) : 0;
                if (remoteCount != lastDiagnosticRosterCount ||
                    mapId != lastDiagnosticMapId ||
                    positionAvailable != lastDiagnosticPositionAvailable) {
                    String mapText = positionAvailable ? Integer.toString(mapId) : "?";
                    String movementText = positionSyncRunning ? "MOVE ON" : "MOVE OFF";
                    String diagnostic = "ONLINE • R:" + remoteCount + " • MAP:" +
                        mapText + " • " + movementText;
                    Log.i(TAG, "MMO_DIAGNOSTIC " + diagnostic +
                        " • X:" + localX + " Z:" + localZ);
                    if (chatStatus != null) chatStatus.setText(diagnostic);
                    lastDiagnosticRosterCount = remoteCount;
                    lastDiagnosticMapId = mapId;
                    lastDiagnosticPositionAvailable = positionAvailable;
                }
            }
            if (remoteRosterSyncRunning) multiplayerHandler.postDelayed(this, REMOTE_ROSTER_SYNC_INTERVAL_MS);
        }
    };

    private final Runnable multiplayerPositionPoll = new Runnable() {
        @Override public void run() {
            if (!positionSyncRunning) return;
            int[] position = nativeReadPlayerPosition();
            if (position != null && position.length == 3) {
                int mapId = position[0], x = position[1], z = position[2];
                if (mapId != expectedMultiplayerMapId) {
                    stopMultiplayerPositionSync();
                    Log.i(TAG, "Movement sync waiting for verified map/zone mapping; map=" + mapId);
                } else if (trackedMapId == Integer.MIN_VALUE) {
                    trackedMapId = mapId;
                    lastPlayerX = x;
                    lastPlayerZ = z;
                } else if (mapId != trackedMapId) {
                    stopMultiplayerPositionSync();
                    Log.i(TAG, "Position sync paused at scene transition; map=" + mapId);
                } else if (x != lastPlayerX || z != lastPlayerZ) {
                    int dx = x - lastPlayerX, dz = z - lastPlayerZ;
                    String direction;
                    if (Math.abs(dx) >= Math.abs(dz)) direction = dx >= 0 ? "right" : "left";
                    else direction = dz >= 0 ? "down" : "up";
                    sendMultiplayerMove(x, z, direction);
                    lastPlayerX = x;
                    lastPlayerZ = z;
                }
            }
            if (positionSyncRunning) multiplayerHandler.postDelayed(this, 100L);
        }
    };

    public synchronized void connectMultiplayer(String wssUrl, String sessionToken,
                                                 String zoneId, String displayName,
                                                 HMBTNNetwork.Listener listener) {
        connectMultiplayer(wssUrl, sessionToken, zoneId, displayName,
            Integer.MIN_VALUE, listener);
    }

    /** Movement is enabled only when the caller supplies a verified BTN map ID for this zone. */
    public synchronized void connectMultiplayer(String wssUrl, String sessionToken,
                                                 String zoneId, String displayName,
                                                 int expectedMapId,
                                                 HMBTNNetwork.Listener listener) {
        expectedMultiplayerMapId = expectedMapId;
        if (multiplayer == null) multiplayer = new HMBTNNetwork();
        stopRemoteRosterSync();
        stopMultiplayerPositionSync();
        multiplayer.connect(wssUrl, sessionToken, zoneId, displayName, new HMBTNNetwork.Listener() {
            @Override public void onConnected() {
                startRemoteRosterSync();
                startMultiplayerPositionSync();
                chatConnected = true;
                runOnUiThread(() -> {
                    if (chatStatus != null) chatStatus.setText("GLOBAL CHAT • ONLINE");
                    appendChatLine("SYSTEM", "Terhubung ke server. Chat global siap.");
                });
                if (listener != null) listener.onConnected();
            }
            @Override public void onMessage(String message) {
                handleGlobalChatEvent(message);
                if (listener != null) listener.onMessage(message);
            }
            @Override public void onFailure(String reason) {
                chatConnected = false;
                runOnUiThread(() -> {
                    if (chatStatus != null) chatStatus.setText("CHAT • TERPUTUS");
                    appendChatLine("SYSTEM", "Koneksi gagal: " + reason);
                });
                stopRemoteRosterSync();
                stopMultiplayerPositionSync();
                if (listener != null) listener.onFailure(reason);
            }
            @Override public void onClosed() {
                chatConnected = false;
                runOnUiThread(() -> {
                    if (chatStatus != null) chatStatus.setText("CHAT • TERPUTUS");
                    appendChatLine("SYSTEM", "Koneksi server ditutup.");
                });
                stopRemoteRosterSync();
                stopMultiplayerPositionSync();
                if (listener != null) listener.onClosed();
            }
        });
    }

    public synchronized boolean sendMultiplayerMove(int x, int y, String direction) {
        return multiplayer != null && multiplayer.sendMove(x, y, direction);
    }

    public synchronized boolean sendMultiplayerChat(String message) {
        return multiplayer != null && multiplayer.sendChat(message);
    }

    /** Sends global chat to online farmers in every world zone. */
    public synchronized boolean sendGlobalMultiplayerChat(String message) {
        return multiplayer != null && multiplayer.sendGlobalChat(message);
    }

    /** Latest server-authoritative calendar snapshot as JSON, or null before a successful join. */
    public synchronized String getSharedWorldClockJson() {
        if (multiplayer == null) return null;
        org.json.JSONObject clock = multiplayer.getSharedWorldClock();
        return clock == null ? null : clock.toString();
    }

    /** JSON array of nearby remote farmers, ready for the native scene renderer. */
    public synchronized String getVisibleMultiplayerPlayersJson() {
        return multiplayer == null ? "[]" : multiplayer.getVisiblePlayers().toString();
    }

    private void startRemoteRosterSync() {
        stopRemoteRosterSync();
        lastDiagnosticRosterCount = -1;
        lastDiagnosticMapId = Integer.MIN_VALUE;
        lastDiagnosticPositionAvailable = false;
        remoteRosterSyncRunning = true;
        multiplayerHandler.post(multiplayerRosterPoll);
    }

    private void stopRemoteRosterSync() {
        remoteRosterSyncRunning = false;
        multiplayerHandler.removeCallbacks(multiplayerRosterPoll);
        nativeSetRemotePlayers(new byte[] {0, 0});
    }

    private void startMultiplayerPositionSync() {
        stopMultiplayerPositionSync();
        trackedMapId = Integer.MIN_VALUE;
        if (expectedMultiplayerMapId == Integer.MIN_VALUE) {
            Log.i(TAG, "Movement sync disabled until a verified map/zone mapping is supplied");
            return;
        }
        positionSyncRunning = true;
        multiplayerHandler.post(multiplayerPositionPoll);
    }

    private void stopMultiplayerPositionSync() {
        positionSyncRunning = false;
        multiplayerHandler.removeCallbacks(multiplayerPositionPoll);
    }

    public synchronized void disconnectMultiplayer() {
        stopRemoteRosterSync();
        stopMultiplayerPositionSync();
        if (multiplayer != null) multiplayer.disconnect();
    }

    @Override
    protected void onDestroy() {
        nativeSetOwnerPrivileges(false);
        disconnectMultiplayer();
        super.onDestroy();
    }
    private String gameDataError = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install the game data before SDL starts its native game thread.
        try {
            installBundledGameData();
            gameDataReady = true;
        } catch (Exception e) {
            gameDataReady = false;
            gameDataError = e.getClass().getSimpleName() + ": " + e.getMessage();
            Log.e(TAG, "Failed to install bundled game data", e);
            Toast.makeText(this, "Gagal memasang data game: " + gameDataError,
                Toast.LENGTH_LONG).show();
        }

        super.onCreate(savedInstanceState);

        /* Do not resume SDL/native gameplay when the bundled game data is unavailable. */
        if (!gameDataReady) {
            finish();
            return;
        }

        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);

        hideSystemUi();
        installGlobalChatOverlay();
        String serverBase = getIntent().getStringExtra("serverBase");
        String sessionToken = getIntent().getStringExtra("sessionToken");
        cosmeticsServerBase = serverBase;
        cosmeticsSessionToken = sessionToken;
        String displayName = getIntent().getStringExtra("displayName");
        boolean isOwner = getIntent().getBooleanExtra("isOwner", false);
        nativeSetOwnerPrivileges(isOwner);
        nativeSetLocalName(displayName == null ? "Farmer" : displayName, isOwner);
        if (serverBase != null && sessionToken != null) {
            String wssUrl = "wss://" + serverBase.substring("https://".length()) + "/";
            try {
                connectMultiplayer(wssUrl, sessionToken, "town/plaza",
                    displayName == null ? "Farmer" : displayName,
                    new HMBTNNetwork.Listener() {
                        @Override public void onConnected() { Log.i(TAG, "Joined MMO zone town/plaza; movement awaits verified map calibration."); }
                        @Override public void onMessage(String message) { if (message.contains("\"type\":\"error\"")) Log.w(TAG, "MMO server event: " + message); }
                        @Override public void onFailure(String reason) { Log.e(TAG, "MMO connection failed: " + reason); }
                        @Override public void onClosed() { Log.i(TAG, "MMO connection closed."); }
                    });
            } catch (Exception e) { Log.e(TAG, "MMO setup failed", e); }
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        );
    }

    private int dp(float value) {
        return (int)(value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private GradientDrawable chatShape(int color, int stroke) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color); d.setCornerRadius(dp(14));
        if (stroke != 0) d.setStroke(dp(1), stroke);
        return d;
    }

    /** Persistent, compact global chat overlay above the SDL game surface. */
    private void installGlobalChatOverlay() {
        chatPanel = new LinearLayout(this);
        chatPanel.setOrientation(LinearLayout.VERTICAL);
        chatPanel.setPadding(dp(7), dp(5), dp(7), dp(5));
        chatPanel.setBackground(chatShape(0x88304438, 0x667FAF8A));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        chatStatus = new TextView(this);
        chatStatus.setText("CHAT • MENYAMBUNG...");
        chatStatus.setTextColor(0xFFFFD77E); chatStatus.setTextSize(9);
        chatStatus.setTypeface(null, android.graphics.Typeface.BOLD);
        header.addView(chatStatus, new LinearLayout.LayoutParams(0, -2, 1));
        Button wardrobe = new Button(this);
        wardrobe.setText("PAKAIAN"); wardrobe.setTextSize(8);
        wardrobe.setMinWidth(dp(58)); wardrobe.setPadding(dp(2), 0, dp(2), 0);
        header.addView(wardrobe, new LinearLayout.LayoutParams(dp(62), dp(25)));
        Button textureTools = new Button(this);
        textureTools.setText("DUMP"); textureTools.setTextSize(8);
        textureTools.setMinWidth(dp(42)); textureTools.setPadding(0, 0, 0, 0);
        header.addView(textureTools, new LinearLayout.LayoutParams(dp(44), dp(25)));
        Button collapse = new Button(this);
        collapse.setText("—"); collapse.setTextSize(12); collapse.setMinWidth(dp(36));
        collapse.setPadding(0, 0, 0, 0);
        header.addView(collapse, new LinearLayout.LayoutParams(dp(30), dp(25)));
        chatPanel.addView(header);

        chatPreview = new TextView(this);
        chatPreview.setText("Belum ada pesan baru");
        chatPreview.setTextColor(0xFFE8E4D4);
        chatPreview.setTextSize(10);
        chatPreview.setSingleLine(true);
        chatPreview.setEllipsize(android.text.TextUtils.TruncateAt.END);
        chatPreview.setVisibility(View.GONE);
        LinearLayout.LayoutParams previewParams = new LinearLayout.LayoutParams(-1, dp(22));
        previewParams.topMargin = dp(2);
        chatPanel.addView(chatPreview, previewParams);

        ScrollView history = new ScrollView(this);
        chatMessages = new LinearLayout(this); chatMessages.setOrientation(LinearLayout.VERTICAL);
        history.addView(chatMessages);
        LinearLayout.LayoutParams hp = new LinearLayout.LayoutParams(-1, dp(64));
        hp.topMargin = dp(4); chatPanel.addView(history, hp);

        LinearLayout composer = new LinearLayout(this);
        composer.setGravity(Gravity.CENTER_VERTICAL);
        chatInput = new EditText(this); chatInput.setSingleLine(true);
        chatInput.setTextSize(10); chatInput.setHint("Tulis pesan global...");
        chatInput.setHintTextColor(0xFFB8C6BA); chatInput.setTextColor(Color.WHITE);
        chatInput.setPadding(dp(9), dp(4), dp(9), dp(4));
        chatInput.setBackground(chatShape(0x99445C50, 0x557FA17A));
        composer.addView(chatInput, new LinearLayout.LayoutParams(0, dp(34), 1));
        Button send = new Button(this); send.setText("KIRIM"); send.setTextSize(10);
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(dp(54), dp(34));
        sp.leftMargin = dp(5); composer.addView(send, sp);
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-1, -2);
        cp.topMargin = dp(4); chatPanel.addView(composer, cp);

        wardrobe.setOnClickListener(v -> openWardrobe());
        textureTools.setOnClickListener(v -> openTextureTools());
        send.setOnClickListener(v -> sendGlobalChatFromOverlay());
        chatInput.setOnEditorActionListener((v, action, event) -> {
            sendGlobalChatFromOverlay(); return true;
        });
        collapse.setOnClickListener(v -> {
            boolean show = history.getVisibility() != View.GONE;
            chatMinimized = show;
            history.setVisibility(show ? View.GONE : View.VISIBLE);
            composer.setVisibility(show ? View.GONE : View.VISIBLE);
            chatPreview.setVisibility(show ? View.VISIBLE : View.GONE);
            chatPanel.setPadding(dp(7), show ? dp(4) : dp(5), dp(7), show ? dp(4) : dp(5));
            collapse.setText(show ? "+" : "—");
        });

        FrameLayout.LayoutParams overlay = new FrameLayout.LayoutParams(
            dp(236), -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        overlay.setMargins(dp(6), dp(8), dp(6), 0);
        addContentView(chatPanel, overlay);
        appendChatLine("SYSTEM", "Menunggu koneksi server...");
    }

    private void openWardrobe() {
        if (cosmeticsServerBase == null || cosmeticsSessionToken == null) {
            Toast.makeText(this, "Login MMO diperlukan untuk membuka wardrobe.", Toast.LENGTH_SHORT).show();
            return;
        }
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("WARDROBE • MINERAL TOWN")
            .setMessage("Memuat data pakaian...")
            .setNegativeButton("TUTUP", null)
            .create();
        dialog.show();
        loadWardrobe(dialog);
    }

    private void loadWardrobe(AlertDialog dialog) {
        new Thread(() -> {
            JSONObject profile = cosmeticsRequest("GET", "/api/player/cosmetics", null);
            runOnUiThread(() -> {
                if (isFinishing() || !dialog.isShowing()) return;
                if (profile == null) {
                    dialog.setMessage("Wardrobe tidak dapat dimuat. Periksa koneksi server.");
                    return;
                }
                showWardrobeContents(dialog, profile);
            });
        }).start();
    }

    private JSONObject cosmeticsRequest(String method, String path, JSONObject body) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(cosmeticsServerBase.replaceAll("/+$", "") + path);
            connection = (HttpURLConnection)url.openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Authorization", "Bearer " + cosmeticsSessionToken);
            connection.setRequestProperty("Accept", "application/json");
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            java.io.InputStream stream = status >= 200 && status < 300
                ? connection.getInputStream() : connection.getErrorStream();
            if (stream == null) return null;
            StringBuilder response = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                    stream, java.nio.charset.StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) response.append(line);
            }
            JSONObject result = new JSONObject(response.toString());
            if (status < 200 || status >= 300) {
                Log.w(TAG, "Wardrobe API returned " + status + ": " + result.optString("error"));
                return null;
            }
            return result;
        } catch (Exception error) {
            Log.w(TAG, "Wardrobe request failed", error);
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void showWardrobeContents(AlertDialog dialog, JSONObject profile) {
        int balance = profile.optInt("balance", 0);
        org.json.JSONArray outfits = profile.optJSONArray("owned_outfits");
        org.json.JSONArray hats = profile.optJSONArray("owned_hats");
        java.util.Set<Integer> ownedOutfits = new java.util.HashSet<>();
        java.util.Set<String> ownedHats = new java.util.HashSet<>();
        if (outfits != null) for (int i = 0; i < outfits.length(); i++) ownedOutfits.add(outfits.optInt(i));
        if (hats != null) for (int i = 0; i < hats.length(); i++) ownedHats.add(hats.optString(i));
        int equippedOutfit = profile.optInt("equipped_outfit", 0);
        String equippedHat = profile.optString("equipped_hat", "none");
        nativeSetLocalOutfit(equippedOutfit);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(8), dp(16), dp(8));
        TextView wallet = new TextView(this);
        wallet.setText("Saldo: " + balance + " G");
        wallet.setTextColor(Color.WHITE); wallet.setTextSize(14);
        content.addView(wallet);

        String[] outfitNames = {"Overalls", "Red", "Green", "Purple", "Black", "Aqua",
            "Pink", "Yellow", "Emerald", "Teal", "Dark Blue"};
        int[] outfitIds = {0,1,2,3,4,5,6,8,9,10,11};
        for (int i = 0; i < outfitIds.length; i++) {
            final int item = outfitIds[i];
            boolean has = ownedOutfits.contains(item);
            addWardrobeItem(content, outfitNames[i] + " Outfit",
                has ? (equippedOutfit == item ? "DIPAKAI" : "MILIK") : "3.000 G",
                has ? "PAKAI" : "BELI", () -> {
                    JSONObject payload = new JSONObject();
                    try { payload.put("outfit", item); payload.put("hat", equippedHat); }
                    catch (Exception ignored) { }
                    wardrobeAction(dialog, "PUT", payload);
                }, () -> {
                    JSONObject payload = new JSONObject();
                    try {
                        payload.put("kind", "outfit"); payload.put("itemId", item);
                        payload.put("idempotencyKey", java.util.UUID.randomUUID().toString());
                    } catch (Exception ignored) { }
                    wardrobeAction(dialog, "POST", payload);
                }, has);
        }

        TextView accessories = new TextView(this);
        accessories.setText("\\nAKSESORI\\nTopi jerami, topi biru, dan bandana akan dibuka setelah renderer aksesori selesai.");
        accessories.setTextColor(0xFFFFD77E);
        accessories.setTextSize(12);
        accessories.setPadding(0, dp(10), 0, dp(8));
        content.addView(accessories);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(content);
        dialog.dismiss();
        new AlertDialog.Builder(this)
            .setTitle("WARDROBE • MINERAL TOWN")
            .setView(scroll)
            .setNegativeButton("TUTUP", null)
            .show();
    }

    private void addWardrobeItem(LinearLayout parent, String name, String state,
                                 String action, Runnable equip, Runnable buy, boolean owned) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView label = new TextView(this);
        label.setText(name + "\\n" + state);
        label.setTextColor(Color.WHITE); label.setTextSize(12);
        row.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
        Button button = new Button(this);
        button.setText(action); button.setTextSize(9);
        button.setOnClickListener(v -> { if (owned) equip.run(); else buy.run(); });
        row.addView(button, new LinearLayout.LayoutParams(dp(76), dp(38)));
        parent.addView(row);
    }

    private void wardrobeAction(AlertDialog dialog, String method, JSONObject payload) {
        new Thread(() -> {
            String path = "/api/player/cosmetics";
            JSONObject result = cosmeticsRequest(method, path, payload);
            if (result != null && "POST".equals(method)) {
                // A purchase response wraps the refreshed cosmetics profile.
                JSONObject updated = result.optJSONObject("cosmetics");
                if (updated != null) result = cosmeticsRequest("GET", path, null);
            } else if (result != null) {
                result = cosmeticsRequest("GET", path, null);
            }
            final JSONObject profile = result;
            runOnUiThread(() -> {
                if (profile == null) {
                    Toast.makeText(this, "Aksi gagal. Cek saldo dan koneksi.", Toast.LENGTH_SHORT).show();
                } else {
                    nativeSetLocalOutfit(profile.optInt("equipped_outfit", 0));
                    if (multiplayer != null) multiplayer.refreshCosmetics();
                    showWardrobeContents(dialog, profile);
                    Toast.makeText(this, "Wardrobe diperbarui.", Toast.LENGTH_SHORT).show();
                }
            });
        }).start();
    }

    private void sendGlobalChatFromOverlay() {
        if (chatInput == null) return;
        String text = chatInput.getText().toString().trim();
        if (text.isEmpty()) return;
        if (!chatConnected) {
            appendChatLine("SYSTEM", "Belum tersambung. Tunggu status ONLINE.");
            return;
        }
        if (!sendGlobalMultiplayerChat(text)) {
            appendChatLine("SYSTEM", "Pesan gagal dikirim. Coba lagi.");
            return;
        }
        chatInput.setText("");
        ((InputMethodManager)getSystemService(Context.INPUT_METHOD_SERVICE))
            .hideSoftInputFromWindow(chatInput.getWindowToken(), 0);
    }

    private void handleGlobalChatEvent(String raw) {
        try {
            JSONObject event = new JSONObject(raw);
            if ("error".equals(event.optString("type"))) {
                String code = event.optString("code", "SERVER_ERROR");
                runOnUiThread(() -> appendChatLine("SYSTEM", "Server: " + code));
            } else if ("global_chat".equals(event.optString("type"))) {
                String name = event.optString("name", "Farmer");
                String text = event.optString("text", "");
                runOnUiThread(() -> appendChatLine(name, text));
            }
        } catch (Exception ignored) { }
    }

    private void appendChatLine(String name, String text) {
        if (chatMessages == null) return;
        TextView line = new TextView(this);
        line.setText(name + ": " + text);
        if (chatPreview != null) {
            chatPreview.setText(name + ": " + text);
            chatPreview.setVisibility(chatMinimized ? View.VISIBLE : View.GONE);
        }
        line.setTextColor(0xFFF5F0DC); line.setTextSize(11);
        line.setPadding(dp(2), dp(3), dp(2), dp(3));
        chatMessages.addView(line);
        while (chatMessages.getChildCount() > 40) chatMessages.removeViewAt(0);
        if (chatMessages.getParent() instanceof ScrollView) {
            ((ScrollView)chatMessages.getParent()).post(() ->
                ((ScrollView)chatMessages.getParent()).fullScroll(View.FOCUS_DOWN));
        }
    }

    private void openTextureTools() {
        new AlertDialog.Builder(this)
            .setTitle("ALAT TEKSTUR")
            .setItems(new String[] {"Mulai rekam tekstur", "Ekspor hasil ke ZIP"}, (dialog, which) -> {
                if (which == 0) {
                    nativeStartTextureDump();
                    Toast.makeText(this, "Perekaman tekstur aktif. Mainkan area dan karakter yang ingin direkam.", Toast.LENGTH_LONG).show();
                } else {
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/zip");
                    intent.putExtra(Intent.EXTRA_TITLE, "HMBTN-texture-dump.zip");
                    startActivityForResult(intent, REQUEST_EXPORT_TEXTURE_DUMP);
                }
            }).show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_EXPORT_TEXTURE_DUMP || resultCode != RESULT_OK ||
            data == null || data.getData() == null) return;
        Uri destination = data.getData();
        new Thread(() -> {
            OutputStream destinationStream = getContentResolver().openOutputStream(destination);
            if (destinationStream == null) throw new IOException("Tidak bisa membuka tujuan ekspor");
            try (OutputStream raw = destinationStream;
                 ZipOutputStream zip = new ZipOutputStream(raw)) {
                File root = new File(nativeGetTextureDumpPath());
                if (!root.isDirectory()) throw new IOException("Folder dump belum ada. Mulai rekam tekstur dan mainkan gim terlebih dahulu.");
                addTextureFilesToZip(root, root, zip);
                zip.finish();
                runOnUiThread(() -> Toast.makeText(this, "Ekspor tekstur selesai.", Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                Log.e(TAG, "Texture dump export failed", e);
                runOnUiThread(() -> Toast.makeText(this, "Ekspor gagal: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }, "HMBTN-texture-export").start();
    }

    private void addTextureFilesToZip(File root, File current, ZipOutputStream zip) throws IOException {
        File[] children = current.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child.isDirectory()) {
                addTextureFilesToZip(root, child, zip);
            } else if (child.isFile()) {
                String name = root.toURI().relativize(child.toURI()).getPath();
                zip.putNextEntry(new ZipEntry(name));
                try (InputStream in = new FileInputStream(child)) {
                    byte[] buffer = new byte[8192];
                    int count;
                    while ((count = in.read(buffer)) != -1) zip.write(buffer, 0, count);
                }
                zip.closeEntry();
            }
        }
    }

    private void installBundledGameData() throws Exception {
        /* SDL_GetPrefPath() resolves to this app-private files directory on Android. */
        File targetDir = getFilesDir();
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new Exception("Tidak dapat membuat folder: " + targetDir.getAbsolutePath());
        }

        File target = new File(targetDir, "HarvestMoonBTN.pak");
        File temporary = new File(targetDir, "HarvestMoonBTN.pak.tmp");
        File backup = new File(targetDir, "HarvestMoonBTN.pak.bak");

        MessageDigest expected = MessageDigest.getInstance("SHA-256");
        try (InputStream asset = getAssets().open("HarvestMoonBTN.pak")) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = asset.read(buffer)) != -1) expected.update(buffer, 0, count);
        }
        byte[] expectedHash = expected.digest();

        /* Verify the installed pack before discarding any recovery copy. */
        if (!target.isFile() && backup.isFile() && !backup.renameTo(target)) {
            throw new Exception("Tidak dapat memulihkan data game cadangan: " + backup.getAbsolutePath());
        }
        if (target.isFile() && MessageDigest.isEqual(expectedHash, sha256(target))) {
            if (backup.exists() && !backup.delete()) {
                Log.w(TAG, "Data game valid, tetapi file cadangan belum dapat dihapus: "
                    + backup.getAbsolutePath());
            }
            Log.i(TAG, "Game data verified: " + target.getAbsolutePath()
                + " (" + target.length() + " bytes, SHA-256 match)");
            return;
        }

        /* If replacement was interrupted, restore the backup before trying again. */
        if (backup.isFile()) {
            if (target.exists() && !target.delete()) {
                throw new Exception("Tidak dapat mengganti data game yang rusak: " + target.getAbsolutePath());
            }
            if (!backup.renameTo(target)) {
                throw new Exception("Tidak dapat memulihkan data game cadangan: " + backup.getAbsolutePath());
            }
        }

        MessageDigest copied = MessageDigest.getInstance("SHA-256");
        try (InputStream asset = getAssets().open("HarvestMoonBTN.pak");
             FileOutputStream out = new FileOutputStream(temporary)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = asset.read(buffer)) != -1) {
                out.write(buffer, 0, count);
                copied.update(buffer, 0, count);
            }
            out.flush();
            out.getFD().sync();
        }

        if (!MessageDigest.isEqual(expectedHash, copied.digest())) {
            temporary.delete();
            throw new Exception("Verifikasi SHA-256 data game gagal setelah penyalinan");
        }

        /* Keep the previous valid pack recoverable until the new one is in place. */
        if (target.exists() && !target.renameTo(backup)) {
            temporary.delete();
            throw new Exception("Tidak dapat mencadangkan data game lama: " + target.getAbsolutePath());
        }
        if (!temporary.renameTo(target)) {
            if (backup.exists() && !backup.renameTo(target)) {
                throw new Exception("Pemasangan gagal dan data lama perlu dipulihkan dari: "
                    + backup.getAbsolutePath());
            }
            temporary.delete();
            throw new Exception("Tidak dapat memasang data game baru: " + target.getAbsolutePath());
        }
        if (!MessageDigest.isEqual(expectedHash, sha256(target))) {
            target.delete();
            if (backup.exists() && !backup.renameTo(target)) {
                throw new Exception("Verifikasi data baru gagal; data lama masih tersimpan di: "
                    + backup.getAbsolutePath());
            }
            throw new Exception("Data game hasil pemasangan tidak lolos verifikasi SHA-256");
        }
        if (backup.exists() && !backup.delete()) {
            Log.w(TAG, "Data game baru valid, tetapi file cadangan belum dapat dihapus: "
                + backup.getAbsolutePath());
        }
        Log.i(TAG, "Game data installed and verified: " + target.getAbsolutePath()
            + " (" + target.length() + " bytes, SHA-256 match)");
    }

    private static byte[] sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = in.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        return digest.digest();
    }
}
