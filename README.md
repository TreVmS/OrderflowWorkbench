# Orderflow Workbench

A source-only workbench for exploring market microstructure and option analytics without connecting to a market. The example is generated from named formulas and a fixed UTC clock. It does not contain downloaded price history, account data or recommendations.

## Run locally

Use Node.js 22.12 or newer on a supported even-numbered release and npm. From this directory:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Open the loopback address printed by Vite. Choose a view, then switch the fixture from **Complete** to **Partial observations** or **Empty input**. For a useful first comparison, choose **Surface** and toggle between the three-dimensional strike/expiry plot and its two-dimensional map. Some option and distribution values are deliberately absent from the partial fixture.

```sh
npm test
npm run build
npm run preview
```

The build produces a local `dist/`; compiled or minified output is not part of this source distribution. It needs no production hostname, environment file, account, API key, or external data service. No deployment scripts are provided.

## What's included

- **Charting:** OHLC candles, volume/profile selections, price/time navigation, local marks and drawings, indicator parameters, numerical studies and a study worker.
- **Order flow:** aggregation of typed executions and quotes, footprint and DOM calculation, sequence/freshness checks, closed-minute reconciliation, clustering, quote uncertainty and bounded retries with a caller-provided fixture reader.
- **Options:** full/partial chains, observed-vs-missing OI, gamma-by-strike, expiries, contract tables, strategy legs, tape, strike/expiry IV surfaces and explicit interpolation gaps.
- **Risk and context:** Monte Carlo display components, generated path fans and ending distributions, VaR/ES evidence, volatility windows, exposure and liquidation-zone estimates shown separately from reported events.
- **Market overview:** breadth, cross-sectional changes, source evidence, observed-vs-unknown on-chain flow and supported balance/position visualizations. Optional analytical inputs remain typed contracts, not server clients.
- **Optional native source:** Rust launch-state helpers and a local-only WebView host; JavaScript cache and first-paint tests. See [native instructions](native/README.md).

The visible workbench contains 15 interactive views. Additional components and numerical helpers are exercised as library modules. [Verification and boundaries](docs/verification.md) distinguishes browser interaction, rendered component cases, numerical assertions and platform limits.

## Browser verification

`npm run test:browser` starts a temporary loopback static server for the existing production build and opens an isolated headless Chromium profile. The test refuses off-origin page requests. With the browsers matching the pinned Playwright version already installed:

```sh
npm run build
npm run test:browser
WORKBENCH_BROWSER=webkit npm run test:browser
```

On an unprovisioned test machine, installing browsers is optional and separate from the workbench: `npx --no-install playwright-core install chromium webkit`. This contacts the publishers and downloads browser binaries; none are included here. On Linux, an appropriate graphical/WebKit test environment must already be provisioned. No elevation or production access is part of this repository.

[Dependency inventory, notices and redistribution boundary](THIRD_PARTY.md)

## Run the engines without a web build

From `engines/`, use Node.js 22.18 or newer; no installation or registry access is necessary:

    node footprint-demo.mts
    node footprint-demo.mts --html > footprint.html
    node demo.mts
    node --test tests/*.test.mts

The footprint example generates five trades on two fictional venues. It shows six units bought, five sold and a +1 delta. These commands exercise the same canonical price, footprint and depth modules as the browser workbench, not a second implementation. See [the engine examples](engines/README.md).

## Archive boundaries

This retired source archive runs on generated local inputs. It does not provide active market endpoints, account access, portfolios, billing, integration with real trading accounts, a support service, or published operating-system installers. The native source viewer is an optional host for the local web UI; this repository is not a production desktop distribution. Previously embedded account and finance routes are not part of this archive. There is no blanket new license or implied right to any third-party data. The registry dependencies retain their own licenses and attributions.
