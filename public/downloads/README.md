# Render installer fallback (real file)

`MOG-AI-Setup.exe` in this folder is a real Windows x64 NSIS installer produced
by `npm run dist:win`
(`electron-builder --win nsis --x64 --config electron-builder.yml --publish never`).

- Size: 87.016.625 bytes
- SHA-256: `5201771251dfb4cfca1e328b03d8b3c580ff5773f90acb6bc70022893428f33d`
- Icon: `desktop/assets/icon.ico` (256/128/64/48/32/16, generated from
  `desktop/assets/icon.png` by `desktop/scripts/make-icon.cjs`)

The canonical, Windows-native build is published by
`.github/workflows/windows-build.yml` to
`https://github.com/simsekemirhan/MOG-AI/releases/latest/download/MOG-AI-Setup.exe`.

The Render server prefers the GitHub Release asset and falls back to this
bundled file when no release is available yet.

The local file was produced on Linux. Its `better-sqlite3` native binary has
the wrong ABI for Windows, so the packaged app automatically uses its JSON
memory fallback. The GitHub Actions build on `windows-latest` rebuilds SQLite
for Windows.

Do not replace this file with an empty/placeholder archive.
