/* ============================================================
   PITWALL — Brake Point Indicator & Live Corner Speed/Gear Coach.
   Inspired by GO Fast's Brake Indicator + Speed/Gear Comparison:
   * 5-segment countdown approach bar before each reference braking point
   * Live brake-pressure match bar during the braking zone
   * Live speed & gear comparison against the reference lap
   ============================================================ */
import { useMemo } from 'react';
import { t as translate, type Locale } from '@pitwall/core';
import { useT } from './i18n';
import { WidgetFrame } from './WidgetFrame';
import { useTelemetry } from './telemetry';
import { computeBrakeCue, detectBrakeZones, useOptionalReferenceLap } from './referenceLap';

const SEGMENTS = 5;

function fmtGearLabel(g: number): string {
  if (g < 0) return 'R';
  if (g === 0) return 'N';
  return `G${g}`;
}

function stageStyle(stage: ReturnType<typeof computeBrakeCue>['stage'], locale: Locale) {
  switch (stage) {
    case 'brake_now':
      return { label: translate('widget.brake.stage.brake_now', undefined, locale), color: '#ff3b46', bg: 'rgba(255, 59, 70, 0.22)' };
    case 'braking':
      return { label: translate('widget.brake.stage.braking', undefined, locale), color: '#ff3b46', bg: 'rgba(255, 59, 70, 0.16)' };
    case 'prepare':
      return { label: translate('widget.brake.stage.prepare', undefined, locale), color: '#ffb020', bg: 'rgba(255, 176, 32, 0.18)' };
    case 'approaching':
      return { label: translate('widget.brake.stage.approaching', undefined, locale), color: '#00e5ff', bg: 'rgba(0, 229, 255, 0.14)' };
    default:
      return { label: translate('widget.brake.stage.idle', undefined, locale), color: 'var(--tx-2)', bg: 'rgba(255, 255, 255, 0.05)' };
  }
}

