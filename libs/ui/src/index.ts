/* Cockpit design system — load the shared tokens & classes as a side effect
   so any app importing @pitwall/ui gets the PITWALL theme. */
import './pitwall/theme.css';

/* ---- PITWALL design (cockpit HUD widgets + chrome) ---- */
export { Icon, ICONS } from './pitwall/icons';
export type { IconName, IconProps } from './pitwall/icons';

export { WidgetFrame } from './pitwall/WidgetFrame';
export type { WidgetFrameProps } from './pitwall/WidgetFrame';

export { HudStyleProvider, useHudStyle } from './pitwall/hudStyle';
export type { HudStyle } from './pitwall/hudStyle';

export { LanguageSwitcher, useLocale, useT } from './pitwall/i18n';
export type { LanguageSwitcherProps } from './pitwall/i18n';

export {
  buildSyntheticReferenceLap,
  computeBrakeCue,
  detectBrakeZones,
  forwardDist,
  ReferenceLapProvider,
  TrackOutlineProvider,
  type TrackOutline,
  referenceDelta,
  sampleReferenceAt,
  sampleReferenceWindow,
  useOptionalReferenceLap,
  useReferenceLap,
  wrapDist,
} from './pitwall/referenceLap';
export type {
  BrakeCue,
  BrakeCueStage,
  BrakeZone,
  GhostWindowPoint,
  ReferenceLap,
  ReferenceSample,
} from './pitwall/referenceLap';

export { useTelemetry, useTelemetryFeed, TelemetryProvider, tireColor, displayedTyreTemp, fmtTime } from './pitwall/telemetry';
export type { SimState, TelemetryFeed } from './pitwall/telemetry';

export {
  InputsWidget,
  BrakeIndicatorWidget,
  RadarWidget,
  TiresWidget,
  WeatherFlagsWidget,
  LmuRaceCraftWidget,
  TrackMapWidget,
  DeltaWidget,
  FuelWidget,
  EnergyWidget,
  ElectronicsWidget,
  RelativeWidget,
  StandingsWidget,
  WIDGET_CATALOG,
} from './pitwall/widgets';
export type { WidgetCatalogEntry } from './pitwall/widgets';

export {
  CLASS_META,
  computeRelativeRows,
  evaluateBlindSpots,
  formatStandingsGap,
  signedTrackDist,
} from './pitwall/multicarUtils';
export type { BlindSpotAlert, ClassBadgeMeta, RelativeRow } from './pitwall/multicarUtils';

/* ---- generic presentational primitives (also used by the web dashboard) ---- */
export { Widget } from './lib/Widget';
export type { WidgetProps } from './lib/Widget';

export { Gauge } from './lib/Gauge';
export type { GaugeProps } from './lib/Gauge';

export { BarMeter } from './lib/BarMeter';
export type { BarMeterProps } from './lib/BarMeter';

export { ValueReadout } from './lib/ValueReadout';
export type { ValueReadoutProps } from './lib/ValueReadout';

export { TyreTempGrid } from './lib/TyreTempGrid';
export type { TyreTempGridProps } from './lib/TyreTempGrid';
