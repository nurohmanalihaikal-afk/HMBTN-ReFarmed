package org.hmbtn.refarmed;

import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.widget.Toast;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class HMBTNActivity extends SDLActivity {
    private static final int REQUEST_GAME_FILES = 7412;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handler.postDelayed(this::pickGameFiles, 900);
    }

    private void pickGameFiles() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(intent, REQUEST_GAME_FILES);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_GAME_FILES) return;
        if (resultCode != RESULT_OK || data == null) {
            Toast.makeText(this, "Pilih file BIN/CUE atau PAK agar game dapat dijalankan.", Toast.LENGTH_LONG).show();
            handler.postDelayed(this::pickGameFiles, 1400);
            return;
        }

        File targetDir = new File(getFilesDir(), "HMBTN/ReFarmed");
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            Toast.makeText(this, "Tidak dapat membuat folder data game.", Toast.LENGTH_LONG).show();
            handler.postDelayed(this::pickGameFiles, 1800);
            return;
        }

        File stagingDir = new File(getFilesDir(), "HMBTN/ReFarmed.importing");
        if (!stagingDir.exists() && !stagingDir.mkdirs()) {
            Toast.makeText(this, "Tidak dapat membuat folder sementara.", Toast.LENGTH_LONG).show();
            handler.postDelayed(this::pickGameFiles, 1800);
            return;
        }

        int copied = 0;
        try {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri uri = clip.getItemAt(i).getUri();
                    retainReadPermission(data, uri);
                    if (copyUri(uri, stagingDir)) copied++;
                }
            } else if (data.getData() != null) {
                retainReadPermission(data, data.getData());
                if (copyUri(data.getData(), stagingDir)) copied++;
            }
            if (copied > 0) publishFiles(stagingDir, targetDir);
        } catch (Exception e) {
            Toast.makeText(this, "Gagal menyalin file game: " + e.getMessage(), Toast.LENGTH_LONG).show();
            handler.postDelayed(this::pickGameFiles, 1800);
            return;
        }

        if (copied == 0) {
            Toast.makeText(this, "Tidak ada file yang berhasil disalin. Pilih file BIN/CUE atau PAK.", Toast.LENGTH_LONG).show();
            handler.postDelayed(this::pickGameFiles, 1800);
        } else {
            Toast.makeText(this, copied + " file disalin. Game sedang memuat data.", Toast.LENGTH_LONG).show();
        }
    }


    private void publishFiles(File stagingDir, File targetDir) throws Exception {
        File[] files = stagingDir.listFiles();
        if (files == null) throw new Exception("Folder impor tidak dapat dibaca");
        java.util.Arrays.sort(files, (a, b) -> {
            boolean aCue = a.getName().toLowerCase(java.util.Locale.ROOT).endsWith(".cue");
            boolean bCue = b.getName().toLowerCase(java.util.Locale.ROOT).endsWith(".cue");
            return Boolean.compare(aCue, bCue); // publish data before its CUE index
        });
        for (File file : files) {
            File destination = new File(targetDir, file.getName());
            if (destination.exists() && !destination.delete())
                throw new Exception("Tidak dapat mengganti " + file.getName());
            if (!file.renameTo(destination))
                throw new Exception("Tidak dapat memasang " + file.getName());
        }
        stagingDir.delete();
    }

    private void retainReadPermission(Intent result, Uri uri) {
        int granted = result.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION;
        if (granted == 0) return;
        try {
            getContentResolver().takePersistableUriPermission(uri, granted);
        } catch (SecurityException | IllegalArgumentException ignored) {
            // Some providers grant temporary read access but do not support persistable grants.
            // The immediate copy below can still use the temporary grant.
        }
    }

    private boolean copyUri(Uri uri, File targetDir) throws Exception {
        String name = displayName(uri);
        if (name == null || name.trim().isEmpty()) return false;
        name = new File(name).getName();
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        if (!(lower.endsWith(".cue") || lower.endsWith(".bin") ||
              lower.endsWith(".pak") || lower.endsWith(".iso") ||
              lower.endsWith(".img") || lower.endsWith(".chd") ||
              lower.endsWith(".pbp") || lower.endsWith(".ecm"))) return false;

        File output = new File(targetDir, name);
        try (InputStream in = getContentResolver().openInputStream(uri);
             OutputStream out = new FileOutputStream(output)) {
            if (in == null) return false;
            byte[] buffer = new byte[1024 * 1024];
            int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
        }
        return output.length() > 0;
    }

    private String displayName(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (Exception ignored) {
        }
        return uri.getLastPathSegment();
    }
}
