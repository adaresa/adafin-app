/** @type {import('tailwindcss').Config} */

// Adafin: Tide's palette (adafin/design/colors.ts). Upstream's neutral, gray
// and purple classes resolve to it, so their screens follow without edits.
const tide = require("./adafin/design/tailwind-colors.json");

module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        neutral: tide.neutral,
        gray: tide.neutral,
        purple: tide.purple,
      },
    },
  },
  plugins: [],
};
