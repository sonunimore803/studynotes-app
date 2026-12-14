/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        display: ['"Cinzel"', "serif"],
      },
      colors: {
        obsidian: {
          950: "#0B0A08",
          900: "#12110E",
          850: "#171512",
          800: "#1E1B16",
          700: "#2A261F",
        },
        gold: {
          50: "#FDF9E8",
          100: "#FAF0C8",
          200: "#F4DF90",
          300: "#ECCC5C",
          400: "#E6C25A",
          500: "#D4AF37",
          600: "#B3871E",
          700: "#8F6816",
        },
        ivory: {
          50: "#F5F3EF",
          100: "#EAE5DA",
        },
        stone: {
          400: "#A8A29E",
          500: "#78716C",
        },
        crimson: {
          950: "#2A1215",
          400: "#F87171",
        },
      },
      boxShadow: {
        gold: "0 10px 30px -10px rgba(212, 175, 55, 0.28)",
        card: "0 12px 36px rgba(0, 0, 0, 0.45)",
      },
    },
  },
  plugins: [],
};
