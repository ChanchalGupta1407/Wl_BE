# Workleisure: Mobile Core Architecture 

The Workleisure mobile application is a hybrid cross-platform app built with **Flutter**. It primarily serves as a high-performance WebView wrapper for the platform's feature portals, enhanced with native capabilities like QR scanning and cross-platform file handling.

## 1. Hybrid Architecture: WebView Core
The app's heart is the `WorkLisureWebView` component (`lib/home_page.dart`), utilizing `webview_flutter`.

*   **Platform Support:** Optimized controllers for both `WebKit` (iOS) and `AndroidWebViewController`.
*   **User Agent:** Identifies as `WorkLisureMobile` internally to allow the backend/frontend to serve mobile-specific UI tweaks.
*   **State Preservation:** Uses a `PopScope` to handle native back-button gestures, allowing users to navigate back through the WebView history before exiting the app.

## 2. Native Bridge (JavaScript Channels)
The bridge between the Web environment and native hardware is handled via two primary `JavaScriptChannels`:

### 2.1 QR Scanner (`FlutterScanner`)
*   **Trigger:** The web frontend calls `window.FlutterScanner.postMessage('scan_qr')`.
*   **Native Action:** Launches a native `QRScannerScreen` using `mobile_scanner`.
*   **Callback:** Once a QR code is detected, the result is passed back to the web context via `window.onQRCodeScanned(resultUrl)`.

### 2.2 Receipt Downloader (`FlutterDownload`)
*   **Trigger:** Web context sends a JSON payload containing `data` (base64 PDF) and `fileName`.
*   **Native Action:** Decodes bytes and saves to the device's `Download` directory (Android) or `ApplicationDocumentsDirectory` (iOS). 
*   **Feedback:** Provides a native SnackBar with a "Open" action leveraging `open_filex`.

## 3. Environment & Debugging
The app is designed for multi-environment development:

*   **Environment Selector:** In **Debug mode**, the app launches a `EnvironmentSelectorScreen`. This allows developers to point the WebView to `localhost` (10.0.2.2), `Dev`, `Stage`, or a custom URL.
*   **Console Mirroring:** In Debug builds, the app injects a JS snippet that captures `console.log/warn/error` from the WebView and mirrors them to the Flutter debug console (and native SnapBars for errors).
*   **Auto-Updates:** Integrates `in_app_update` (Android Play Store) to ensure users are on the latest stable native build.

## 4. Native Permissions (`permission_handler`)
The app requests permissions JIT (Just-In-Time) rather than at startup:
*   **Location:** Requested when the WebView triggers a Geolocation prompt.
*   **Files:** Requested when the user triggers an `<input type="file">` for GST certificates or profile images.
