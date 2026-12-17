package org.hmbtn.refarmed;

import android.os.Bundle;
import android.content.pm.ActivityInfo;
import android.util.Log;
import android.view.View;
import android.widget.Toast;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class HMBTNActivity extends SDLActivity {
    private static final String TAG = "HMBTN";
    private boolean gameDataReady;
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

        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        hideSystemUi();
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

        try (InputStream asset = getAssets().open("HarvestMoonBTN.pak")) {
            int expectedLength = asset.available();
            if (expectedLength <= 0) {
                throw new Exception("Asset HarvestMoonBTN.pak kosong atau tidak ikut masuk APK");
            }

            // Do not trust a previously copied file unless its size matches the bundled asset.
            if (target.isFile() && target.length() == expectedLength) {
                Log.i(TAG, "Game data already installed: " + target.getAbsolutePath()
                    + " (" + target.length() + " bytes)");
                return;
            }

            try (OutputStream out = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[1024 * 1024];
                int count;
                while ((count = asset.read(buffer)) != -1) out.write(buffer, 0, count);
                out.flush();
            }

            if (!temporary.isFile() || temporary.length() != expectedLength) {
                long actual = temporary.isFile() ? temporary.length() : -1;
                temporary.delete();
                throw new Exception("Ukuran PAK tidak cocok. Seharusnya " + expectedLength
                    + " byte, hasil " + actual + " byte");
            }

            if (target.exists() && !target.delete()) {
                temporary.delete();
                throw new Exception("Tidak dapat menghapus data lama: " + target.getAbsolutePath());
            }
            if (!temporary.renameTo(target)) {
                temporary.delete();
                throw new Exception("Tidak dapat memindahkan PAK ke: " + target.getAbsolutePath());
            }
            Log.i(TAG, "Game data installed: " + target.getAbsolutePath()
                + " (" + target.length() + " bytes)");
        } catch (Exception e) {
            temporary.delete();
            throw e;
        }
    }
}
