package org.hmbtn.refarmed;

import android.os.Bundle;
import android.content.pm.ActivityInfo;
import android.view.View;
import android.widget.Toast;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class HMBTNActivity extends SDLActivity {
    private boolean gameDataReady;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install the user's game data before the native game thread starts.
        try {
            installBundledGameData();
            gameDataReady = true;
        } catch (Exception e) {
            gameDataReady = false;
        }

        super.onCreate(savedInstanceState);

        // SDLActivity may apply its own display configuration during super.onCreate().
        // Apply the game's required landscape orientation afterwards.
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        hideSystemUi();

        if (!gameDataReady) {
            Toast.makeText(this,
                "Data game tidak ditemukan di dalam APK. Buat ulang APK dengan HarvestMoonBTN.pak di app/src/main/assets.",
                Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        // Keep the game viewport immersive on Android versions old and new.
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
        // SDL_GetPrefPath("HMBTN", "ReFarmed") appends these two components
        // to Android's internal files directory. Install the pack at that exact location.
        File targetDir = new File(getFilesDir(), "HMBTN/ReFarmed");
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new Exception("Tidak dapat membuat folder data game");
        }

        File target = new File(targetDir, "HarvestMoonBTN.pak");
        // Keep the first installed copy; do not copy ~55 MB on every launch.
        if (target.isFile() && target.length() > 0) return;

        File temporary = new File(targetDir, "HarvestMoonBTN.pak.tmp");
        try (InputStream in = getAssets().open("HarvestMoonBTN.pak");
             OutputStream out = new FileOutputStream(temporary)) {
            byte[] buffer = new byte[1024 * 1024];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            out.flush();
        }

        if (!temporary.isFile() || temporary.length() == 0) {
            temporary.delete();
            throw new Exception("Data game kosong");
        }
        if (target.exists() && !target.delete()) {
            temporary.delete();
            throw new Exception("Tidak dapat mengganti data game lama");
        }
        if (!temporary.renameTo(target)) {
            temporary.delete();
            throw new Exception("Tidak dapat memasang data game");
        }
    }
}
