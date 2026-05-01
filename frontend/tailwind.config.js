/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      animation: {
        'radar-ping': 'radar-ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
        'spin-slow':  'spin 3s linear infinite',
      },
      keyframes: {
        'radar-ping': {
          '0%':   { transform: 'scale(0.4)', opacity: '0.8' },
          '80%':  { transform: 'scale(1)',   opacity: '0' },
          '100%': { transform: 'scale(1)',   opacity: '0' },
        },
      },
      colors: {
        rh: {
          bg:       '#0A0A0A',
          surface:  '#141414',
          elevated: '#1A1A1A',
          border:   '#1F1F1F',
          line:     '#2A2A2A',
          green:    '#00C805',
          'green-dim': '#00A004',
          red:      '#FF5000',
          'red-dim':   '#CC4000',
          white:    '#FFFFFF',
          gray:     '#888888',
          'gray-2': '#555555',
          'gray-3': '#333333',
        },
      },
    },
  },
  plugins: [],
}
