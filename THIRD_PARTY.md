# External dependencies and notices

This is a source archive, not a bundle of installed libraries. The declarations below are published package metadata, not a relicensing of third-party code or of the first-party archive. No blanket project license is added. Reuse is subject to the applicable rights; public visibility alone is not a license grant.

## JavaScript and TypeScript

Use the checked-in lock with npm ci; packages are retrieved from the [official npm registry](https://registry.npmjs.org/). The lock records exact versions, integrity hashes, optional platform packages and published license metadata for the full dependency graph. No installed dependencies, compiled browser runtime, downloaded font or library implementation is included.

| Direct dependency | Version | Published license expression | Role |
| --- | --- | --- | --- |
| [@stdlib/math-base-special-erfc](https://www.npmjs.com/package/@stdlib/math-base-special-erfc/v/0.2.5) | 0.2.5 | Apache-2.0 | Runtime |
| [@stdlib/math-base-special-erfcinv](https://www.npmjs.com/package/@stdlib/math-base-special-erfcinv/v/0.2.4) | 0.2.4 | Apache-2.0 AND BSL-1.0 | Runtime |
| [lightweight-charts](https://www.npmjs.com/package/lightweight-charts/v/5.2.1) | 5.2.1 | Apache-2.0 | Runtime |
| [react](https://www.npmjs.com/package/react/v/19.2.7) | 19.2.7 | MIT | Runtime |
| [react-dom](https://www.npmjs.com/package/react-dom/v/19.2.7) | 19.2.7 | MIT | Runtime |
| [@types/node](https://www.npmjs.com/package/@types/node/v/22.20.0) | 22.20.0 | MIT | Development / test |
| [@types/react](https://www.npmjs.com/package/@types/react/v/19.2.17) | 19.2.17 | MIT | Development / test |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom/v/19.2.3) | 19.2.3 | MIT | Development / test |
| [autoprefixer](https://www.npmjs.com/package/autoprefixer/v/10.5.2) | 10.5.2 | MIT | Development / test |
| [fancy-canvas](https://www.npmjs.com/package/fancy-canvas/v/2.1.0) | 2.1.0 | MIT | Development / test |
| [playwright-core](https://www.npmjs.com/package/playwright-core/v/1.64.1) | 1.64.1 | Apache-2.0 | Development / test |
| [postcss](https://www.npmjs.com/package/postcss/v/8.5.28) | 8.5.28 | MIT | Development / test |
| [tailwindcss](https://www.npmjs.com/package/tailwindcss/v/3.4.19) | 3.4.19 | MIT | Development / test |
| [typescript](https://www.npmjs.com/package/typescript/v/5.9.3) | 5.9.3 | Apache-2.0 | Development / test |
| [vite](https://www.npmjs.com/package/vite/v/8.3.2) | 8.3.2 | MIT | Development / test |
| [vitest](https://www.npmjs.com/package/vitest/v/4.1.11) | 4.1.11 | MIT | Development / test |

The special-function dependencies supply complementary error-function evaluation and its inverse from their publishers. Their third-party coefficient tables are not embedded in this repository. Where relevant, follow the original package notices, including the Boost Software License condition of the inverse function.

## Lightweight Charts attribution

[TradingView Lightweight Charts™](https://www.tradingview.com/) is installed as an external package. See the [publisher’s versioned NOTICE](https://github.com/tradingview/lightweight-charts/blob/v5.2.1/NOTICE), [license](https://github.com/tradingview/lightweight-charts/blob/v5.2.1/LICENSE), and the [verbatim notice](notices/lightweight-charts-NOTICE.txt). The workbench keeps visible credit and a TradingView link; the native chart does not suppress the library attribution logo.

## Optional Rust host

- The launch-state crate uses the Rust standard library only.
- The viewer declares [tauri 2.12.5](https://crates.io/crates/tauri/2.12.5) and build-time [tauri-build 2.7.4](https://crates.io/crates/tauri-build/2.7.4). The committed viewer Cargo.lock contains 409 crates.io registry entries, including alternative platform dependencies, with checksums. Cargo fetch with the lock retrieves them separately. Toolchains, SDKs and local compiled dependencies are not redistributed.

Brand and provider names in field definitions are descriptive. No permission to redistribute proprietary data, exchange recordings, commercial artwork, system libraries or third-party binary payloads is asserted. Anyone redistributing a **generated** bundle must review its actual contents and satisfy the then-applicable package and platform notices, including transitive dependencies.
