import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, MapPin, Plus, Search, Trash2, X } from 'lucide-react';
import { Sheet } from './Sheet';
import { Silhouette } from './Shape';
import { Shape } from '../lib/geo';
import { Foil, PlaceKey, Visit, keyOf } from '../lib/model';
import { COUNTRIES, COUNTRIES_WITH_STATES, PlaceInfo, STATES, getCity, placeInfo, search } from '../lib/places';
import { CITY_LORE, COUNTRY_LORE, HELLO, STATE_CAPITALS } from '../data/lore';
import { revealColor } from '../lib/theme';
import { getPhoto } from '../lib/storage';
import { shrinkPhoto } from '../lib/photos';
import { parentCountry } from '../state/useTravel';
import { useTowns } from '../lib/towns';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_PHOTOS = 8;

interface Props {
  placeKey: PlaceKey | null;
  onClose: () => void;
  shapes: Map<string, Shape>;
  visits: Record<string, Visit> | null;
  dark: boolean;
  foil?: Foil;
  readOnly?: boolean;
  profileId?: string;
  onScratch?: (key: PlaceKey) => void;
  onRemove?: (key: PlaceKey) => void;
  onUpdate?: (key: PlaceKey, patch: Partial<Visit>) => void;
  onAddPhoto?: (key: PlaceKey, blob: Blob) => Promise<void>;
  onRemovePhoto?: (key: PlaceKey, id: string) => Promise<void>;
  onSelect: (key: PlaceKey) => void;
}

export function PlaceSheet(props: Props) {
  const { placeKey, onClose, shapes, visits, dark, readOnly } = props;
  const info = placeKey ? placeInfo(placeKey) : null;
  const visit = placeKey && visits ? visits[placeKey] : undefined;
  // Keep showing the last place while the sheet animates out.
  const lastInfo = useRef<PlaceInfo | null>(null);
  if (info) lastInfo.current = info;
  const shown = info ?? lastInfo.current;

  return (
    <Sheet
      open={!!info}
      onClose={onClose}
      modal={false}
      side="right"
      label={shown ? `${shown.name} details` : 'Place details'}
      eyebrow={shown && <span className="flex items-center gap-2"><Flag country={shown.country} size={14} /><span className="truncate">{shown.subtitle}</span></span>}
      title={shown?.name ?? ''}
      leading={shown && <Leading info={shown} shapes={shapes} visited={!!visit} dark={dark} foil={props.foil} />}
    >
      {shown && <Body key={shown.key} {...props} info={shown} visit={visit} readOnly={readOnly} />}
    </Sheet>
  );
}

function Leading({ info, shapes, visited, dark, foil }: { info: PlaceInfo; shapes: Map<string, Shape>; visited: boolean; dark: boolean; foil?: Foil }) {
  if (info.kind === 't')
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-sunk text-ink-2">
        <MapPin size={18} strokeWidth={1.75} />
      </div>
    );
  const col = COUNTRIES[info.country]?.col ?? 1;
  return <Silhouette shape={shapes.get(info.key)} color={visited ? revealColor(col, dark) : undefined} foil={foil} />;
}

function Body({ info, visit, readOnly, visits, onScratch, onRemove, onUpdate, onAddPhoto, onRemovePhoto, onSelect, profileId }: Props & { info: PlaceInfo; visit?: Visit }) {
  const parent = info.kind !== 'c' ? info.country : null;

  return (
    <div className="space-y-6">
      {readOnly ? (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          {visit ? <><Check size={16} strokeWidth={1.75} className="text-ink" /> Been here</> : 'Not scratched yet'}
        </p>
      ) : visit ? (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-ink">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-paper">
              <Check size={14} strokeWidth={2} />
            </span>
            Scratched off
          </p>
          <button className="btn-ghost h-9 px-3 text-ink-2" onClick={() => onRemove?.(info.key)}>
            Remove
          </button>
        </div>
      ) : (
        <button className="btn-primary w-full" onClick={() => onScratch?.(info.key)}>
          Scratch off {info.name}
        </button>
      )}

      {visit && !readOnly && (
        <>
          <WhenField value={visit.date} onChange={(date) => onUpdate?.(info.key, { date })} />
          <NoteField value={visit.note ?? ''} onSave={(note) => onUpdate?.(info.key, { note })} />
          {profileId && (
            <Photos
              profileId={profileId}
              ids={visit.photos ?? []}
              onAdd={(b) => onAddPhoto!(info.key, b)}
              onRemove={(id) => onRemovePhoto!(info.key, id)}
            />
          )}
        </>
      )}

      {info.kind === 'c' && visits && <Inside country={info.id} visits={visits} readOnly={readOnly} onSelect={onSelect} onScratch={onScratch} />}

      {parent && (
        <button className="btn-quiet w-full justify-between" onClick={() => onSelect(keyOf('c', parent))}>
          <span className="flex items-center gap-2.5"><Flag country={parent} size={16} />Part of {COUNTRIES[parent]?.n}</span>
          <span className="text-ink-3">{visits?.[`c:${parent}`] ? 'Scratched' : 'Not yet'}</span>
        </button>
      )}

      <About info={info} />
    </div>
  );
}

