/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Inter'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      colors: {
        surface: {
          0: "#080c0a",
          1: "#0d1210",
          2: "#121a16",
          3: "#182019",
        },
        accent: {
          green:  "#22d3a0",
          greenD: "#15a87a",
          amber:  "#f5a623",
          amberD: "#c4831a",
          rose:   "#ff5a7e",
        },
      },
      animation: {
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-up": "fadeUp 0.4s ease forwards",
        "spin-slow": "spin 8s linear infinite",
        "glow": "glow 2s ease-in-out infinite alternate",
        "dot-bounce": "dotBounce 1.4s ease-in-out infinite",
      },
      keyframes: {
        fadeUp: {
          "0%":   { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        glow: {
          "0%":   { boxShadow: "0 0 10px rgba(34,211,160,0.2)" },
          "100%": { boxShadow: "0 0 28px rgba(34,211,160,0.55)" },
        },
        dotBounce: {
          "0%, 80%, 100%": { opacity: "0.3", transform: "translateY(0)" },
          "40%":           { opacity: "1",   transform: "translateY(-5px)" },
        },
      },
      backdropBlur: { xs: "4px" },
      boxShadow: {
        "glow-green": "0 0 24px rgba(34,211,160,0.3)",
        "glow-amber": "0 0 24px rgba(245,166,35,0.3)",
        "glow-rose":  "0 0 24px rgba(255,90,126,0.3)",
        "surface":    "0 1px 3px rgba(0,0,0,0.4), 0 4px 16px rgba(0,0,0,0.3)",
        "elevated":   "0 8px 32px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)",
      },
    },
  },
  plugins: [],
};
