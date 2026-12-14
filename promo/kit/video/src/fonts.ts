import { loadFont as noto } from '@remotion/google-fonts/NotoSansHebrew';
import { loadFont as frank } from '@remotion/google-fonts/FrankRuhlLibre';
import { loadFont as instrument } from '@remotion/google-fonts/InstrumentSerif';
import { loadFont as geist } from '@remotion/google-fonts/Geist';
import { loadFont as geistMono } from '@remotion/google-fonts/GeistMono';

export const FONT = {
  he: noto('normal', {
    weights: ['500', '600', '700', '800'],
    subsets: ['hebrew', 'latin'],
    ignoreTooManyRequestsWarning: true,
  }).fontFamily,
  heDisplay: frank('normal', {
    weights: ['700', '900'],
    subsets: ['hebrew', 'latin'],
    ignoreTooManyRequestsWarning: true,
  }).fontFamily,
  display: instrument('normal', { subsets: ['latin'] }).fontFamily,
  ui: geist('normal', { weights: ['500'], subsets: ['latin'] }).fontFamily,
  mono: geistMono('normal', { weights: ['500'], subsets: ['latin'] }).fontFamily,
};
instrument('italic', { subsets: ['latin'] });
