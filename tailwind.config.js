/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ac: {
          bg: '#0D0E11',
          topbar: '#111216',
          surface: '#14161B',
          sunken: '#161920',
          action: '#181B22',
          control: '#1B1F27',
          selected: '#1E222D',
          hover: '#222733',
          line: '#2B3039',
          'line-nav': '#303641',
          'line-action': '#333947',
          'line-strong': '#404957',
          'line-hover': '#525D70',
          accent: '#5468FF',
          'accent-ink': '#8EA2FF',
          ink: '#F2F3F5',
          muted: '#A0A3AC',
          faint: '#7D8390',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
