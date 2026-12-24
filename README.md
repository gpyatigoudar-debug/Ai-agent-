# Aether Studio

**Aether Studio** is a native Android AI workspace built with **Kotlin** and **Jetpack Compose** (Material Design 3). It brings text chat, image generation, voice synthesis, a live 3D talking AI avatar, an unlimited chunked Live Text Reader, local Vault organization, and a live analytics & customer Q&A chart together in one dark-mode app.

> **Note:** This is a standalone native Android project (`com.aistudio.aetherstudio.kxzpqt`). It is not a web app and does not require an active AI Studio connection to edit, inspect, or build locally.

---

## Features

- **Studio Chat** — Multi-mode AI chat (`Fast`, `Balanced`, `Deep Thinking`) with personas, multimodal photo attachment, voice dictation, copy/export (Markdown), and direct playback in the Live Text Reader.
- **Image Studio** — Generate and edit images using 8 aspect ratios and `1K`–`4K` resolution options, reference photo picker, PNG export, and share links. *(Requires Google Sign-In.)*
- **Voice Studio & 3D AI Avatar** — Interactive drag-to-orbit 3D AI head with talking lip-sync animation, speech synthesis (`0.6x–2.0x` speed, `0.7–1.5` pitch), WAV export, live voice chat, and offline **Demo Mode** mic/speaker check with live dB meter.
- **Live Text Reader** — Modal sheet with embedded 3D talking avatar, sentence-by-sentence highlighting, auto-scroll, previous/play-stop/next controls, and chunked TTS playback for long text.
- **Local Vault** — Offline-first Room (SQLite) storage organized into custom color-coded folders and tags, search/filtering, starring, Markdown/TXT/JSON/CSV export, and optional cloud mirroring. *(Requires Google Sign-In.)*
- **Live Insights & Customer Q&A** — Live activity chart with generated images pinned to chart nodes, spotlight preview, modality breakdown, topic distribution, and a Customer Questions Desk with CSV/Markdown export.
- **Guest Mode (No Login Required)** — Tap **Continue as Guest** on the sign-in screen to use AI Chat, Voice Studio, 3D avatar, Live Text Reader, and session-only Q&A without signing in. Nothing is saved locally or to the cloud in Guest Mode, and image/video creation, Vault saving, folders, tags, exports, and share links stay locked behind Google Sign-In.
- **5 Customizable Dark Themes** — *Obsidian Cyan*, *Carbon Amber*, *Graphite Emerald*, *Nebula Violet*, and *Titanium Slate*.
- **Adaptive Layouts** — Automatically adjusts across form factors:
  - **Phone (`< 600dp`):** Bottom `NavigationBar`
  - **Tablet (`600–839dp`):** Side `NavigationRail`
  - **Desktop / Expanded (`≥ 840dp`):** Side `NavigationRail` + main workspace + persistent Companion Pane (3D Avatar, Live Text Reader shortcut, mini chart & latest image)

---

## Requirements

- **Android Studio** (recommended latest stable version)
- **Android SDK 37** (`compileSdk = 37`, `targetSdk = 37`, `minSdk = 24`)
- **JDK 11** or newer (bundled with Android Studio)
- An Android Emulator or physical Android device (API 24+)

> **Can I run this directly in VS Code?**
> You can view and edit all files in VS Code, but pressing **Run** inside VS Code will not launch an Android app by itself. Install Android Studio / the Android SDK first, then either run from Android Studio or build from VS Code's terminal using Gradle commands below.

---

## Quick Start (Local Setup)

### 1. Open the Project
Clone or extract this repository, then open the root folder (`Aether Studio`) in **Android Studio** and allow Gradle to sync.

