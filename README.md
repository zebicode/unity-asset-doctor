# Asset Doctor

Engine-independent game asset auditor & pipeline doctor for **Unity**, **Godot**, **Unreal**, **Phaser**, and custom game engines.

## Features

- **Exact Duplicate Detection** — Streaming SHA-256 hashing (size-grouped to skip unnecessary disk I/O).
- **Texture Health Checks** — Detects oversized textures, Non-Power-of-Two (NPOT) dimensions, unused opaque alpha channels, and raw source formats (`.psd`, `.bmp`, `.tga`, `.tiff`).
- **Audio Pipeline Checks** — Native zero-dependency WAV/OGG header inspection to flag long/large uncompressed `.wav` files and excessive sample rates (`> 48 kHz`).
- **Cross-Platform Safety** — Catches empty `0`-byte files, huge files, and filenames with spaces or non-ASCII characters.
- **Actionable Reports** — Colorized terminal summary with Health Score & estimated build savings, standalone interactive dark-mode HTML dashboard, and CI-friendly JSON output.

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
