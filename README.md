# Asset Doctor

Engine-independent game asset auditor & pipeline doctor for **Unity**, **Godot**, **Unreal**, **Phaser**, and custom game engines.

## Features

- **Exact Duplicate Detection** — Streaming SHA-256 hashing (size-grouped to skip unnecessary disk I/O).
- **Texture Health Checks** — Detects oversized textures, Non-Power-of-Two (NPOT) dimensions, unused opaque alpha channels, and raw source formats (`.psd`, `.bmp`, `.tga`, `.tiff`).
- **Audio Pipeline Checks** — Native zero-dependency WAV/OGG header inspection to flag long/large uncompressed `.wav` files and excessive sample rates (`> 48 kHz`).
- **Cross-Platform Safety** — Catches empty `0`-byte files, huge files, and filenames with spaces or non-ASCII characters.
- **Actionable Reports** — Colorized terminal summary with Health Score & estimated build savings, standalone interactive dark-mode HTML dashboard, and CI-friendly JSON output.

## Unity-aware

In a Unity project, the file on disk is not what ships: every asset has a `.meta`
file with import settings, and Unity compresses and resizes on import. Asset Doctor
reads those settings and judges what the **build** will contain, per platform:

| Asset | Plain file check | With Unity import settings |
|---|---|---|
| 3-minute WAV, Compression Format **Vorbis** | ❌ "uncompressed, save 26 MB" | ✅ fine: Unity ships Vorbis (large source noted as info) |
| Same WAV with an **Android PCM** override | ❌ | ❌ "imported as PCM for Android", fix it in the import settings |
| 4096×8192 PNG, Max Size **2048** | ❌ "oversized" | ✅ fine: imported at 1024×2048 |
| 4096×4096 PNG, Android override Max Size **4096** | ❌ | ❌ "4096×4096 for Android" |
| 300×120 sprite | ❌ "not power of two" | ✅ fine: Unity compresses it (DXT5) |
| 302×122 sprite | ❌ "not power of two" | ❌ **not a multiple of 4: Unity keeps it uncompressed (RGBA32)** |

Every row was checked against what Unity 6 actually imports. App icons
(`*.appiconset`, `mipmap-*dpi`, `ic_launcher`) and Apple `@2x`/`@3x` names are never
flagged, and a folder with a space in its name is reported once, not once per file.

Outside Unity (no `.meta` files), the plain file checks apply.

## Usage

```bash
# Audit current directory
npx asset-doctor

# Audit a specific project folder and generate an HTML dashboard
npx asset-doctor audit ./my-game/assets --html report.html

# CI/CD mode: fail build if error-level issues exist
npx asset-doctor audit ./assets --fail-on-error --json audit.json

# Generate a customizable .assetdoctorrc.json
npx asset-doctor init
```

## Development

```bash
npm install
npm run build
npm test
```
