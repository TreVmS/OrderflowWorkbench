import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // App shell — Workbench v2 surfaces. Values live in CSS variables so every
        // product surface, portalled menu and canvas reads one palette.
        surface: {
          DEFAULT: "rgb(var(--c-bg) / <alpha-value>)",
          raised: "rgb(var(--c-panel) / <alpha-value>)",
          border: "rgb(var(--c-line) / <alpha-value>)",
        },
        // Shared CSS brand tokens keep pages and portalled panels in Workbench blue.
        // Directional market colors remain separate bull/bear tokens.
        accent: "rgb(var(--tv-accent) / <alpha-value>)",
        bull: "rgb(var(--tv-bull) / <alpha-value>)",
        bear: "rgb(var(--tv-bear) / <alpha-value>)",
        range: "#8b949e",
        "neon-glow": "rgb(var(--tv-glow) / <alpha-value>)",
        "neon-muted": "rgb(var(--tv-glow-muted) / <alpha-value>)",
        "brand-blue": "#2677fe",
        "brand-ice": "#7fb0ff",
        // Orderflow: aggressive buying / selling
        "of-buy": "#2677fe",
        "of-buy-text": "#7fb0ff",
        "of-sell": "#f0465a",
        "of-sell-text": "#ff8a97",
        "system-warning": "#ff3621",
        whiteout: "rgb(var(--c-fg) / <alpha-value>)",
        "neon-ash": "rgb(var(--c-ash) / <alpha-value>)",
        "neon-pewter": "rgb(var(--c-pewter) / <alpha-value>)",
        cloud: "rgb(var(--c-cloud) / <alpha-value>)",
        "graphite-light": "rgb(var(--c-line) / <alpha-value>)",
        graphite: "rgb(var(--c-raised) / <alpha-value>)",
        "graphite-deep": "rgb(var(--c-panel) / <alpha-value>)",
        depth: "rgb(var(--c-depth) / <alpha-value>)",
        blackout: "rgb(var(--c-bg) / <alpha-value>)",
      },
      transitionTimingFunction: {
        "out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
        "in-out-soft": "cubic-bezier(0.65, 0, 0.35, 1)",
      },
      fontFamily: {
        ui: ["ui-sans-serif", "system-ui", "sans-serif"],
        brand: ["ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "monospace"],
      },
      fontSize: {
        display: ["80px", { lineHeight: "1", letterSpacing: "-0.04em" }],
        "heading-lg": ["48px", { lineHeight: "1.13", letterSpacing: "-0.025em" }],
        heading: ["32px", { lineHeight: "1.25", letterSpacing: "-0.02em" }],
        "heading-sm": ["24px", { lineHeight: "1.25", letterSpacing: "-0.01em" }],
        subheading: ["18px", { lineHeight: "1.38", letterSpacing: "-0.02em" }],
        // Inter dynamic-metrics tracking: tighter only at display sizes.
        body: ["16px", { lineHeight: "1.5", letterSpacing: "-0.011em" }],
        "body-sm": ["14px", { lineHeight: "1.5", letterSpacing: "-0.006em" }],
        caption: ["12px", { lineHeight: "1.5", letterSpacing: "0em" }],
        // Terminal app scale (stage В2): nothing below 11px inside the app.
        "ui-xs": ["11px", { lineHeight: "16px" }],
        "ui-sm": ["12px", { lineHeight: "17px" }],
        ui: ["13px", { lineHeight: "19px" }],
        "ui-md": ["15px", { lineHeight: "21px" }],
        "ui-lg": ["20px", { lineHeight: "26px", letterSpacing: "-0.01em" }],
        "ui-xl": ["28px", { lineHeight: "32px", letterSpacing: "-0.02em" }],
      },
      maxWidth: {
        page: "1200px",
      },
      spacing: {
        section: "96px",
        "section-lg": "128px",
      },
      borderRadius: {
        card: "4px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};

export default config;
