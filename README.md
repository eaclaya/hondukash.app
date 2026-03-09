# HonduKash App

React Native mobile app for HonduKash built with Expo SDK 54, Expo Router, WatermelonDB (offline-first), and Zustand.

## Tech Stack

- **Framework**: Expo SDK 54 / React Native 0.81
- **Navigation**: Expo Router (file-based)
- **Local DB**: WatermelonDB (offline-first with sync)
- **State**: Zustand
- **Auth**: Token-based (stored in Expo SecureStore)
- **Validation**: Zod
- **HTTP**: Axios with tenant-aware interceptors
- **Language**: TypeScript (strict)

## Project Structure

```
src/
├── api/            # Axios client, auth, and sync API calls
├── app/            # Expo Router screens
│   ├── (auth)/     # Login and tenant selection
│   └── (tabs)/     # Main tab screens
│       ├── products/
│       ├── clients/
│       ├── invoices/
│       └── settings/
├── db/             # WatermelonDB schema, migrations, and models
├── hooks/          # React hooks (useAuth, useSync, useProducts, etc.)
├── shared/         # Types, schemas, and utilities
├── stores/         # Zustand stores (auth, sync, invoice-draft)
└── sync/           # Sync engine, pull/push logic, conflict resolver
```

## Prerequisites

- Node.js >= 18
- npm or yarn
- For iOS: macOS with Xcode installed
- For Android: Android Studio with an emulator or physical device
- [EAS CLI](https://docs.expo.dev/eas/) for production builds: `npm install -g eas-cli`

> **Note**: This project uses WatermelonDB which requires native modules. **Expo Go will not work.** You need a development build.

## Development Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Generate native projects

WatermelonDB requires native code, so you must prebuild before running:

```bash
npx expo prebuild
```

This generates the `/ios` and `/android` directories.

### 3. Run the development build

**iOS** (requires macOS + Xcode):

```bash
npx expo run:ios
```

**Android** (requires Android Studio / emulator):

```bash
npx expo run:android
```

**Web** (limited — WatermelonDB not supported):

```bash
npx expo start --web
```

### 4. Start Metro bundler only

If you already have the native app installed on a device/simulator:

```bash
npx expo start
```

Then press `i` for iOS or `a` for Android.

## Backend Configuration

The app uses a multi-tenant architecture. Each tenant provides their own API domain at login. The domain is stored securely on device and injected into all API requests via Axios interceptors.

No `.env` file is needed — the tenant domain is configured at runtime through the tenant selection screen.

## Production Builds

### Using EAS Build (Recommended)

#### 1. Install EAS CLI

```bash
npm install -g eas-cli
```

#### 2. Log in to your Expo account

```bash
eas login
```

#### 3. Configure EAS

```bash
eas build:configure
```

This creates an `eas.json` file. A recommended configuration:

```json
{
  "cli": {
    "version": ">= 3.0.0"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal"
    },
    "preview": {
      "distribution": "internal"
    },
    "production": {}
  },
  "submit": {
    "production": {}
  }
}
```

#### 4. Build for production

**iOS**:

```bash
eas build --platform ios --profile production
```

**Android**:

```bash
eas build --platform android --profile production
```

**Both platforms**:

```bash
eas build --platform all --profile production
```

### 5. Submit to stores

**Apple App Store**:

```bash
eas submit --platform ios
```

**Google Play Store**:

```bash
eas submit --platform android
```

### Local Production Build (Alternative)

If you prefer building locally instead of using EAS cloud:

**Android APK/AAB**:

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

**iOS** (requires macOS + Xcode + Apple Developer account):

```bash
npx expo prebuild --platform ios
```

Then open `ios/hondukashmobile.xcworkspace` in Xcode and archive.

## Key Features

- **Offline-first**: All data is stored locally with WatermelonDB. The app works without internet.
- **Background sync**: Pull-then-push sync model. Server changes are fetched first, then local changes are pushed.
- **Multi-tenant**: Each user connects to their own tenant API domain.
- **Secure storage**: Auth tokens and tenant credentials are stored in Expo SecureStore (Keychain on iOS, EncryptedSharedPreferences on Android).

## Useful Commands

| Command                           | Description                             |
| --------------------------------- | --------------------------------------- |
| `npx expo start`                  | Start Metro bundler                     |
| `npx expo run:ios`                | Build and run on iOS                    |
| `npx expo run:android`            | Build and run on Android                |
| `npx expo prebuild`               | Generate native projects                |
| `npx expo prebuild --clean`       | Regenerate native projects from scratch |
| `eas build --profile development` | Create a development build via EAS      |
| `eas build --profile production`  | Create a production build via EAS       |
| `npx expo install --check`        | Check for dependency version mismatches |
