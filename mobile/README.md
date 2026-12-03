# Cyber Suraksha Flutter app

The Android, iOS and macOS app opens the same Next.js portal as the browser.
Use the top menu to switch among Citizen portal, Officer console, Escalations and
Bank desk. The native citizen demo is available from the connection error screen
and on Flutter targets without a system WebView.

## Run on this Mac

1. Start the seeded API on port 8000 using [the backend setup](../api/README.md).
2. From the web directory, start the portal. The proxy keeps browser and WebView
   API requests on the portal's origin.

   ```sh
   API_PROXY_TARGET=http://127.0.0.1:8000 NEXT_PUBLIC_API_URL=/backend npm run dev -- --hostname 127.0.0.1 --port 3000
   ```

3. From the mobile directory, run the app. On this Mac Flutter is installed at
   `~/development/flutter/bin/flutter`.

   ```sh
   flutter pub get
   flutter run -d macos
   ```

The portal defaults to `http://localhost:3000` on macOS and the iOS simulator,
and `http://10.0.2.2:3000` on the Android emulator. Use
`--dart-define=WEB_URL=<url>` to change it. The Android overlay calls the API
directly. Its defaults are port 8000 on the same respective hosts. Set
`--dart-define=API_URL=<url>` to change it and
`--dart-define=DEMO_USER_ID=<id>` if your seed uses a different citizen ID.
To use a physical Android device over USB with the loopback-only demo servers:

```sh
adb reverse tcp:3000 tcp:3000
adb reverse tcp:8000 tcp:8000
flutter run --dart-define=WEB_URL=http://127.0.0.1:3000 --dart-define=API_URL=http://127.0.0.1:8000
```

An Android build needs the Android SDK and the Flutter template's NDK package.
Review and accept the required SDK licenses in Android Studio or with
`flutter doctor --android-licenses`. Keep the demo API and portal private and use
synthetic data.

## Activate the Android overlay

1. Install and open the Android build. Tap the robot icon in the top bar and
   choose **Open Android settings**. Under **Default apps → Digital assistant app**,
   choose **Cyber Suraksha**. Enable screen context if your phone offers that
   setting.
2. Open a test message in another app. Hold Home if that opens the assistant on
   your phone, or use the configured corner swipe or power-button shortcut.
   The gesture depends on your phone. On supported Pixels, the power-button
   option is under **Settings → System → Gestures → Press and hold power button**.
3. Ask a question in the overlay. Turn on **Include reviewed screen text** to
   review, edit, and send the excerpt Android shared. You can also paste or
   describe the message and reply to follow-up questions in the same overlay.

Android shares text from supported apps. When it provides a screenshot, ML Kit
can read Latin-script text on the device. Screenshot images stay on the device.
Protected screens may provide no content. The API receives messages and
selections you send. With an Anthropic key the API can use Claude to generate
guidance. The checker and rule-based questions work without a key.
