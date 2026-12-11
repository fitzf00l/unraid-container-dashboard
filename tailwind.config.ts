import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        unraid: {
          orange: "#ff5e13",
          dark: "#0b0f19",
          panel: "#111827",
          border: "#1f293d",
          accent: "#38bdf8",
        },
      },
      animation: {
        "pulse-subtle": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "glow-emerald": "glowEmerald 2s ease-in-out infinite alternate",
      },
      keyframes: {
        glowEmerald: {
          "0%": { boxShadow: "0 0 10px rgba(16, 185, 129, 0.2)" },
          "100%": { boxShadow: "0 0 20px rgba(16, 185, 129, 0.6)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
