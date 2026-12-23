/* ============================================================
   PITWALL — icon set. Single-path stroke/fill SVG icons.
   ============================================================ */
import type { CSSProperties } from 'react';

export const ICONS = {
  driver: 'M12 2a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z',
  dash: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  grid: 'M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z',
  layout: 'M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5zm6 0v14M3 9h6',
  profile: 'M4 6h16M4 12h16M4 18h10',
  live: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 6v4l3 2',
  settings:
    'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.8 7.8 0 000-2l2-1.5-2-3.5-2.4 1a7.6 7.6 0 00-1.7-1l-.4-2.5h-4l-.4 2.5a7.6 7.6 0 00-1.7 1l-2.4-1-2 3.5L4 11a7.8 7.8 0 000 2l-2 1.5 2 3.5 2.4-1a7.6 7.6 0 001.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 001.7-1l2.4 1 2-3.5L19.4 13z',
  plus: 'M12 5v14M5 12h14',
  play: 'M7 4l13 8-13 8V4z',
  fuel: 'M3 22h12V3a2 2 0 00-2-2H5a2 2 0 00-2 2v19zM6 7h6M15 8l4 3v7a2 2 0 11-4 0',
  tire: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 5a5 5 0 100 10 5 5 0 000-10zM12 2v5M12 17v5M2 12h5M17 12h5',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14',
  delta: 'M12 3l9 16H3l9-16z',
  inputs: 'M3 17l5-6 4 3 5-7 4 4M3 21h18',
  chevron: 'M9 6l6 6-6 6',
  chevronD: 'M6 9l6 6 6-6',
  check: 'M5 12l5 5 9-11',
  min: 'M5 12h14',
  max: 'M5 5h14v14H5z',
  close: 'M6 6l12 12M18 6L6 18',
  flag: 'M5 3v18M5 4h11l-2 4 2 4H5',
  drag: 'M9 5h2v2H9V5zm4 0h2v2h-2V5zM9 11h2v2H9v-2zm4 0h2v2h-2v-2zM9 17h2v2H9v-2zm4 0h2v2h-2v-2z',
  weather: 'M3 15a4 4 0 014-4 5 5 0 019.6-1.3A3.5 3.5 0 1118 18H7a4 4 0 01-4-3z',
  trophy: 'M7 4h10v3a5 5 0 01-10 0V4zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M9 16h6M8 21h8M12 16v5',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zm10 2l-5-5',
  bell: 'M6 9a6 6 0 1112 0c0 5 2 6 2 6H4s2-1 2-6zM10 21h4',
  link: 'M9 15l6-6M10 6l1-1a4 4 0 016 6l-1 1M14 18l-1 1a4 4 0 01-6-6l1-1',
  speed: 'M12 14a2 2 0 100-4 2 2 0 000 4zm0-10a9 9 0 00-9 9M21 13a9 9 0 00-4-7M13 12l5-4',
  bolt: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
  chip: 'M7 7h10v10H7V7zm3-5v5m4-5v5m-4 10v5m4-5v5M2 10h5m-5 4h5m10-4h5m-5 4h5',
  globe: 'M12 2a10 10 0 100 20 10 10 0 000-20zm-9.5 10h19M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z',
} as const;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName | string;
  size?: number;
  stroke?: number;
  fill?: boolean;
  style?: CSSProperties;
}

export function Icon({ name, size = 20, stroke = 1.8, fill = false, style }: IconProps) {
  const d = (ICONS as Record<string, string>)[name] || ICONS.grid;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={style}
      fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'}
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
