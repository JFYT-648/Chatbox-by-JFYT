package jfyt.chatbox.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Log;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native half of the renderer's {@code DocumentSaver} plugin.
 *
 * The renderer calls this from
 * {@code src/renderer/platform/filter_writer.ts} (5 call sites) through
 * {@code src/renderer/platform/android_document_saver.ts}:
 *
 * <pre>
 *   DocumentSaver.saveFile({ sourceUri, suggestedName, mimeType }) -> { uri }
 * </pre>
 *
 * This class was missing from the repository: upstream generates {@code android/}
 * with {@code npx cap add android} and keeps no native sources in the fork, so the
 * Java side of this plugin was never committed. Without it the renderer's
 * "export session / export file" path fails at the first call.
 *
 * Behaviour:
 * <ul>
 *   <li>Shows the Storage Access Framework's {@code ACTION_CREATE_DOCUMENT} picker
 *       so the user chooses the destination,</li>
 *   <li>streams the source file into the chosen {@code content://} document,</li>
 *   <li>resolves with the exact URI the user picked,</li>
 *   <li>rejects with code {@code SAVE_CANCELED} / message {@code "Save canceled"}
 *       when the user backs out (this is the format
 *       {@code isSaveCanceledError()} in {@code filter_writer.ts} recognises).</li>
 * </ul>
 *
 * <h2>Why the copy is done in-process instead of handing the URI to DocumentsUI</h2>
 *
 * The source is a temporary file the renderer already wrote into this app's own
 * cache directory with {@code @capacitor/filesystem}. Because it lives inside our
 * own private storage, we can open it directly with our own
 * {@link ContentResolver} and never expose it to another application.
 *
 * The alternative — converting the source to a {@code content://} URI and passing
 * it to DocumentsUI with {@code FLAG_GRANT_READ_URI_PERMISSION} — was rejected: the
 * app's {@code file_paths.xml} happens to declare
 * {@code <cache-path path="."/>}, so it would work today, but it would make the
 * export depend on that provider configuration staying permissive, and it would
 * hand a readable handle on our cache to a third-party UI for no benefit. Reading
 * locally and writing only to the SAF destination keeps the grant surface at the
 * minimum: the only URI crossing a process boundary is the output document, and
 * DocumentsUI grants us write access to it itself when it returns the result.
 */
@CapacitorPlugin(name = "DocumentSaver")
public class DocumentSaverPlugin extends Plugin {

    private static final String TAG = "DocumentSaver";

    /** Error code for "the user dismissed the picker" — must match filter_writer.ts. */
    private static final String ERR_SAVE_CANCELED = "SAVE_CANCELED";
    /** Message that pairs with {@link #ERR_SAVE_CANCELED}; matched verbatim in JS. */
    private static final String MSG_SAVE_CANCELED = "Save canceled";

    private static final String ERR_INVALID_SOURCE = "SAVE_INVALID_SOURCE";
    private static final String ERR_SOURCE_UNREADABLE = "SAVE_SOURCE_UNREADABLE";
    private static final String ERR_NO_DESTINATION = "SAVE_NO_DESTINATION";
    private static final String ERR_COPY_FAILED = "SAVE_COPY_FAILED";
    private static final String ERR_BUSY = "SAVE_IN_PROGRESS";

    private static final String DEFAULT_MIME_TYPE = "application/octet-stream";
    private static final int COPY_BUFFER_SIZE = 64 * 1024;

    /**
     * A save is in flight between {@link #saveFile} and its activity callback.
     * Capacitor discards the previous saved call when a new one is launched, so a
     * second concurrent request would strand the first promise forever; refusing it
     * up front keeps the renderer's {@code await} from hanging.
     *
     * Only touched from the bridge thread (plugin calls) and the executor thread
     * (callback), hence {@code volatile}.
     */
    private volatile boolean saveInProgress = false;

    /**
     * Single worker for the streaming copy. One thread is enough because
     * {@link #saveInProgress} already serialises saves, and a named thread makes the
     * copy visible in a thread dump.
     */
    private final ExecutorService copyExecutor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "DocumentSaver-copy");
        thread.setDaemon(true);
        return thread;
    });

    @PluginMethod
    public void saveFile(PluginCall call) {
        String sourceUriString = call.getString("sourceUri");
        String suggestedName = call.getString("suggestedName");
        String mimeType = call.getString("mimeType");

        if (sourceUriString == null || sourceUriString.trim().isEmpty()) {
            call.reject("sourceUri is required", ERR_INVALID_SOURCE);
            return;
        }
        if (suggestedName == null || suggestedName.trim().isEmpty()) {
            call.reject("suggestedName is required", ERR_INVALID_SOURCE);
            return;
        }
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = DEFAULT_MIME_TYPE;
        }

        if (saveInProgress) {
            call.reject("Another save is already in progress", ERR_BUSY);
            return;
        }

        Uri sourceUri;
        try {
            sourceUri = Uri.parse(sourceUriString);
        } catch (Exception ex) {
            call.reject("Could not parse sourceUri: " + sourceUriString, ERR_INVALID_SOURCE, ex);
            return;
        }

        // Fail before showing a picker the user cannot complete: a source we cannot
        // open must reject now, not after they have chosen a destination.
        try {
            InputStream probe = openSourceStream(sourceUri);
            if (probe == null) {
                call.reject("Could not open source: " + sourceUriString, ERR_SOURCE_UNREADABLE);
                return;
            }
            probe.close();
        } catch (Exception ex) {
            call.reject("Could not open source: " + sourceUriString, ERR_SOURCE_UNREADABLE, ex);
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No current activity to launch the file picker", ERR_NO_DESTINATION);
            return;
        }

        Log.i(TAG, "saveFile: launching picker, suggestedName=" + suggestedName + ", mimeType=" + mimeType
                + ", sourceUri=" + sourceUri);

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, suggestedName);

        saveInProgress = true;
        try {
            // startActivityForResult + @ActivityCallback: the promise must stay pending
            // until the user actually picks a destination, so the callback receives the
            // PluginCall Capacitor saved for us (bridge.getSavedCall(lastPluginCallId)).
            startActivityForResult(call, intent, "onDocumentPicked");
        } catch (Exception ex) {
            saveInProgress = false;
            call.reject("Could not launch the file picker", ERR_NO_DESTINATION, ex);
        }
    }

    /**
     * Receives the SAF result. Called by Capacitor on the main thread with the
     * {@link PluginCall} that was saved when the picker was launched.
     */
    @ActivityCallback
    private void onDocumentPicked(PluginCall call, ActivityResult result) {
        if (call == null) {
            // Nothing to resolve: the call outlived its callback id (e.g. the WebView
            // was destroyed while the picker was open). Nothing useful can be done.
            Log.w(TAG, "onDocumentPicked: no saved PluginCall, dropping result");
            saveInProgress = false;
            return;
        }

        if (result.getResultCode() != Activity.RESULT_OK) {
            Log.i(TAG, "onDocumentPicked: user canceled (resultCode=" + result.getResultCode() + ")");
            saveInProgress = false;
            // Exact code + message that isSaveCanceledError() looks for. With the code
            // present the renderer treats this as a deliberate cancel: it logs at info
            // level and rethrows instead of surfacing an error dialog.
            call.reject(MSG_SAVE_CANCELED, ERR_SAVE_CANCELED);
            return;
        }

        Intent data = result.getData();
        Uri destination = data != null ? data.getData() : null;
        if (destination == null) {
            Log.w(TAG, "onDocumentPicked: RESULT_OK but no destination URI");
            saveInProgress = false;
            call.reject("The file picker returned no destination", ERR_NO_DESTINATION);
            return;
        }

        String sourceUriString = call.getString("sourceUri");
        Uri sourceUri = sourceUriString != null ? Uri.parse(sourceUriString) : null;
        if (sourceUri == null) {
            saveInProgress = false;
            call.reject("sourceUri is required", ERR_INVALID_SOURCE);
            return;
        }

        Log.i(TAG, "onDocumentPicked: copying " + sourceUri + " -> " + destination);

        // Copy off the main thread: the payload is a session backup and can be tens
        // of megabytes, which must not block the UI while we write it.
        copyExecutor.execute(() -> copyToDestination(call, sourceUri, destination));
    }

    private void copyToDestination(PluginCall call, Uri sourceUri, Uri destination) {
        long totalBytes = 0;
        boolean success = false;
        long startedAt = System.currentTimeMillis();

        try (InputStream in = openSourceStream(sourceUri)) {
            if (in == null) {
                throw new FileNotFoundException("Could not open source: " + sourceUri);
            }
            try (OutputStream out = openDestinationStream(destination)) {
                if (out == null) {
                    throw new FileNotFoundException("Could not open destination: " + destination);
                }
                byte[] buffer = new byte[COPY_BUFFER_SIZE];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    totalBytes += read;
                }
                out.flush();
            }
            success = true;
        } catch (Exception ex) {
            Log.e(TAG, "copy failed after " + totalBytes + " bytes", ex);
            // Best effort: do not leave a truncated file behind in the user's folder.
            deleteDestinationQuietly(destination);
            saveInProgress = false;
            call.reject("Failed to save the file: " + ex.getMessage(), ERR_COPY_FAILED, ex);
            return;
        } finally {
            if (!success) {
                saveInProgress = false;
            }
        }

        saveInProgress = false;

        String displayName = queryDisplayName(destination);
        Log.i(TAG, "copy succeeded: " + totalBytes + " bytes in " + (System.currentTimeMillis() - startedAt)
                + " ms -> " + destination + (displayName != null ? " (name=" + displayName + ")" : ""));

        JSObject result = new JSObject();
        // The renderer feeds this into handlePostWrite({ uri }), so it must be the
        // destination the user actually selected, not a synthesised one.
        result.put("uri", destination.toString());
        if (displayName != null) {
            // Extra key: harmless for the typed JS interface, useful in logs.
            result.put("name", displayName);
        }
        call.resolve(result);
    }

    /**
     * Opens {@code sourceUri} for reading, supporting both forms the renderer can
     * produce:
     *
     * <ul>
     *   <li>{@code file://} — what {@code @capacitor/filesystem} returns from
     *       {@code writeFile} on Android (it returns the raw file URI, not a
     *       {@code _capacitor_file_} web URL). The path points into this app's own
     *       cache directory, and reading our own files through our own
     *       {@link ContentResolver} needs no permission and does not trip the
     *       Android 7+ {@code FileUriExposedException} rule, which only fires when a
     *       {@code file://} URI is handed to another app — never happens here.</li>
     *   <li>{@code content://} — accepted in case a caller ever passes one (e.g. a
     *       re-export of a previously chosen document); the resolver already holds
     *       the necessary grant.</li>
     * </ul>
     */
    private InputStream openSourceStream(Uri sourceUri) throws IOException {
        String scheme = sourceUri.getScheme();

        if (scheme == null) {
            // A bare path is treated as a local file path.
            return new java.io.FileInputStream(sourceUri.toString());
        }
        if (ContentResolver.SCHEME_FILE.equalsIgnoreCase(scheme)) {
            String path = sourceUri.getPath();
            if (path == null) {
                throw new FileNotFoundException("file:// URI without a path: " + sourceUri);
            }
            return new java.io.FileInputStream(path);
        }
        // content:// (and anything else a provider can serve) goes through the resolver.
        return getContext().getContentResolver().openInputStream(sourceUri);
    }

    private OutputStream openDestinationStream(Uri destination) throws FileNotFoundException {
        // "w" truncates: ACTION_CREATE_DOCUMENT guarantees the document is new or was
        // confirmed by the user, so overwriting is the expected semantics.
        return getContext().getContentResolver().openOutputStream(destination, "w");
    }

    /**
     * Removes a partially written document after a failed copy. Purely cosmetic for
     * providers that refuse deletion (Downloads), so failures are swallowed.
     */
    private void deleteDestinationQuietly(Uri destination) {
        try {
            if (DocumentsContract.isDocumentUri(getContext(), destination)) {
                DocumentsContract.deleteDocument(getContext().getContentResolver(), destination);
            } else {
                getContext().getContentResolver().delete(destination, null, null);
            }
        } catch (Exception ex) {
            Log.w(TAG, "could not clean up partial document " + destination + ": " + ex.getMessage());
        }
    }

    /**
     * Reads the destination's display name for logging. Confirms the document really
     * exists where the user put it, which is the useful half of end-to-end evidence.
     */
    private String queryDisplayName(Uri destination) {
        try (Cursor cursor = getContext().getContentResolver()
                .query(destination, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) {
                    return cursor.getString(index);
                }
            }
        } catch (Exception ex) {
            Log.w(TAG, "could not query display name for " + destination + ": " + ex.getMessage());
        }
        return null;
    }

    @Override
    protected void handleOnDestroy() {
        saveInProgress = false;
        copyExecutor.shutdownNow();
    }
}
