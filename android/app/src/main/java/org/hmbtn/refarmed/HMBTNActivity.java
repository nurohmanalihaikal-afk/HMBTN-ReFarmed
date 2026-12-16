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
        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        hideSystemUi();

        // Install the bundled data pack into the same private directory used by SDL_GetPrefPath.
        try {
            installBundledGameData();
            gameDataReady = true;
        } catch (Exception e) {
            gameDataReady = false;
        }

        if (!gameDataReady) {
            Toast.makeText(this,
                "Data game tidak ditemukan di dalam APK. Pastikan HarvestMoonBTN.pak disertakan saat build.",
                Toast.LENGTH_LONG).show();
        }
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void installBundledGameData() throws Exception {
        // SDL2 Android SDL_GetPrefPath() returns getFilesDir() directly.
        File targetDir = getFilesDir();
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new Exception("Tidak dapat membuat folder data game");
        }

        File target = new File(targetDir, "HarvestMoonBTN.pak");
        // Keep the first installed copy; do not copy the data pack on every launch.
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
