/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"SF Pro Display"', 'Inter', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
      colors: {
        ink: { 950: '#0b0c0e', 900: '#16181c', 800: '#1d1f24', 700: '#2a2d33', 600: '#3a3d44', 500: '#6e6e73', 400: '#86868b', 300: '#c7c7cc', 200: '#e5e5ea', 100: '#f2f2f4', 50: '#f9f9fb' },
        brand: { DEFAULT: '#0000a4', 600: '#0000a4', 500: '#1a1ab8', 400: '#3d5afe', 100: '#e8ecff', 50: '#f3f5ff' },
        accent: { DEFAULT: '#0071e3', 600: '#0062c4', 500: '#0071e3', 400: '#2997ff', 100: '#e6f1fc' },
        pos: { DEFAULT: '#1f9d55', 100: '#e5f6ec' },
        neg: { DEFAULT: '#d70015', 100: '#fde8ea' },
        warn: { DEFAULT: '#c46a00', 100: '#fff3e0' },
      },
      boxShadow: { card: '0 1px 2px rgba(0,0,0,.04), 0 4px 16px rgba(0,0,0,.04)' },
      borderRadius: { xl2: '1.125rem' },
    },
  },
  plugins: [],
};