### 2. Create a Local Debug Keystore
`debug.keystore` is excluded by `.gitignore`, so generate one in the project root before building a debug APK (or change `debugConfig` in `app/build.gradle.kts` to use Android Studio's default debug signing):

```bash
keytool -genkeypair -v \
  -keystore debug.keystore \
  -storepass android \
  -alias androiddebugkey \
  -keypass android \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=Android Debug,O=Android,C=US"
```

### 3. Build & Install

**Using Android Studio:**
1. Select an emulator or USB-connected Android device.
2. Click **Run ▶**.

**Using Terminal (VS Code / macOS / Linux):**
```bash
./gradlew :app:assembleDebug
./gradlew :app:installDebug
```

**Using Terminal (Windows PowerShell / CMD):**
```powershell
.\gradlew.bat :app:assembleDebug
.\gradlew.bat :app:installDebug
```

The compiled debug APK is written to:
```text
app/build/outputs/apk/debug/app-debug.apk
```

### 4. Run Local Unit Tests (Optional)
```bash
./gradlew :app:testDebugUnitTest
```

---

## Working Without a Cloud Connection (Offline / Standalone)

The following features run directly on-device with no internet connection or backend required:

- **Voice Demo Mode** (microphone level/dB check, echo check, speaker test)
- **Live Text Reader** & **Android Text-to-Speech (TTS)**
- **3D Talking AI Avatar** (drag-to-orbit animation reacts to mic & TTS playback)
- **Customizable Dark Themes** & voice speed/pitch settings (stored via DataStore)
- **Local Vault Viewing & Offline Queue** (cached in Room SQLite for previously signed-in sessions)

---

## Optional: Connecting Your Own Firebase Project

Cloud sync, Google Sign-In, share links, and Gemini AI requests use **Firebase Auth**, **Cloud Firestore**, **Firebase App Check**, and **Firebase AI Logic** (no hardcoded API keys are stored in source code).

To connect your own independent Firebase project:

1. Create a project in the [Firebase Console](https://console.firebase.google.com/).
2. Register an Android app with package name:
   ```text
   com.aistudio.aetherstudio.kxzpqt
   ```
3. Add your local debug keystore's **SHA-1** and **SHA-256** fingerprints under **Project Settings → Your Android app** (required for Google Sign-In):
   ```bash
   keytool -list -v -keystore debug.keystore -alias androiddebugkey -storepass android
   ```
4. Enable **Authentication → Google**, **Cloud Firestore**, **Firebase App Check**, and **Firebase AI Logic**.
5. Download your `google-services.json` and place it at:
   ```text
   app/google-services.json
   ```
6. Update `app/src/main/res/values/firebase_applet_config.xml` with your Firestore database ID and App Check reCAPTCHA site key.
7. Deploy `firestore.rules` to your Firebase project:
   ```bash
   firebase deploy --only firestore:rules
   ```

---

## Project Structure

```text
.
├── app/
│   ├── build.gradle.kts              # Android module config, dependencies, signing
│   ├── google-services.json          # Firebase config (replace with your own if self-hosting)
│   └── src/main/
│       ├── AndroidManifest.xml       # Permissions (Internet, Network State, Mic) & FileProvider
│       ├── java/com/example/
│       │   ├── MainActivity.kt       # Adaptive shell (mobile/tablet/desktop) & guest/auth routing
│       │   ├── core/                 # Auth, App Check, network monitor, export/share helpers
│       │   ├── data/
│       │   │   ├── ai/               # GeminiStudioService (chat, image gen, Q&A)
│       │   │   ├── audio/            # VoiceEngine (chunked TTS reader, STT, dB mic check)
│       │   │   ├── local/            # Room entities, DAO, database
│       │   │   ├── remote/           # CloudSyncRepository & Firestore models
│       │   │   ├── ThemePreferences.kt
│       │   │   └── WorkspaceRepository.kt
│       │   ├── ui/
│       │   │   ├── components/       # Ai3DAvatar, TextReaderSheet, LiveCharts, Settings & Share dialogs
│       │   │   ├── screens/          # Auth, Chat, Imagine, Voice, Vault, Insights
│       │   │   └── theme/            # 5 dark-mode palettes, typography, shapes
│       │   └── viewmodel/
│       │       └── WorkspaceViewModel.kt
│       └── res/                      # Fonts, drawables, adaptive icons, strings, XML configs
├── firestore.rules                   # Zero-trust Firestore security rules
├── firestore.test.js                 # Local Firestore rules test suite
├── firebase-blueprint.json           # Firestore schema overview
├── gradle/libs.versions.toml         # Version catalog (AGP 9.1.1, Kotlin 2.4.21, Compose BOM)
└── settings.gradle.kts
```

---

## Key Tech Stack

| Layer | Technology |
| --- | --- |
| Language & UI | Kotlin 2.4.21, Jetpack Compose, Material Design 3 |
| Architecture | MVVM (`ViewModel`, `StateFlow`, `collectAsStateWithLifecycle`) |
| Local Storage | Room 2.7.0 (SQLite), DataStore Preferences 1.1.7 |
| Cloud & Auth | Firebase BOM 35.1.0, Auth + Credential Manager (Google Sign-In), Firestore |
| AI & Security | Firebase AI Logic, Firebase App Check |
| Media & Audio | Coil 2.7.0, Android `TextToSpeech`, `SpeechRecognizer`, `AudioRecord` |

---

## Troubleshooting

- **Missing `debug.keystore` error:** Run the `keytool` command from Step 2 in the project root directory.
- **SDK 37 not found:** Open **Android Studio → Settings → Languages & Frameworks → Android SDK** and install SDK Platform 37 (or lower `compileSdk`/`targetSdk` locally if needed).
- **Google Sign-In fails on a local build:** Verify that the SHA-1 fingerprint of the keystore signing your APK is registered in your Firebase project settings.
- **Microphone / voice check unavailable:** Grant the Microphone permission when prompted, and note that some emulators require enabling virtual microphone input in emulator settings.
