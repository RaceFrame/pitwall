import { fmtTime, useT } from '@pitwall/ui';
import type { RecordedSession } from '@pitwall/analysis';
import { comboKey } from './driverMetrics';
import {
  choiceId,
  eligible,
  referenceKey,
  usePreference,
} from './referenceChoice';

export function ReferencePicker({ session }: { session: RecordedSession }) {
  const { t } = useT();
  const [pin, setPin] = usePreference(referenceKey(comboKey(session)));
  const laps = session.laps
    .map((lap, i) => ({ lap, id: choiceId(session, i) }))
    .filter(({ lap }) => eligible(lap));
  const other = pin && !laps.some((row) => row.id === pin);
  return (
    <section className="card coach-options">
      <div>
        <strong>{t('ref.title')}</strong>
        <p>
          {t('ref.hint')} · {session.carName} · {session.trackName}
        </p>
      </div>
      <select
        aria-label={t('ref.title')}
        value={pin}
        onChange={(e) => setPin(e.target.value)}
      >
        <option value="">{t('ref.auto')}</option>
        {other && (
          <option disabled value={pin}>
            {t('ref.other')}
          </option>
        )}
        {laps.map(({ lap, id }) => (
          <option key={id} value={id}>
            {t('ref.lap', { n: lap.lapNumber })} ·{' '}
            {fmtTime(lap.lapTimeMs / 1000)}
          </option>
        ))}
      </select>
      {!laps.length && <p>{t('ref.empty')}</p>}
    </section>
  );
}
