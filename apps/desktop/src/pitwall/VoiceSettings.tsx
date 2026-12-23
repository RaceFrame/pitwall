import { useEffect, useRef, useState } from 'react';
import { useT } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import { usePreference } from './referenceChoice';
import { message, VoiceLap } from './voiceCoach';
import { chatter, keepSpeaking, CoachRadio } from './coachRadio';
import type { LiveReference } from './useReferenceLapLoader';

const enabledKey = 'pitwall.coach.voice.v1';
const chatterKey = 'pitwall.coach.chatter.v1';

function useChatter() {
  const [value, choose] = usePreference(chatterKey);
  return [
    value === 'quiet' || value === 'frequent' ? value : 'normal',
    choose,
  ] as const;
}

function useVoice() {
  const synth = window.speechSynthesis;
  const { locale } = useT();
  const [id, choose] = usePreference('pitwall.voice.' + locale);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!synth) return;
    const refresh = () =>
      setVoices(
        synth
          .getVoices()
          .filter(
            (v) => v.localService && v.lang.toLowerCase().startsWith(locale),
          ),
      );
    refresh();
    synth.addEventListener('voiceschanged', refresh);
    return () => synth.removeEventListener('voiceschanged', refresh);
  }, [locale, synth]);
  const voice =
    voices.find((v) => v.voiceURI === id) ??
    voices.find((v) => /\b(Paul|David|Mark|George)\b/i.test(v.name)) ??
    voices[0];
  return { voices, voice, choose };
}
function speak(
  text: string,
  voice: SpeechSynthesisVoice,
  events: {
    onError: (event: SpeechSynthesisErrorEvent) => void;
    onEnd?: () => void;
    onStart?: () => void;
  },
) {
  const synth = window.speechSynthesis;
  if (!synth || synth.speaking || synth.pending) return false;
  const say = new SpeechSynthesisUtterance(text);
  say.voice = voice;
  say.lang = voice.lang;
  say.onstart = events.onStart ?? null;
  say.onend = events.onEnd ?? null;
  say.onerror = events.onError;
  synth.speak(say);
  return true;
}

export function VoiceSettings() {
  const { t, locale } = useT();
  const [enabled, enable] = usePreference(enabledKey);
  const [level, setLevel] = useChatter();
  const { voices, voice, choose } = useVoice();
  const [error, setError] = useState(false);
  return (
    <section className="card coach-options">
      <div>
        <strong>{t('voice.title')}</strong>
        <p>{t('voice.hint')}</p>
      </div>
      <label className="hud-check">
        <input
          type="checkbox"
          checked={enabled === '1'}
          disabled={!voice && !enabled}
          onChange={(e) => enable(e.target.checked ? '1' : '')}
        />
        {t('voice.enable')}
      </label>
      <label>
        {t('voice.chatter')}{' '}
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="quiet">{t('voice.quiet')}</option>
          <option value="normal">{t('voice.normal')}</option>
          <option value="frequent">{t('voice.frequent')}</option>
        </select>
      </label>
      {voice && (
        <>
          <select
            aria-label={t('voice.title')}
            value={voice.voiceURI}
            onChange={(e) => choose(e.target.value)}
          >
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>
          <button
            className="btn"
            onClick={() => {
              setError(false);
              speak(
                message(
                  {
                    place: t('tip.juncao'),
                    loss: 0.4,
                    late: false,
                    kind: 'ai',
                    tip: { type: 'entry' },
                  },
                  locale,
                ),
                voice,
                {
                  onError: ({ error }) => {
                    if (error !== 'canceled' && error !== 'interrupted')
                      setError(true);
                  },
                },
              );
            }}
          >
            {t('voice.test')}
          </button>
        </>
      )}
      {(!voice || error) && <p role="status">{t('voice.unavailable')}</p>}
    </section>
  );
}

// Mount once in the control window so the overlay cannot speak twice.
export function LiveVoice({
  reference,
}: {
  reference: LiveReference | null | undefined;
}) {
  const [enabled] = usePreference(enabledKey);
  const [level] = useChatter();
  const { voice } = useVoice();
  const { locale } = useT();
  const latest = useRef(reference);
  useEffect(() => {
    latest.current = reference;
  }, [reference]);
  const status = useTelemetryStore((s) => s.status);
  const session = useTelemetryStore((s) => s.session);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (
      !synth ||
      !voice ||
      enabled !== '1' ||
      status !== 'driving' ||
      session?.source !== 'lmu'
    )
      return;
    const lap = new VoiceLap(locale, session, chatter[level].reminderLaps);
    const radio = new CoachRadio(locale, chatter[level]);
    let speaking: { focus: VoiceLap['focus']; started: boolean } | undefined;
    const say = (text: string, onStart: () => void) => {
      if (speaking) return;
      const current = { focus: lap.focus, started: false };
      speaking = current;
      const release = () => {
        if (speaking === current) speaking = undefined;
      };
      const queued = speak(text, voice, {
        onError: release,
        onEnd: () => {
          if (speaking === current && current.started)
            lap.confirmFocus(current.focus);
          release();
        },
        onStart: () => {
          if (speaking !== current) return;
          current.started = true;
          onStart();
        },
      });
      if (!queued) release();
    };
    const stop = useTelemetryStore.subscribe(
      ({ frame, status, session: active }, prev) => {
        if (
          !latest.current ||
          status !== 'driving' ||
          active !== session ||
          frame === prev.frame
        )
          return;
        const feedback = lap.update(frame, latest.current, speaking?.focus);
        if (speaking && (lap.invalidLap || !keepSpeaking(frame, speaking))) {
          speaking = undefined;
          synth.cancel();
        }
        if (!lap.invalidLap)
          radio.update(frame, latest.current, lap.focus, feedback, say);
      },
    );
    return () => {
      stop();
      speaking = undefined;
      synth.cancel();
    };
  }, [
    enabled,
    voice,
    locale,
    status,
    session,
    level,
    reference?.id,
    reference?.kind,
    reference?.lapTimeMs,
  ]);
  return null;
}
