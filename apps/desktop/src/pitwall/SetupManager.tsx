import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useT } from '@pitwall/ui';
import './setupManager.css';

type Item = { track: string; file: string; vehicle: string | null };
type Library = { items: Item[]; tracks: string[] };
type Field = { index: number; label: string; editable: boolean };
type Setup = {
  revision: string;
  vehicle: string;
  symmetric: boolean;
  settings: Record<string, Field>;
};
type Preview = {
  track: string;
  file: string;
  changes: Record<string, [number, number]>;
};
const key = (row: Item) => row.track + '/' + row.file;
const title = (id: string) =>
  id.replace(/Setting$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');

const groups = [
  ['brakes', /brake|disc|duct/i],
  ['tyres', /tyre|tire|pressure|camber|toe|caster/i],
  ['aero', /wing|splitter|aero|diffuser|gurney/i],
  [
    'suspension',
    /spring|packer|damper|bump|rebound|rideheight|suspension|antiroll|wheelrate|arb/i,
  ],
  ['strategy', /fuel|pitstop/i],
  [
    'drive',
    /gear|engine|diff|driv|power|traction|motor|ratio|clutch|electr|hybrid|abs|throttle/i,
  ],
  ['other', /.*/],
] as const;
const fieldNames = {
  RW: 'rear',
  FW: 'front',
  Pressure: 'pressure',
  Camber: 'camber',
  ToeIn: 'toe',
  RideHeight: 'height',
  Fuel: 'fuel',
  BrakeBias: 'bias',
  BrakeDuct: 'duct',
  Spring: 'spring',
} as const;

export function SetupManager() {
  const { t } = useT();
  const [generation, setGeneration] = useState(0);
  const [library, setLibrary] = useState<Library>();
  const [filter, setFilter] = useState('');
  const [source, setSource] = useState<Item>();
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const desktop = '__TAURI_INTERNALS__' in window;
  async function refresh(created?: Preview) {
    setLoading(true);
    try {
      const lib = await invoke<Library>('setup_list');
      setLibrary(lib);
      setGeneration((n) => n + 1);
      const selected = lib.items.find(
        (item) => item.track === created?.track && item.file === created.file,
      );
      if (selected) {
        setFilter('');
        setSource(selected);
      } else if (
        !source ||
        !lib.items.some((item) => key(item) === key(source))
      )
        setSource(lib.items.find((item) => item.vehicle));
      setMessage(
        created
          ? t('setup.savedNotice', { track: created.track, file: created.file })
          : '',
      );
    } catch (e) {
      setMessage(String(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (desktop) void refresh();
  }, []);
  const visible = library?.items.filter((row) =>
    (key(row) + ' ' + row.vehicle)
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="scroll page-anim setup-page">
      <div className="setup-header">
        <h2>{t('setup.libraryTitle')}</h2>
        {desktop && (
          <button
            className="btn"
            disabled={loading}
            onClick={() => void refresh()}
          >
            {t('common.refresh')}
          </button>
        )}
      </div>
      {!desktop && <div className="card">{t('setup.desktopOnly')}</div>}
      {message && <p role="status">{message}</p>}
      {library && (
        <div className="setup-layout">
          <aside className="card">
            <input
              aria-label={t('setup.filterAria')}
              placeholder={t('setup.filterPlaceholder')}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <p>
              {t('setup.countOf', {
                visible: visible?.length ?? 0,
                total: library.items.length,
              })}
            </p>
            {!library.items.length && <p>{t('setup.emptyHint')}</p>}
            {visible?.map((row) => (
              <button
                className="setup-source"
                key={key(row)}
                aria-pressed={source && key(source) === key(row)}
                onClick={() => {
                  setSource(row);
                  setMessage('');
                }}
              >
                <b>{row.track}</b>
                <strong>{row.file}</strong>
                <span>{row.vehicle ?? t('setup.unsupported')}</span>
              </button>
            ))}
          </aside>
          {source && (
            <Editor
              key={key(source) + generation}
              row={source}
              tracks={library.tracks}
              onSaved={refresh}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Editor({
  row,
  tracks,
  onSaved,
}: {
  row: Item;
  tracks: string[];
  onSaved: (p: Preview) => Promise<void>;
}) {
  const { t } = useT();
  const [setup, setSetup] = useState<Setup>();
  const [error, setError] = useState('');
  const [name, setName] = useState(row.file.slice(0, -4) + '_v2');
  const [destination, setDestination] = useState(row.track);
  const [changes, setChanges] = useState<Record<string, number>>({});
  const [section, setSection] = useState('');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void invoke<Setup>('setup_read', { track: row.track, file: row.file })
      .then((data) => {
        if (current) setSetup(data);
      })
      .catch((e) => {
        if (current) setError(String(e));
      });
    return () => {
      current = false;
    };
  }, [row.track, row.file]);
  if (!setup)
    return <section className="card">{error || t('setup.reading')}</section>;
  const fields = Object.entries(setup.settings);
  const sections = Array.from(new Set(fields.map(([id]) => id.split('.')[0])));
  function label(id: string) {
    const raw = id.split('.')[1].replace(/Setting$/, '');
    const key = fieldNames[raw as keyof typeof fieldNames];
    return key ? t(`set.${key}`) : title(raw);
  }
  const selected = fields.filter(
    ([id, field]) =>
      (!section || id.startsWith(section + '.')) &&
      [title(id), label(id), field.label]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const grouped = groups.map(([group]) => ({
    group,
    rows: selected.filter(
      ([id]) => groups.find(([, pattern]) => pattern.test(id))?.[0] === group,
    ),
  }));
  async function run(save: boolean) {
    setError('');
    setBusy(true);
    try {
      const result = await invoke<Preview>(
        save ? 'setup_create' : 'setup_preview',
        {
          draft: {
            track: row.track,
            file: row.file,
            revision: setup?.revision,
            name,
            destination,
            changes,
          },
        },
      );
      if (save) await onSaved(result);
      else setPreview(result);
    } catch (e) {
      setError(String(e));
      setPreview(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card setup-editor">
      <h3>{setup.vehicle}</h3>
      <p>{t('setup.base', { track: row.track, file: row.file })}</p>
      <p>{t('local.original', { id: setup.revision.slice(0, 8) })}</p>
      <p>
        {t('setup.editHint')} {setup.symmetric ? t('setup.symmetricHint') : ''}
      </p>
      <fieldset disabled={busy}>
        <div className="setup-line">
          <label>
            {t('setup.newName')}
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setPreview(undefined);
              }}
            />
          </label>
          <label>
            {t('setup.saveTo')}
            <select
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                setPreview(undefined);
              }}
            >
              {tracks.map((track) => (
                <option key={track}>{track}</option>
              ))}
            </select>
          </label>
        </div>
        {destination !== row.track && <p>{t('setup.trackChanged')}</p>}
        <div className="setup-line">
          <select
            aria-label={t('setup.sectionAria')}
            value={section}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">{t('setup.allSections')}</option>
            {sections.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            aria-label={t('setup.searchAria')}
            placeholder={t('setup.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="setup-fields">
          {grouped.map(
            ({ group, rows }) =>
              rows.length > 0 && (
                <section key={group}>
                  <h4>{t(`set.${group}`)}</h4>
                  <p>{t(`set.${group}Help`)}</p>
                  {rows.map(([id, field]) => (
                    <div className="setup-field" key={id}>
                      <div>
                        <small>{id.split('.')[0]}</small>
                        <div title={id}>{label(id)}</div>
                      </div>
                      <span>
                        {field.label || '—'} · #{field.index}
                      </span>
                      <input
                        aria-label={id}
                        type="number"
                        step={1}
                        min={0}
                        max={65535}
                        disabled={!field.editable}
                        value={
                          Number.isNaN(changes[id])
                            ? ''
                            : (changes[id] ?? field.index)
                        }
                        onChange={(e) => {
                          const next = { ...changes };
                          const n = e.target.valueAsNumber;
                          if (n === field.index) delete next[id];
                          else next[id] = n;
                          setChanges(next);
                          setPreview(undefined);
                        }}
                      />
                    </div>
                  ))}
                </section>
              ),
          )}
          {!selected.length && <p>{t('setup.noMatches')}</p>}
        </div>
        {error && <p role="alert">{error}</p>}
        {preview && (
          <div className="setup-preview">
            <b>
              {preview.track} / {preview.file}
            </b>
            {Object.entries(preview.changes).map(([id, [from, to]]) => (
              <div key={id}>
                {id.split('.')[0]} · {label(id)} {from} → {to}
              </div>
            ))}
            {!Object.keys(preview.changes).length && (
              <div>{t('setup.exactCopy')}</div>
            )}
          </div>
        )}
        <div className="setup-header">
          <button
            className="btn ghost"
            onClick={() => {
              setChanges({});
              setPreview(undefined);
              setError('');
            }}
          >
            {t('setup.resetEdits')}
          </button>
          <button
            className="btn primary"
            disabled={
              !name.trim() ||
              Object.values(changes).some(
                (n) => !Number.isInteger(n) || n < 0 || n > 65535,
              )
            }
            onClick={() => void run(!!preview)}
          >
            {preview ? t('setup.saveNew') : t('setup.previewChanges')}
          </button>
        </div>
      </fieldset>
    </section>
  );
}
