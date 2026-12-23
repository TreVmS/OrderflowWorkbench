# The order-flow engines

These commands run from the `engines/` directory, using the same source modules as the browser workbench. Use Node.js 22.18 or newer. These examples use its built-in TypeScript reader and test runner; there are no packages to download.

    node footprint-demo.mts
    node footprint-demo.mts --html > footprint.html
    node demo.mts
    node --test tests/*.test.mts

Open the generated HTML file in a browser to see the buy and sell volume at each synthetic price. No network request or JavaScript is needed to display it.

The five generated fills come from two invented venues. They contribute six units of aggressive buying and five of selling, so the minute ends at a delta of +1. The second example works from closed candles and shows what happens to a four-hour calculation when an expected candle is missing.

The sources include the price-level footprint, order-book projection, cross-venue size aggregation, closed-candle range/change measurements and quote-age classification. They operate on inputs supplied by a caller. They do not connect to a venue, replay a historical capture, or open an account. Synthetic examples are illustrations of the algorithm, not results from an exchange or evidence of trading performance.
