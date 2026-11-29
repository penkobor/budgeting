/**
 * Tailwind config for the skin app only (see vite.skin.config.ts).
 * The budget app keeps tailwind.config.js and never scans src/skin.
 * @type {import('tailwindcss').Config}
 */
export default {
  darkMode: 'media',
  content: ['./moj-ebalnik/index.html', './src/skin/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'rgb(var(--paper) / <alpha-value>)',
        card: 'rgb(var(--card) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--ink) / <alpha-value>)',
          soft: 'rgb(var(--ink-soft) / <alpha-value>)',
          faint: 'rgb(var(--ink-faint) / <alpha-value>)',
        },
        line: 'rgb(var(--line) / <alpha-value>)',
        peach: 'rgb(var(--peach) / <alpha-value>)',
        coral: {
          DEFAULT: 'rgb(var(--coral) / <alpha-value>)',
          ink: 'rgb(var(--coral-ink) / <alpha-value>)',
        },
        sage: {
          DEFAULT: 'rgb(var(--sage) / <alpha-value>)',
          soft: 'rgb(var(--sage-soft) / <alpha-value>)',
        },
        amber: 'rgb(var(--amber) / <alpha-value>)',
      },
      fontFamily: {
        display: ['Unbounded', 'Onest', 'system-ui', 'sans-serif'],
        sans: ['Onest', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        blob: '28px',
      },
      boxShadow: {
        puff: '0 1px 0 rgb(var(--line)), 0 10px 30px -12px rgb(var(--ink) / 0.12)',
      },
    },
  },
  plugins: [],
}
