/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#002FA7",
          dark: "#001F6B",
          light: "#E6ECFF",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          muted: "#F6F3EE",
        },
        ink: {
          DEFAULT: "#1B1A17",
          muted: "#6b655c",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};
