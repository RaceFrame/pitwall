import { t, type Locale } from '@pitwall/core';
import type { CornerSegment } from './ghostReplayUtils';
import type { PaceSample } from './referencePace';

// LMU reports a centreline fraction, not the advertised circuit length.
// Match the measured low-speed point, never the number of detected slowdowns.
// Bounds in thousandths of a lap were checked against local LMU traces.
// Naming sources and calibration notes in docs/coach-local.md.
type Landmark = [number, number, number, string];
const interlagos: Landmark[] = [
  [70, 110, 1, 'S do Senna'],
  [124, 183, 3, 'Curva do Sol'],
  [312, 356, 4, 'Descida do Lago'],
  [463, 521, 6, 'Ferradura'],
  [535, 562, 8, 'Laranjinha'],
  [569, 596, 9, 'Pinheirinho'],
  [625, 663, 10, 'Bico de Pato'],
  [676, 711, 11, 'Mergulho'],
  [740, 789, 12, 'Junção'],
  [832, 883, 13, 'Café'],
];
const monza: Landmark[] = [
  [139, 182, 1, 'Variante del Rettifilo'],
  [350, 397, 4, 'Roggia'],
  [420, 460, 6, 'Lesmo 1'],
  [476, 516, 7, 'Lesmo 2'],
  [658, 713, 8, 'Ascari'],
  [869, 920, 11, 'Parabolica'],
];
const fuji: Landmark[] = [
  [146, 187, 1, 'TGR'],
  [272, 311, 3, 'Coca-Cola'],
  [332, 407, 4, '100R'],
  [427, 468, 6, 'Advan'],
  [490, 538, 7, '300R'],
  [608, 658, 10, 'Dunlop'],
  [670, 705, 13, 'T13'],
  [725, 774, 15, 'GR Supra'],
  [791, 837, 16, 'Panasonic'],
];
export function landmark(track: string, length: number, apexD: number) {
  const key = track
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  const map =
    ['interlagos', 'autodromo jose carlos pace'].includes(key) &&
    length >= 4150 &&
    length <= 4400
      ? interlagos
      : ['autodromo nazionale monza', 'monza'].includes(key) &&
          length >= 5650 &&
          length <= 5900
        ? monza
        : ['fuji speedway', 'fuji speedway gp'].includes(key) &&
            length >= 4400 &&
            length <= 4650
          ? fuji
          : [];
  const found = map.find(([a, b]) => apexD * 1000 >= a && apexD * 1000 <= b);
  return found ? { turn: found[2], name: found[3] } : null;
}

type Track = {
  trackName: string;
  trackLengthM: number;
  samples: readonly Pick<PaceSample, 'd' | 'x' | 'z'>[];
};
export function cornerDirection(track: Track, d: number) {
  const at = (m: number) =>
    track.samples.find((p) => p.d >= d + m / track.trackLengthM);
  const a = at(-32),
    b = at(0),
    c = at(32);
  if (
    !a ||
    !b ||
    !c ||
    a.x == null ||
    a.z == null ||
    b.x == null ||
    b.z == null ||
    c.x == null ||
    c.z == null ||
    (c.d - a.d) * track.trackLengthM > 100
  )
    return null;
  // LMU horizontal coordinates are X/Z. Ignore straight segments and weak bends.
  const dx = b.x - a.x,
    dz = b.z - a.z,
    ex = c.x - b.x,
    ez = c.z - b.z;
  const sin = (dx * ez - dz * ex) / (Math.hypot(dx, dz) * Math.hypot(ex, ez));
  return sin > 0.22 ? 'tip.left' : sin < -0.22 ? 'tip.right' : null;
}

export function cornerLabel(
  track: Track,
  c: Pick<CornerSegment, 'apexD' | 'index'>,
  total: number,
  locale: Locale,
  spoken = false,
) {
  const place = landmark(track.trackName, track.trackLengthM, c.apexD);
  if (place) {
    if (place.name === 'T13')
      return spoken ? t('tip.thirteen', undefined, locale) : place.name;
    if (!spoken) return 'T' + place.turn + ' · ' + place.name;
    if (place.name === 'Junção') return t('tip.juncao', undefined, locale);
    if (place.name === 'Laranjinha') return t('tip.eight', undefined, locale);
    return t('tip.place', place, locale);
  }
  const key =
    c.index === 1 && c.apexD < 0.25
      ? 'tip.first'
      : c.index === total && c.apexD > 0.7
        ? 'tip.last'
        : c.apexD < 0.33
          ? 'tip.early'
          : c.apexD < 0.67
            ? 'tip.middle'
            : 'tip.end';
  const fallback = t(key, { n: c.index }, locale);
  const side = cornerDirection(track, c.apexD);
  return side ? t(side, { place: fallback }, locale) : fallback;
}
