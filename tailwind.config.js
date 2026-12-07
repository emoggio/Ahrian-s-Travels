/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        paper: v('paper'),
        surface: v('surface'),
        sunk: v('sunk'),
        ink: v('ink'),
        'ink-2': v('ink-2'),
        'ink-3': v('ink-3'),
        line: v('line'),
        accent: v('accent'),
        'on-accent': v('on-accent'),
        danger: v('danger'),
      },
      fontFamily: {
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['"Inter Variable"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['14px', '20px'],
        base: ['16px', '24px'],
        lg: ['21px', '28px'],
        xl: ['28px', '32px'],
        '2xl': ['38px', '42px'],
        '3xl': ['56px', '56px'],
      },
      borderRadius: { sm: '6px', DEFAULT: '10px', md: '10px', lg: '16px', xl: '20px', full: '9999px' },
      boxShadow: {
        float: '0 0 0 1px rgb(0 0 0 / 0.04), 0 6px 20px rgb(0 0 0 / 0.07)',
        sheet: '0 -1px 0 rgb(0 0 0 / 0.04), 0 -8px 32px rgb(0 0 0 / 0.10)',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    },
  },
  plugins: [],
};
