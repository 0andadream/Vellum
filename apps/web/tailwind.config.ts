import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#0c0b09",
          800: "#16140f",
          700: "#221e16",
          600: "#2e291e",
        },
        paper: {
          DEFAULT: "#f3ead3",
          200: "#e7d8b4",
          300: "#d4c194",
        },
        wax: {
          DEFAULT: "#8b2e2e",
          400: "#b24545",
        },
        gold: {
          DEFAULT: "#c4a46a",
          200: "#e0c98a",
        },
      },
      fontFamily: {
        serif: ["var(--font-newsreader)", "Georgia", "serif"],
        sans: ["var(--font-geist)", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        paper: "0 18px 50px -24px rgba(0,0,0,0.55)",
      },
    },
  },
  plugins: [],
};

export default config;
