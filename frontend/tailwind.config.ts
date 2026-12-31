import type { Config } from "tailwindcss";

/**
 * Exact design tokens from Stitch approved design system:
 * bank_saathi_ai_design_system.md
 */
const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#002856",
        "on-primary": "#FFFFFF",
        "primary-container": "#153E75",
        "on-primary-container": "#FFFFFF",
        secondary: "#3755C3",
        "on-secondary": "#FFFFFF",
        "secondary-container": "#DCE9FF",
        "on-secondary-container": "#00217A",
        tertiary: "#002F2B",
        "on-tertiary": "#FFFFFF",
        "tertiary-container": "#004742",
        "on-tertiary-container": "#FFFFFF",
        error: "#B91C1C",
        "on-error": "#FFFFFF",
        "error-container": "#FFDAD6",
        "on-error-container": "#93000B",
        done: "#006C4E",
        "on-done": "#FFFFFF",
        "done-container": "#87F8C9",
        "on-done-container": "#002115",
        pending: "#9B4500",
        "on-pending": "#FFFFFF",
        "pending-container": "#FFDBCA",
        "on-pending-container": "#331200",
        background: "#F8F9FF",
        "on-background": "#0D1C2E",
        surface: "#F8F9FF",
        "surface-dim": "#CCDBF3",
        "surface-bright": "#F8F9FF",
        "surface-container-lowest": "#FFFFFF",
        "surface-container-low": "#EFF4FF",
        "surface-container": "#E6EEFF",
        "surface-container-high": "#DCE9FF",
        "surface-container-highest": "#D5E3FC",
        "on-surface": "#0D1C2E",
        "surface-variant": "#DFE2ED",
        "on-surface-variant": "#434750",
        outline: "#515F74",
        "outline-variant": "#C3C6D1",
        "inverse-surface": "#233144",
        "inverse-on-surface": "#EAF1FF",
        "inverse-primary": "#AAC7FF",
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "8px",
        md: "12px",
        lg: "16px",
        xl: "24px",
        full: "9999px",
      },
      fontFamily: {
        sans: ['"Noto Sans"', '"Noto Sans Tamil"', '"Noto Sans Devanagari"', '"Nirmala UI"', '"Latha"', '"Mangal"', "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"],
        tamil: ['"Noto Sans Tamil"', '"Nirmala UI"', '"Latha"', "system-ui", "sans-serif"],
      },
      fontSize: {
        "display-lg": ["36px", { lineHeight: "44px", letterSpacing: "-0.5px", fontWeight: "800" }],
        "display-lg-mobile": ["28px", { lineHeight: "34px", letterSpacing: "-0.25px", fontWeight: "800" }],
        "headline-lg": ["26px", { lineHeight: "34px", letterSpacing: "-0.2px", fontWeight: "800" }],
        "headline-md": ["22px", { lineHeight: "30px", fontWeight: "700" }],
        "body-lg": ["20px", { lineHeight: "30px", fontWeight: "500" }],
        "body-md": ["18px", { lineHeight: "28px", fontWeight: "400" }],
        "label-lg": ["18px", { lineHeight: "24px", fontWeight: "700" }],
        "label-md": ["16px", { lineHeight: "22px", letterSpacing: "0.2px", fontWeight: "700" }],
      },
      maxWidth: {
        app: "1200px",
      },
    },
  },
  plugins: [],
};

export default config;
