/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./context/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        mainetti: {
          50: '#FDF2F4',
          100: '#FCE7EB',
          200: '#F8D1D9',
          300: '#F2AAB8',
          400: '#E4758E',
          500: '#D2496D',
          600: '#B82851',
          700: '#9B193F',
          800: '#851435', // Mainetti logo signature burgundy
          900: '#70132E',
          950: '#450719',
          DEFAULT: '#851435',
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "var(--font-bengali)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
