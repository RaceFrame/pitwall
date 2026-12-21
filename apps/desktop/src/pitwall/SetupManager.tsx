import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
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

export function SetupManager() {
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
          ? 'Saved ' +
              created.track +
              ' / ' +
              created.file +
              '. Load the new setup in the LMU garage.'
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
        <h2>Setup library</h2>
        {desktop && (
          <button
            className="btn"
            disabled={loading}
            onClick={() => void refresh()}
          >
            Refresh
          </button>
        )}
      </div>
      {!desktop && (
        <div className="card">
          Open PITWALL Desktop to read and create local LMU setups. Browser
          previews cannot access your Steam files.
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {library && (
        <div className="setup-layout">
          <aside className="card">
            <input
              aria-label="Filter setups"
              placeholder="Circuit, car or filename"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <p>
              {visible?.length} of {library.items.length} setups
            </p>
            {!library.items.length && (
              <p>Save a base setup in the LMU garage and refresh.</p>
            )}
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
                <span>{row.vehicle ?? 'Unsupported format'}</span>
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
    return <section className="card">{error || 'Reading setup…'}</section>;
  const fields = Object.entries(setup.settings);
  const sections = Array.from(new Set(fields.map(([id]) => id.split('.')[0])));
  const selected = fields.filter(
    ([id]) =>
      (!section || id.startsWith(section + '.')) &&
      title(id).toLowerCase().includes(query.toLowerCase()),
  );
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
      <p>
        Base · {row.track} / {row.file}
      </p>
      <p>
        Edit game indices. Labels show the original setting. Check limits and
        units in LMU before driving.{' '}
        {setup.symmetric ? 'Left and right changes are mirrored.' : ''}
      </p>
      <fieldset disabled={busy}>
        <div className="setup-line">
          <label>
            New setup name
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setPreview(undefined);
              }}
            />
          </label>
          <label>
            Save to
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
        {destination !== row.track && (
          <p>Track changed. Check the car, aero package and gearing in LMU.</p>
        )}
        <div className="setup-line">
          <select
            aria-label="Section"
            value={section}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">All sections</option>
            {sections.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            aria-label="Search parameters"
            placeholder="Find a parameter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="setup-fields">
          {selected.map(([id, field]) => (
            <div className="setup-field" key={id}>
              <div>
                <small>{id.split('.')[0]}</small>
                <div>{title(id.split('.')[1])}</div>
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
                  Number.isNaN(changes[id]) ? '' : (changes[id] ?? field.index)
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
          {!selected.length && <p>No matching settings.</p>}
        </div>
        {error && <p role="alert">{error}</p>}
        {preview && (
          <div className="setup-preview">
            <b>
              {preview.track} / {preview.file}
            </b>
            {Object.entries(preview.changes).map(([id, [from, to]]) => (
              <div key={id}>
                {title(id)}　{from} → {to}
              </div>
            ))}
            {!Object.keys(preview.changes).length && <div>Exact copy</div>}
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
            Reset edits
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
            {preview ? 'Save new setup' : 'Preview changes'}
          </button>
        </div>
      </fieldset>
    </section>
  );
}
