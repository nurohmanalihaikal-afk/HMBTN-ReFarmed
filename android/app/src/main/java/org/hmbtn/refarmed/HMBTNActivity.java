package org.hmbtn.refarmed;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.content.pm.ActivityInfo;
import android.util.Log;
import android.view.View;
import android.widget.Toast;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;

public class HMBTNActivity extends SDLActivity {
    private static final String TAG = "HMBTN";
    private static final long REMOTE_ROSTER_SYNC_INTERVAL_MS = 200L;
    private boolean gameDataReady;

    /* Returns a stable binary snapshot: count (u32 LE), generation (u64 LE), then 11-byte field records. */
    public static native byte[] nativeReadFarmSnapshot();
    public static native int[] nativeReadPlayerPosition();
    public static native void nativeSetRemotePlayers(byte[] snapshot);
    private HMBTNNetwork multiplayer;
    private final Handler multiplayerHandler = new Handler(Looper.getMainLooper());
    private boolean positionSyncRunning;
    private boolean remoteRosterSyncRunning;
    private int trackedMapId = Integer.MIN_VALUE;
    private int expectedMultiplayerMapId = Integer.MIN_VALUE;
    private int lastPlayerX;
    private int lastPlayerZ;
    private final Runnable multiplayerRosterPoll = new Runnable() {
        @Override public void run() {
            if (!remoteRosterSyncRunning) return;
            if (multiplayer != null) {
                int[] position = nativeReadPlayerPosition();
                int localX = position != null && position.length == 3 ? position[1] : 0;
                int localZ = position != null && position.length == 3 ? position[2] : 0;
                nativeSetRemotePlayers(multiplayer.getVisiblePlayersBinary(localX, localZ));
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
                if (listener != null) listener.onConnected();
            }
            @Override public void onMessage(String message) {
                if (listener != null) listener.onMessage(message);
            }
            @Override public void onFailure(String reason) {
                stopRemoteRosterSync();
                stopMultiplayerPositionSync();
                if (listener != null) listener.onFailure(reason);
            }
            @Override public void onClosed() {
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
        String serverBase = getIntent().getStringExtra("serverBase");
        String sessionToken = getIntent().getStringExtra("sessionToken");
        String displayName = getIntent().getStringExtra("displayName");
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
