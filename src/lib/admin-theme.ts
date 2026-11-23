import { parseTheme, themeToStyle } from './theme';

/** Palette fixe, sobre, de l'admin et de l'écran de service (indépendante du thème des snacks). */
export const adminStyle = themeToStyle(
  parseTheme({
    colors: {
      bg: '#F4F5F7',
      surface: '#FFFFFF',
      text: '#14181F',
      muted: '#667085',
      line: '#E4E7EC',
      accent: '#2E5EAA',
      accentText: '#FFFFFF',
    },
    fonts: { heading: 'dmsans', body: 'dmsans' },
    headingUpper: false,
    btnStyle: 'round',
    radius: 12,
    borderW: 1,
  }),
);
