# Optional local viewer and launch helpers

The web application does not require Rust. The optional crates contain reusable first-paint, bounded-callback, build-label and startup-notice logic, and a small source-only host for the local web assets. The host opens an embedded workbench page, sizes it for the current monitor and refuses remote pages. The tag is an archive version, not a claim about a historical installer.

From the workbench directory after `npm ci`:

```sh
# Rust standard-library launch core and JavaScript history-cache/paint tests:
npm run test:native

# Prepare local generated assets for the optional WebView:
npm run build
python3 native/viewer/prepare-icon.py

# Fetch external crates from crates.io if the registry is not already populated:
cargo fetch --manifest-path native/viewer/Cargo.toml --locked

# Smoke the host without opening a graphical session:
cargo test --manifest-path native/viewer/Cargo.toml --locked --offline
cargo run --manifest-path native/viewer/Cargo.toml --locked --offline -- --build-info
```

To open the static workbench manually in your own existing graphical session, omit `-- --build-info`. The app uses the platform WebView. macOS requires the normal Apple build tools; Windows requires the compatible Microsoft toolchain and WebView2; Linux needs its system GTK/WebKit development environment. The build neither installs system packages nor configures these for you.

Checks recorded here: native Rust core and Node tests; optional host compiled on macOS arm64; host origin/path checks and its real `--build-info` entry point. The browser UI was exercised separately in headless Chromium and WebKit. An actual visible native first launch, other native OS targets, installers and signing are not certified by these tests.

No production server, live feed, privileged helper, OS credential access, updater, signing key, external data, previous bundle ID or user directory is required. The neutral plot icon is generated locally by a short Python standard-library script. It and all app/bundle/browser/SDK binaries are omitted from this source distribution.
