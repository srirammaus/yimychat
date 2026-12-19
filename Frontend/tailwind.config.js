export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    container: { center: true, padding: '2rem', screens: { '2xl': '1400px' } },
    extend: {
      colors: {
        border: 'hsl(var(--border))', input: 'hsl(var(--input))', ring: 'hsl(var(--ring))', background: 'hsl(var(--background))', foreground: 'hsl(var(--foreground))',
        sand: { 50: '#FBF8F3', 100: '#F6F1E9', 200: '#EDE5D8', 300: '#DDD2BF', 400: '#C4B7A0' },
        teal: { 50: '#EFF6F4', 100: '#DCEBE6', 200: '#BFD8D1', 300: '#93BDB3', 400: '#5E9A8E', 500: '#3B7A6E', 600: '#2B5F55', 700: '#224B44', 800: '#1B3B36' },
        indigo: { 50: '#F2F3FB', 100: '#E4E6F6', 200: '#C9CDEB', 300: '#A3A9D9', 400: '#7B82C2', 500: '#5B62A8', 600: '#454B8A', 700: '#363B6E' },
        clay: { 50: '#FBF3EF', 100: '#F6E4DB', 200: '#EBC7B6', 300: '#DCA48C', 500: '#C88166', 600: '#A9644C' },
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' }, secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' }, destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' }, muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' }, accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' }, popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' }, card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      fontFamily: { heading: ['var(--font-heading)'], body: ['var(--font-body)'], display: ['var(--font-display)'], mono: ['var(--font-mono)'] },
      keyframes: { 'accordion-down': { from: { height: '0' }, to: { height: 'var(--radix-accordion-content-height)' } }, 'accordion-up': { from: { height: 'var(--radix-accordion-content-height)' }, to: { height: '0' } } },
      animation: { 'accordion-down': 'accordion-down 0.2s ease-out', 'accordion-up': 'accordion-up 0.2s ease-out' },
    },
  },
  plugins: [],
};
