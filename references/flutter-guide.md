# Flutter & Mobile Capture Guide

`capture-mobile.mjs` supports three capture modes so design reviews work whether you have a live emulator/device or only headless Flutter tests.

## 1. Android Emulator or Physical Device (`adb`)

Ensure the emulator or device is booted and displaying the target screen:

```bash
node ./scripts/capture-mobile.mjs \
  --mode adb \
  --out <roundDir>/screens/profile.png \
  --elements-out <roundDir>/screens/profile.elements.json
```

* Pass `--device <serial>` if multiple devices are attached (`adb devices`).
* `--elements-out` runs `uiautomator dump` in the background (best-effort) and maps clickable/named widgets to `%` bounding boxes.
* Note: for Flutter apps, enable `Semantics` or `debugSemanticDebugger` / `Semantics(identifier: ...)` on key widgets if you want rich resource-id/label matching in `uiautomator`.

## 2. Flutter Headless Golden Capture (`--mode file`)

If no emulator is running, render the screen via a Flutter widget/golden test (`matchesGoldenFile('goldens/profile.png')`) and run:

```bash
flutter test --update-goldens test/design_review_goldens_test.dart
```

Then register the generated PNG into the review round:

```bash
node ./scripts/capture-mobile.mjs \
  --mode file \
  --src test/goldens/profile.png \
  --out <roundDir>/screens/profile.png
```

Tip: set `Device` size in the golden test via `tester.view.physicalSize = const Size(390, 844); tester.view.devicePixelRatio = 1.0;` (or `3.0` for crisp retina screenshots).

## 3. Flutter Web (`capture-web.mjs`)

For Flutter Web (`flutter run -d web-server --web-port 8080` or `flutter build web`), use `capture-web.mjs` with `--width 390 --height 844` (or desktop `1440×900`) and `--wait 1500` so CanvasKit/Skwasm finishes rendering its first frame.

## 4. iOS Simulator (macOS only)

```bash
node ./scripts/capture-mobile.mjs \
  --mode ios \
  --device booted \
  --out <roundDir>/screens/profile.png
```
