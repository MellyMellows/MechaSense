# MechaSense

Expo SDK 54 app for on-device engine audio analysis (FFT, MFCC, bundled linear classifier). Use **Expo Go** from the App Store or Play Store (version **54.x**).

## Requirements

- [Node.js](https://nodejs.org/) 20 LTS or newer
- npm (comes with Node)
- Phone with **Expo Go** supporting SDK **54**

## Clone and run

```bash
git clone https://github.com/your-username/MechaSense.git
cd MechaSense
npm install
npm start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS).

Clear Metro cache if the bundle looks stale:

```bash
npx expo start --clear
```

## Scripts

| Command | Purpose |
|---------|---------|
| `npm start` | Start Expo dev server (Expo Go) |
| `npm test` | Run audio/ML unit tests (Node) |
| `npm run doctor` | Check Expo SDK dependency alignment |

## Project layout

- `App.jsx` — root component with locale boot gate
- `index.js` — Expo entry
- `src/audio/` — recording, decode, FFT/MFCC pipeline
- `src/ml/` — bundled linear classifier + diagnostics
- `src/screens/` — Listen, Upload, History, Settings

## Notes

- `npm install` runs a postinstall script that patches local Expo CLI when the Expo API is unreachable.
- **New Architecture is disabled** (`newArchEnabled: false` in `app.json`) for reliable Expo Go use.
- Mic capture records ~3.5s mono at 44.1 kHz; compressed `.m4a` clips are decoded via `expo-audio` PCM sampling, with WAV upload as a fallback path.
