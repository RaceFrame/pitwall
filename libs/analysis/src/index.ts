export {
  buildExportFilename,
  computeDeltaCurve,
  computeTrackDeltaSegments,
  downloadSessionJson,
  findBestLapIndex,
  findSecondBestLapIndex,
  findNearestTrackPoint,
  formatRelativeTime,
  generateDemoSession,
  interpolateSample,
  interpolateTrackPoint,
  isCompleteLap,
  parseRecordedSessionJson,
  projectTrackPoints,
  sanitizeLapSamples,
  SIM_BADGE_META,
  summarizeSession,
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
  carDistanceMetres,
  detectCornerSegments,
  hasTrackCoordinates,
  interpolateSampleByTime,
  sampleCarPose,
  type CarPose,
  type CornerSegment,
  type ReplaySyncMode,
} from './lib/ghostReplayUtils';

export {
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
  type SharedSessionMetadata,
  type SharedSessionReceipt,
  type SharedSessionRecord,
} from './lib/shareClient';
