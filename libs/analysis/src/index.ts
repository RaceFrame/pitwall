export { AnalysisDialog } from './lib/AnalysisDialog';
export {
  buildExportFilename,
  buildSmoothSvgPath,
  catmullRomBezierControls,
  computeDeltaCurve,
  computeTrackDeltaSegments,
  downloadSessionJson,
  findBestLapIndex,
  findSecondBestLapIndex,
  findNearestTrackPoint,
  formatRelativeTime,
  generateDemoSession,
  hasVirtualEnergyData,
  interpolateSample,
  interpolateTrackPoint,
  isCompleteLap,
  parseRecordedSessionJson,
  projectTrackPoints,
  sanitizeLapSamples,
  SIM_BADGE_META,
  summarizeSession,
  sessionWeather,
  type Conditions,
  type DeltaPoint,
  type LapSample,
  type RecordedLap,
  type RecordedSession,
  type RecordedSessionSummary,
  type SimBadgeMeta,
  type TrackDeltaMap,
  type TrackDeltaSegment,
  type TrackPoint,
} from './lib/analysisUtils';

export { comparePace, paceAt, paceZones, optimalPace, type PaceSample } from './lib/referencePace';
export { measureCorner, coachable, drivingTip, type DrivingPoint, type CornerMeasure } from './lib/referencePace';
export { landmark, cornerLabel, cornerDirection } from './lib/landmarks';
export { cornerTrends } from './lib/cornerTrends';
export {
  coachProgress,
  measuredPasses,
  lateOnOwnLap,
  type CoachFocus,
  type CoachProgress,
} from './lib/coachProgress';
export { sameConditions, usableLap, paceLaps, lapStints } from './lib/comparison';
export { buildCoaching, evaluateGoal, type Coaching, type Progress } from './lib/coach';

export { SyncChart, type SyncChartProps } from './lib/SyncChart';

export {
  CMP_COLOR,
  REF_COLOR,
  TRACK_MAP_H,
  TRACK_MAP_PAD,
  TRACK_MAP_W,
  TrackMapCard,
  type TrackMapCardProps,
} from './lib/TrackMapCard';

export {
  SessionAnalysisView,
  type SessionAnalysisViewProps,
} from './lib/SessionAnalysisView';

export {
  GhostReplayView,
  type GhostReplayViewProps,
} from './lib/GhostReplayView';

export {
  StintReportView,
  type StintReportViewProps,
} from './lib/StintReportView';

export {
  buildStintReport,
  estimateTrackLengthMetres,
  type CornerBreakdown,
  type CornerFocus,
  type StintGrade,
  type StintLapPoint,
  type StintReport,
  type StintScoreAxis,
} from './lib/stintReport';

export {
  buildTrackSpline,
  carDistanceMetres,
  detectCornerSegments,
  evaluateSplineSegment,
  hasTrackCoordinates,
  interpolateSampleByTime,
  sampleCarPose,
  sampleCarPoseOnSpline,
  type CarPose,
  type CornerSegment,
  type ReplaySyncMode,
  type SplineSegment,
  type TrackSpline,
} from './lib/ghostReplayUtils';

export {
  buildSharedSessionLapRows,
  decodeSessionBytes,
  DEFAULT_SHARE_BASE_URL,
  encodeSessionPayload,
  fetchSharedSession,
  generateShareId,
  getShareConfigFromEnv,
  isShareConfigured,
  TELEMETRY_BUCKET,
  uploadSharedSession,
  type ShareConfig,
  type SharedSessionLapRow,
  type SharedSessionMetadata,
  type SharedSessionReceipt,
  type SharedSessionRecord,
} from './lib/shareClient';
