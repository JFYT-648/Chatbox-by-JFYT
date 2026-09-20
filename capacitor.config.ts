import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Capacitor configuration for the Android build of this fork.
 *
 * Upstream keeps no native project in the repository: `android/` and `ios/` were
 * committed up to v1.15.4 and dropped afterwards, so the platform directory is
 * generated with `npx cap add android` and this file carries the settings that
 * used to live inside it. `pnpm mobile:sync:android` builds the renderer into
 * `webDir` and copies it into the generated project.
 *
 * Identity deliberately matches the Windows build, which uses
 * `appId: jfyt.chatbox.app` in electron-builder.yml. Windows is forced to that
 * exact string; Android additionally requires it to be a valid Java package, and
 * `jfyt.chatbox.app` already is one, so the two platforms agree verbatim. The
 * shared identifier is also what isolates this build from the official Chatbox
 * app on a device: Android derives both the install identity and the private
 * data directory (`/data/data/<applicationId>/`) from it.
 *
 * Do not take the `appId` rename lightly once a build has shipped. The WebView
 * origin decides which localStorage / IndexedDB data the app can see, and the
 * applicationId decides which private directory holds the SQLite database, so
 * changing either makes existing on-device data unreachable.
 */
const config: CapacitorConfig = {
  appId: 'jfyt.chatbox.app',
  appName: 'Chatbox by JFYT',
  webDir: 'release/app/dist/renderer',

  server: {
    /**
     * Pinned on purpose — do not remove.
     *
     * `androidScheme` sets the origin the WebView serves the app from, and the
     * origin is what key-value storage, IndexedDB and (through
     * `@capacitor-community/sqlite`) the WebView-side database identity hang
     * off. Capacitor 5 shipped `http` and Capacitor 6 changed the default to
     * `https`, which silently moved every user's data to a new origin. Writing
     * the value down keeps that class of surprise out of a future Capacitor
     * upgrade.
     *
     * `https` (the Capacitor 7 default) rather than upstream's `http`: upstream
     * pinned `http` only to reverse the Capacitor 6 change for installs that had
     * already stored data under it. This build has never shipped under any
     * origin and is isolated from the official app by `appId`, so there is
     * nothing to preserve, and `https` keeps the origin a secure context.
     */
    androidScheme: 'https',

    /**
     * Allows plain-HTTP endpoints, which the model providers need: `localhost`
     * would otherwise be the only reachable host. Users point model settings at
     * LAN addresses such as `http://192.168.1.x:11434` for Ollama or LM Studio,
     * and Android blocks cleartext traffic by default from API 28 onward.
     */
    cleartext: true,

    /**
     * Let Capacitor handle the system-bar margins under Android 15's forced
     * edge-to-edge.
     *
     * `targetSdk 35` means Android 15 lays the window out behind the status bar
     * and the gesture bar whether we ask for it or not. Capacitor 7's default
     * here is `disable`, which measured out as: the WebView keeps
     * `window.innerHeight` at the full 904 CSS px even while the IME is shown
     * (`mInputIsViewShown=true`), so a bottom sheet declared as
     * `fixed bottom-0` / `max-h-[85vh]` stays put and the keyboard simply covers
     * its buttons.
     *
     * `auto` (not `force`) is the documented value for exactly this case: it
     * applies the adjustment on Android 15 when
     * `windowOptOutEdgeToEdgeEnforcement` is absent, i.e. when the system is
     * forcing edge-to-edge, and stays out of the way elsewhere. Capacitor 8 is
     * scheduled to make `auto` the default.
     */
    adjustMarginsForEdgeToEdge: 'auto',
  },

  ios: {
    scheme: 'Chatbox by JFYT',
  },

  plugins: {
    /**
     * The renderer paints its own startup splash (`.splash-screen` in
     * `src/renderer/index.html`) and calls `SplashScreen.hide()` from
     * `src/renderer/index.tsx` once the app is ready, so the native splash must
     * not auto-hide early — otherwise the bare WebView flashes white before the
     * renderer's first paint.
     *
     * No `androidSplashResourceName`: the generated project has no custom splash
     * drawables, so the plugin falls back to the platform default instead of
     * referencing a resource that does not exist.
     */
    SplashScreen: {
      launchAutoHide: false,
    },

    /**
     * Make the Android keyboard actually shrink the WebView.
     *
     * Without this the IME never resizes the viewport, so anything anchored to the
     * bottom of the viewport ends up underneath the keyboard. Measured on the Redmi /
     * Android 15 target: `mIsInputViewShown=true` while `window.innerHeight` stayed at
     * the full 904 CSS px, and a bottom sheet declared as `fixed bottom-0` /
     * `max-h-[85vh]` therefore kept its geometry and had its buttons covered.
     *
     * Why the manifest alone is not enough: the activity runs edge-to-edge (the window
     * reports `EDGE_TO_EDGE_ENFORCED` and `DRAWS_SYSTEM_BAR_BACKGROUNDS`) because
     * `targetSdk 35` forces it on Android 15, so the IME arrives as an inset to consume
     * rather than as a window resize. `android:windowSoftInputMode="adjustResize"` is
     * still declared in AndroidManifest.xml — it is correct and harmless — but it does
     * not move the viewport in this configuration.
     *
     * The plugin documents this option as the workaround for exactly that case: it
     * resizes the WebView even when the app is drawing behind the status bar.
     */
    Keyboard: {
      resizeOnFullScreen: true,
    },
  },
}

export default config
