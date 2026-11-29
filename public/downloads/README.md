# Render installer fallback (real file)

`MOG-AI-Setup.exe` in this folder is a real Windows x64 NSIS installer produced
with `electron-builder --win nsis --x64 --publish never`.

- Size: 87,524,832 bytes
- SHA-256: `ce460276bc9da8051ffecdffe8d25db43cb87c4946c2113c9b3b5c86f350afff`
- The canonical, Windows-native build is published by
  `.github/workflows/windows-build.yml` to
  `https://github.com/simsekemirhan/MOG-AI/releases/latest/download/MOG-AI-Setup.exe`.
- The Render server prefers the GitHub Release asset and falls back to this
  bundled file when no release is available yet.

The local file was produced on Linux. Its `better-sqlite3` native binary has
the wrong ABI for Windows, so the packaged app automatically uses its JSON
memory fallback. The GitHub Actions build on `windows-latest` rebuilds SQLite
for Windows.

Do not replace this file with an empty/placeholder archive.