const people = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2).replace(/0$/, '')} billion`
  : n >= 1e7 ? `${Math.round(n / 1e6)} million`
  : n >= 1e6 ? `${(n / 1e6).toFixed(1)} million`
  : n >= 1e4 ? `${Math.round(n / 1000).toLocaleString('en')},000`
  : n.toLocaleString('en');

/** A country's flag. Sized in pixels so it shows at the right size in every browser. */
export function Flag({ country, size = 20 }: { country: string; size?: number }) {
  const [gone, setGone] = useState(false);
  if (gone || !COUNTRIES[country]) return null;
  return (
    <img
      src={`${import.meta.env.BASE_URL}flags/${country}.svg`}
      alt={`Flag of ${COUNTRIES[country].n}`}
      width={Math.round(size * 1.5)}
      height={size}
      style={{ height: size, width: 'auto', maxWidth: size * 2 }}
      className="inline-block shrink-0 rounded-[3px] object-cover ring-1 ring-ink/10"
      onError={() => setGone(true)}
    />
  );
}

/** Flag, a greeting, facts and what the place is known for. */
function About({ info }: { info: PlaceInfo }) {
  const meta = COUNTRIES[info.country];
  if (!meta) return null;
  const head = (
    <div className="mb-3 flex items-center gap-2.5">
      <Flag country={info.country} />
      <h3 className="font-sans text-sm font-medium text-ink">About {info.name}</h3>
    </div>
  );

  if (info.kind === 'c') {
    const hello = HELLO[info.id];
    const lore = COUNTRY_LORE[info.id];
    const borders = meta.bord.map((b) => COUNTRIES[b]?.n).filter(Boolean);
    return (
      <section className="border-t hairline pt-5">
        {head}
        {hello && (
          <p className="mb-4 text-sm text-ink-2">
            <span className="mr-2 font-serif text-lg text-ink">“{hello[0]}”</span>
            is hello in {hello[1]}
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {meta.cap && <Fact k="Capital" v={meta.cap} />}
          {meta.pop > 0 && <Fact k="People" v={`About ${people(meta.pop)}`} />}
          {meta.area > 0 && <Fact k="Area" v={`${meta.area.toLocaleString('en')} km²`} />}
          {meta.lang && <Fact k="Languages" v={meta.lang} />}
          {meta.cur && <Fact k="Currency" v={meta.cur} />}
          <Fact k="Continent" v={meta.k} />
          {borders.length > 0 && <Fact k="Borders" v={borders.length > 6 ? `${borders.length} countries` : borders.join(', ')} />}
          {meta.cap && <Fact k="Drives on" v={meta.left ? 'The left' : 'The right'} />}
          {meta.dial && <Fact k="Calling code" v={meta.dial} />}
        </dl>
        {lore?.see && (
          <>
            <h4 className="label mb-1.5 mt-5">Known for</h4>
            <p className="text-sm text-ink">{lore.see.join(' · ')}</p>
          </>
        )}
        {lore?.facts && (
          <>
            <h4 className="label mb-1.5 mt-5">Did you know</h4>
            <ul className="space-y-2 text-sm leading-6 text-ink">
              {lore.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </>
        )}
      </section>
    );
  }

  if (info.kind === 's') {
    const s = STATES[info.id];
    const cap = STATE_CAPITALS[info.id];
    return (
      <section className="border-t hairline pt-5">
        {head}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <Fact k={s?.t ?? 'Region'} v={`of ${meta.n}`} />
          {cap && <Fact k="Capital" v={cap} />}
        </dl>
      </section>
    );
  }

  const city = getCity(info.id);
  if (!city) return null;
  const line = CITY_LORE[`${city[1]}|${city[2]}`];
  const hello = HELLO[info.country];
  return (
    <section className="border-t hairline pt-5">
      {head}
      {line && <p className="mb-4 text-sm leading-6 text-ink">{line}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {city[7] === 1 && <Fact k="Capital" v={`of ${meta.n}`} />}
        {city[3] && city[3] !== city[1] && <Fact k="Region" v={city[3]} />}
        {city[6] > 0 && <Fact k="People" v={`About ${people(city[6])}`} />}
        {hello && <Fact k="Hello" v={`“${hello[0]}” (${hello[1]})`} />}
        {meta.cur && <Fact k="Currency" v={meta.cur} />}
      </dl>
    </section>
  );
}

const Fact = ({ k, v }: { k: string; v: string }) => (
  <>
    <dt className="text-ink-2">{k}</dt>
    <dd className="text-ink">{v}</dd>
  </>
);

function WhenField({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const year = value?.slice(0, 4) ?? '';
  const month = value && value.length >= 7 ? String(Number(value.slice(5, 7))) : '';
  const now = new Date().getFullYear();
  const years = useMemo(() => Array.from({ length: 80 }, (_, i) => String(now - i)), [now]);
  const set = (y: string, m: string) => onChange(y ? (m ? `${y}-${m.padStart(2, '0')}` : y) : undefined);
  return (
    <fieldset>
      <legend className="label mb-1.5">When</legend>
      <div className="grid grid-cols-2 gap-2">
        <select className="field" aria-label="Month" value={month} onChange={(e) => set(year || String(now), e.target.value)}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1)}>{m}</option>
          ))}
        </select>
        <select className="field" aria-label="Year" value={year} onChange={(e) => set(e.target.value, e.target.value ? month : '')}>
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

function NoteField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  const saved = useRef(value);
  const save = useRef(onSave);
  save.current = onSave;
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => {
    if (text === saved.current) return;
    const t = setTimeout(() => {
      saved.current = text;
      save.current(text);
    }, 500);
    return () => clearTimeout(t);
  }, [text]);
  // Save whatever is typed if the sheet closes before the pause.
  useEffect(() => () => {
    if (textRef.current !== saved.current) save.current(textRef.current);
  }, []);
  return (
    <label className="block">
      <span className="label mb-1.5 block">Notes</span>
      <textarea
        className="field min-h-[96px] resize-y leading-6"
        value={text}
        maxLength={4000}
        placeholder="Who you were with, what you ate, what to go back for"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== saved.current) {
            saved.current = text;
            onSave(text);
          }
        }}
      />
    </label>
  );
}

function usePhotoUrl(profileId: string, id: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let alive = true;
    getPhoto(profileId, id).then((b) => {
      if (b && alive) {
        u = URL.createObjectURL(b);
        setUrl(u);
      }
    });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [profileId, id]);
  return url;
}

function Thumb({ profileId, id, onOpen }: { profileId: string; id: string; onOpen: () => void }) {
  const url = usePhotoUrl(profileId, id);
  return (
    <button className="aspect-square overflow-hidden rounded-md bg-sunk" onClick={onOpen} aria-label="Open photo">
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </button>
  );
}

function Photos({ profileId, ids, onAdd, onRemove }: { profileId: string; ids: string[]; onAdd: (b: Blob) => Promise<void>; onRemove: (id: string) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    try {
      for (const f of [...files].slice(0, MAX_PHOTOS - ids.length)) await onAdd(await shrinkPhoto(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that photo.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div>
      <div className="label mb-1.5">Photos</div>
      <div className="grid grid-cols-4 gap-2">
        {ids.map((id) => (
          <Thumb key={id} profileId={profileId} id={id} onOpen={() => setOpen(id)} />
        ))}
        {ids.length < MAX_PHOTOS && (
          <button
            className="flex aspect-square items-center justify-center rounded-md border border-dashed border-ink/20 text-ink-2 hover:bg-ink/5 disabled:opacity-50"
            onClick={() => input.current?.click()}
            disabled={busy}
            aria-label="Add photos"
          >
            <ImagePlus size={20} strokeWidth={1.5} />
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {open && <Lightbox profileId={profileId} id={open} onClose={() => setOpen(null)} onDelete={async () => { await onRemove(open); setOpen(null); }} />}
    </div>
  );
}

function Lightbox({ profileId, id, onClose, onDelete }: { profileId: string; id: string; onClose: () => void; onDelete: () => void }) {
  const url = usePhotoUrl(profileId, id);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-label="Photo">
      <div className="flex justify-between p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <button className="icon-btn text-white/80 hover:bg-white/10 hover:text-white" onClick={onClose} aria-label="Close photo">
          <X size={20} strokeWidth={1.75} />
        </button>
        {confirm ? (
          <div className="flex gap-2">
            <button className="btn h-11 text-white/80" onClick={() => setConfirm(false)}>Keep</button>
            <button className="btn h-11 bg-white text-black" onClick={onDelete}>Delete photo</button>
          </div>
        ) : (
          <button className="icon-btn text-white/80 hover:bg-white/10 hover:text-white" onClick={() => setConfirm(true)} aria-label="Delete photo">
            <Trash2 size={18} strokeWidth={1.75} />
          </button>
        )}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4" onClick={onClose}>
        {url && <img src={url} alt="" className="max-h-full max-w-full rounded-md object-contain" />}
      </div>
    </div>
  );
}

/** States and cities inside a country: what has been scratched, and a quick way to add more. */
function Inside({ country, visits, readOnly, onSelect, onScratch }: { country: string; visits: Record<string, Visit>; readOnly?: boolean; onSelect: (k: PlaceKey) => void; onScratch?: (k: PlaceKey) => void }) {
  const [q, setQ] = useState('');
  const inside = Object.keys(visits)
    .filter((k) => !k.startsWith('c:') && parentCountry(k) === country)
    .map((k) => placeInfo(k))
    .filter((x): x is PlaceInfo => !!x)
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const local = q.trim() ? search(q, 6, country) : [];
  const { towns, busy } = useTowns(q, country, 4);
  const results = [...local, ...towns.filter((t) => !local.some((l) => l.key === t.key))];
  const hasStates = COUNTRIES_WITH_STATES.has(country);
  const stateTotal = hasStates ? Object.values(STATES).filter((s) => s.c === country).length : 0;
  const stateCount = inside.filter((p) => p.kind === 's').length;

  if (readOnly && !inside.length) return null;
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-sans text-sm font-medium text-ink">Places in {COUNTRIES[country]?.n}</h3>
        {hasStates && <span className="num text-xs text-ink-2">{stateCount} of {stateTotal} {STATES[Object.keys(STATES).find((k) => STATES[k].c === country)!]?.t.toLowerCase()}s</span>}
      </div>
      {inside.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-1.5">
          {inside.map((p) => (
            <li key={p.key}>
              <button className="h-8 rounded-full border hairline bg-paper px-3 text-sm text-ink hover:bg-sunk" onClick={() => onSelect(p.key)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <>
          <label className="relative block">
            <span className="sr-only">Add a city{hasStates ? ' or state' : ''}</span>
            <Search size={16} strokeWidth={1.75} className="pointer-events-none absolute z-10 left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              className="field pl-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={`Add a city${hasStates ? ' or state' : ''}`}
              autoComplete="off"
              enterKeyHint="search"
            />
          </label>
          {results.length > 0 && (
            <ul className="mt-1 divide-y divide-ink/5">
              {results.map((r) => {
                const v = !!visits[r.key];
                return (
                  <li key={r.key} className="flex items-center justify-between gap-2 py-1">
                    <button className="min-w-0 flex-1 truncate py-2 text-left text-sm text-ink" onClick={() => onSelect(r.key)}>
                      {r.name} <span className="text-ink-3">{r.subtitle.split(' · ')[0]}</span>
                    </button>
                    <button
                      className={v ? 'icon-btn h-9 w-9 text-ink' : 'icon-btn h-9 w-9'}
                      disabled={v}
                      onClick={() => {
                        onScratch?.(r.key);
                        setQ('');
                      }}
                      aria-label={v ? `${r.name} is scratched` : `Scratch off ${r.name}`}
                    >
                      {v ? <Check size={16} strokeWidth={2} /> : <Plus size={18} strokeWidth={1.75} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {busy && <p className="mt-2 text-xs text-ink-3" role="status">Looking for smaller towns…</p>}
        </>
      )}
    </section>
  );
}