export function BrakeIndicatorWidget() {
  const { locale, t } = useT();
  const tel = useTelemetry(60);
  const refLap = useOptionalReferenceLap();

  const zones = useMemo(
    () => (refLap ? detectBrakeZones(refLap.samples) : []),
    [refLap],
  );

  if (refLap?.kind==='ai'||refLap?.kind==='optimal') {
    return <WidgetFrame title={t('widget.brake.title')} accentWord={t('widget.brake.accent')} tag={refLap.label}>
      <div className="mono" style={{padding:6,fontSize:12}}>{t('ref.timingOnly')}</div>
    </WidgetFrame>;
  }
  if (!refLap || zones.length === 0) {
    return (
      <WidgetFrame title={t('widget.brake.title')} accentWord={t('widget.brake.accent')} tag={t('widget.brake.noPbYet')}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '4px 2px',
          }}
        >
          <span
            className="mono"
            style={{
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: '0.1em',
              padding: '2px 7px',
              borderRadius: 5,
              background: 'rgba(0,229,255,0.12)',
              color: 'var(--accent)',
              border: '1px solid rgba(0,229,255,0.35)',
            }}
          >
            {t('widget.brake.recordingRef')}
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--tx-1)' }}>
            {t('widget.brake.emptyHint')}
          </span>
        </div>
      </WidgetFrame>
    );
  }

  const rawCue = computeBrakeCue(zones, refLap.samples, tel.lapPhase, tel.speed, refLap.trackLengthM);
  const cue = tel.speedLimiterActive
    ? { ...rawCue, stage: 'idle' as const, countdownProgress: 0, timeToBrakeS: 99 }
    : rawCue;
  const meta = stageStyle(cue.stage, locale);

  const refSpd = cue.refNow?.spd ?? tel.speed;
  const refGear = cue.refNow?.g ?? tel.gear;
  const spdDiff = Math.round(tel.speed - refSpd);
  const litSegments = Math.ceil(cue.countdownProgress * SEGMENTS);

  const isBrakingZone = cue.stage === 'braking';
  const liveBrakePct = Math.round(Math.max(0, Math.min(1, tel.brake)) * 100);
  const refBrakePct = Math.round(Math.max(0, Math.min(1, cue.refNow?.brk ?? 0)) * 100);

  return (
    <WidgetFrame
      title={t('widget.brake.title')}
      accentWord={t('widget.brake.accent')}
      tag={refLap.label}
      style={
        cue.stage === 'brake_now'
          ? { borderColor: 'rgba(255, 59, 70, 0.85)' }
          : cue.stage === 'prepare'
            ? { borderColor: 'rgba(255, 176, 32, 0.55)' }
            : undefined
      }
    >
      {/* Top status row: Stage badge + next corner target */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
        <span
          className={`mono${cue.stage === 'brake_now' ? ' brake-pulse' : ''}`}
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.12em',
            padding: '2px 8px',
            borderRadius: 5,
            background: meta.bg,
            color: meta.color,
            border: `1px solid ${cue.stage === 'idle' ? 'rgba(255,255,255,0.08)' : meta.color}`,
          }}
        >
          {meta.label}
        </span>

        {cue.zone && (
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-1)' }}>
            {t('widget.brake.target')} <b style={{ color: 'var(--tx-0)' }}>G{cue.zone.targetGear}</b> ·{' '}
            <b style={{ color: 'var(--tx-0)' }}>{Math.round(cue.zone.minSpeedKmh)}</b> km/h
          </span>
        )}

        <span
          className="mono"
          style={{
            marginLeft: 'auto',
            fontSize: 11.5,
            fontWeight: 700,
            color: cue.stage === 'idle' ? 'var(--tx-2)' : meta.color,
          }}
        >
          {isBrakingZone
            ? `${liveBrakePct}%`
            : cue.timeToBrakeS < 10
              ? `${cue.timeToBrakeS.toFixed(1)}s`
              : '--'}
        </span>
      </div>

      {/* Middle cue bar: 5-segment countdown OR live vs reference brake pressure */}
      {isBrakingZone ? (
        <div style={{ marginBottom: 8 }}>
          <div
            style={{
              height: 12,
              borderRadius: 4,
              background: 'rgba(255,255,255,0.08)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: '100%',
                transform: `scaleX(${liveBrakePct / 100})`,
                transformOrigin: 'left',
                background: 'linear-gradient(90deg, #b81d28, #ff3b46)',
              }}
            />
            {/* Target reference pressure tick */}
            <div
              style={{
                position: 'absolute',
                left: `${refBrakePct}%`,
                top: 0,
                bottom: 0,
                width: 3,
                marginLeft: -1.5,
                background: '#ffffff',
                boxShadow: '0 0 6px #ffffff',
              }}
            />
          </div>
          <div
            className="mono"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 9.5,
              color: 'var(--tx-2)',
              marginTop: 3,
            }}
          >
            <span>{t('widget.brake.you')} {liveBrakePct}%</span>
            <span>{t('widget.brake.ref')} {refBrakePct}%</span>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
          {Array.from({ length: SEGMENTS }).map((_, i) => {
            const active = i < litSegments;
            const segColor =
              i < 2 ? '#00e5ff' : i < 4 ? '#ffb020' : '#ff3b46';
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 10,
                  borderRadius: 3,
                  background: active ? segColor : 'rgba(255,255,255,0.07)',
                  boxShadow: active ? `0 0 8px ${segColor}` : 'none',
                  transition: 'background 0.06s',
                }}
              />
            );
          })}
        </div>
      )}

      {/* Bottom comparison strip: live Speed & Gear vs Reference */}
      <div
        className="mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 11,
          paddingTop: 6,
          borderTop: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <span style={{ color: 'var(--tx-2)' }}>
          {t('widget.brake.spd')}{' '}
          <b style={{ color: 'var(--tx-0)' }}>{Math.round(tel.speed)}</b>
          <span style={{ color: 'var(--tx-2)' }}>/{Math.round(refSpd)}</span>{' '}
          <b
            style={{
              color:
                spdDiff > 1 ? 'var(--good)' : spdDiff < -1 ? 'var(--bad)' : 'var(--tx-2)',
            }}
          >
            {spdDiff > 0 ? `+${spdDiff}` : spdDiff}
          </b>
        </span>

        <span style={{ color: 'var(--tx-2)' }}>
          {t('widget.brake.gear')}{' '}
          <b
            style={{
              color: tel.gear === refGear ? 'var(--good)' : 'var(--warn)',
            }}
          >
            {fmtGearLabel(tel.gear)}
          </b>
          <span style={{ color: 'var(--tx-2)' }}>/{fmtGearLabel(refGear)}</span>
        </span>
      </div>
    </WidgetFrame>
  );
}
