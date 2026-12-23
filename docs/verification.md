# What was verified

| Scope | Repeatable check | Evidence and limits |
| --- | --- | --- |
| TypeScript and web bundle | `npm ci --ignore-scripts`, `npm run build` | Clean install from the locked registry tarballs, strict TypeScript checking, then a Vite production build. |
| Market, order flow, options, statistics and charts | `npm test` | 122 test files, 655 passing cases in the source snapshot. Missing/invalid observations, reconciliation, numerical contracts, regression coverage, input validation and caller-supplied transport errors are included. |
| Auxiliary UI | Included in `npm test` | Actual rendered component markup and component-specific assertions, including unsupported/empty data, study controls, price ladders and source review. These are not claims of complete drag, sizing or full-window coverage for every optional component. |
| Browser | `npm run test:browser`, then repeat with `WORKBENCH_BROWSER=webkit` | 15 views exercised in each engine; 18 additional partial/empty navigation cases, 2D/3D surface switch and a 390px viewport. Chart canvas pixels, table/SVG presence, page errors and off-origin requests checked on real built assets. No off-origin page requests or uncaught page errors observed. |
| Native helpers | `npm run test:native` | 8 Rust and 14 JavaScript cases. Only synthetic callbacks, ephemeral cache files or supplied fixture values are used. |
| Optional desktop viewer | See [native instructions](../native/README.md) | macOS arm64 compile/test, 1 allowed/rejected embedded-navigation test and real build-info CLI. No GUI install, signing, production sign-in, or verified Windows/Linux desktop build. |

The browser navigation labels are **Candles, Market breadth, Gamma profile, Option chain, Strikes, Surface, Strategy, Trade tape, Tail risk, Ending prices, Risk distance, Studies & drawings, Liquidation heatmap, Path fan, On-chain context**. Synthetic values are fixed demonstrations, not historical replay, live forecasts or backtest results. Named venues or assets in source and tests describe schemas and units; they are not data providers for this workbench.

## Boundaries

- The application does not provide production connectors, credentials, account/session migration, order execution, payment/subscription features, release feeds or exchange-data redistribution. Shape-only interfaces preserve the fields needed to draw a result; they are not a live implementation.
- No operational server configuration, API service, privately hosted artifacts, market snapshots, account identifiers, vendor runtimes, binaries, brand artwork, font downloads or previous repository history are distributed.
- The demo provides its own current inputs. Selected legacy wire decoders and retry contracts take an explicit fixture reader. A caller wishing to add a licensed feed must supply and review that integration separately.
- A few old normal-tail approximations were not copied: two pinned external numerical primitives are used instead, with boundary and round-trip tests. The original source-only analytical logic is otherwise retained where possible.
- Generated binaries, bundled JavaScript and target-system SDK material have a different licensing surface. The checks above describe the source archive, not clearance for binary distribution.
