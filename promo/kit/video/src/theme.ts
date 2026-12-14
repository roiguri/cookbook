// Design tokens from app/src/styles/tokens.css (see plan/STYLE.md).
export const C = {
  surface0: '#faf6ec',
  surface1: '#ffffff',
  surface2: '#f6eed6',
  neutral: '#f2e8cf',
  ink: '#1f1d18',
  ink2: '#3a3a3a',
  ink3: '#6b6a63',
  ink4: '#a6a49a',
  primary: '#6a994e',
  primaryDark: '#386641',
  primaryBright: '#a7c957',
  secondary: '#bc4749',
  secondaryLight: '#d47779',
  secondaryDark: '#9a3a3c',
  black: '#000000',
};
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const EASE = [0.2, 0.65, 0.2, 1] as const;
export const FPS = 30;
export const W = 1080;
export const H = 1920;
// Phone screen rect (STYLE §3). Captures are 390x844 CSS px.
export const SCREEN = { x: 220, y: 522, w: 640, h: 1385 };
export const CSS = { w: 390, h: 844 };
export const K = SCREEN.w / CSS.w;
export type Accent = 'green' | 'red';
export const accent = (a: Accent) =>
  a === 'green'
    ? {
        emph: C.primaryDark,
        bar: 'rgba(167,201,87,0.55)',
        tapBorder: C.primaryDark,
        tapFill: 'rgba(106,153,78,0.30)',
      }
    : {
        emph: C.secondaryDark,
        bar: 'rgba(212,119,121,0.45)',
        tapBorder: C.secondaryDark,
        tapFill: 'rgba(188,71,73,0.28)',
      };
