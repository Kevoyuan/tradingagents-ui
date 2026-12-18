/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "#fffefa",
        page: "#f6f4ee",
        nav: "#efede6",
        rule: "#e1ded4",
        "rule-2": "#edeae2",
        ink: "#222823",
        "ink-2": "#38413a",
        mut: "#555e53",
        faint: "#697167",
        accent: "#235747",
        "accent-hover": "#194537",
        "accent-soft": "#e4ede6",
        copper: "#985b30",
        "copper-soft": "#f5ebe1",
        buy: "#1c6747",
        sell: "#b4232c",
        hold: "#555e53",
      },
      fontFamily: {
        serif: ['Newsreader', '"Songti SC"', '"Noto Serif SC"', 'Georgia', 'serif'],
        grotesk: ['Archivo', '-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Helvetica Neue"', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      letterSpacing: {
        cap: '0.13em',
        wide2: '0.15em',
      },
    },
  },
  plugins: [],
};
