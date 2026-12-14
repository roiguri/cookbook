import React from 'react';
import { FONT } from '../fonts';
import { C } from '../theme';

export const Wordmark: React.FC<{ size: number; dark?: boolean }> = ({ size, dark }) => (
  <div
    style={{
      fontFamily: FONT.display,
      fontStyle: 'italic',
      fontSize: size,
      lineHeight: 1,
      color: dark ? C.surface0 : C.ink,
      whiteSpace: 'nowrap',
    }}
    dir="ltr"
  >
    Our Kitchen <span style={{ color: dark ? C.primaryBright : C.primaryDark }}>Chronicles</span>
  </div>
);
