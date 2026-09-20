package jfyt.chatbox.app;

import android.os.Bundle;
import android.util.Log;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Capacitor 7 discovers plugins from the generated asset
     * {@code capacitor.plugins.json} (see {@code com.getcapacitor.PluginManager},
     * which loads that file in {@code BridgeActivity.onCreate} and reflects each
     * {@code classpath} into a plugin instance). That file lists only npm-installed
     * plugins, so a plugin living in this app module is never found automatically and
     * has to be registered explicitly.
     *
     * {@code registerPlugin} only appends to {@code bridgeBuilder}, and that builder
     * is constructed as a field initialiser of {@code BridgeActivity}, which runs
     * before this method is entered — so registering ahead of {@code super.onCreate}
     * is safe and is the documented Capacitor pattern for local plugins.
     */
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DocumentSaverPlugin.class);
        super.onCreate(savedInstanceState);
        Log.i("MainActivity", "DocumentSaver plugin registered");
    }
}
