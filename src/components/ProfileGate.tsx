import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Delete, Lock, Plus, Upload } from 'lucide-react';
import { Foil, Profile, uid } from '../lib/model';
import { FOILS, foilSwatch } from '../lib/theme';
import { hashPin, isValidPin, newSalt } from '../lib/pin';
import { ImportResult, readBackup } from '../lib/backup';
import { readText } from '../lib/files';

interface Props {
  profiles: Profile[];
  legacy: { name: string; count: number } | null;
  storageOk: boolean;
  onEnter: (p: Profile) => void;
  onCreate: (p: Profile, imported?: ImportResult) => Promise<void>;
  onImportLegacy: () => Promise<void>;
}

type View = { k: 'list' } | { k: 'create'; imported?: ImportResult } | { k: 'unlock'; p: Profile };

export function ProfileGate({ profiles, legacy, storageOk, onEnter, onCreate, onImportLegacy }: Props) {
  const [view, setView] = useState<View>(profiles.length || legacy ? { k: 'list' } : { k: 'create' });
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const open = (p: Profile) => (p.pinHash ? setView({ k: 'unlock', p }) : onEnter(p));

  const restore = async (file?: File) => {
    setError('');
    if (!file) return;
    try {
      const imported = await readBackup(await readText(file));
      setView({ k: 'create', imported });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="flex min-h-full flex-col items-center overflow-y-auto bg-paper px-5 pb-8 pt-[max(48px,env(safe-area-inset-top))]">
      <div className="w-full max-w-sm flex-1">
        <FoilMark />
        {view.k === 'list' && (
          <>
            <h1 className="mt-8 text-2xl text-ink">Who’s travelling?</h1>
            <p className="mt-2 text-sm text-ink-2">Each traveller has their own map, saved on this device.</p>
            {legacy && (
              <div className="mt-6 rounded-lg border hairline bg-surface p-4">
                <p className="text-sm text-ink">
                  Found {legacy.name}’s map from the earlier version, with {legacy.count} {legacy.count === 1 ? 'place' : 'places'}.
                </p>
                <button className="btn-primary mt-3 w-full" onClick={onImportLegacy}>Open {legacy.name}’s map</button>
              </div>
            )}
            <ul className="mt-6 space-y-2">
              {profiles.map((p) => (
                <li key={p.id}>
                  <button className="flex w-full items-center gap-3 rounded-lg border hairline bg-surface px-4 py-3 text-left hover:bg-sunk" onClick={() => open(p)}>
                    <span className="h-9 w-9 shrink-0 rounded-full" style={{ background: foilSwatch(p.foil) }} aria-hidden />
                    <span className="flex-1 truncate text-base text-ink">{p.name}</span>
                    {p.pinHash && <Lock size={16} strokeWidth={1.75} className="text-ink-3" aria-label="Has a PIN" />}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className="btn-quiet" onClick={() => setView({ k: 'create' })}>
                <Plus size={16} strokeWidth={1.75} /> New map
              </button>
              <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
                <Upload size={16} strokeWidth={1.75} /> From backup
              </button>
            </div>
          </>
        )}
        {view.k === 'create' && (
          <Create
            imported={view.imported}
            canGoBack={profiles.length > 0 || !!legacy}
            onBack={() => setView({ k: 'list' })}
            onRestore={() => fileRef.current?.click()}
            onCreate={onCreate}
          />
        )}
        {view.k === 'unlock' && <Unlock profile={view.p} onBack={() => setView({ k: 'list' })} onOk={() => onEnter(view.p)} />}
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        {!storageOk && (
          <p className="mt-6 rounded-md bg-sunk p-3 text-sm text-ink-2">
            This browser is not letting the map save, which private browsing does. You can try it, but nothing will be kept.
          </p>
        )}
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />
      </div>
      <p className="mt-10 text-xs text-ink-3">Have a safe trip, Eugenio</p>
    </div>
  );
}

/** The scratch-card mark: a foil band with a strip scratched away. */
function FoilMark() {
  return (
    <div className="flex items-center gap-3">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
        <rect x="2" y="2" width="36" height="36" rx="10" fill="#d6c7a1" />
        <path d="M10 27 C 16 21, 19 25, 24 18 S 30 13, 31 12" stroke="#5f89b3" strokeWidth="4.5" strokeLinecap="round" fill="none" />
      </svg>
      <span className="font-serif text-xl text-ink">Scratch map</span>
    </div>
  );
}

function Create({ imported, canGoBack, onBack, onRestore, onCreate }: { imported?: ImportResult; canGoBack: boolean; onBack: () => void; onRestore: () => void; onCreate: Props['onCreate'] }) {
  const [name, setName] = useState(imported?.name ?? '');
  const [foil, setFoil] = useState<Foil>(imported?.foil ?? 'gold');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const count = imported ? Object.keys(imported.doc.visits).length : 0;
  const valid = name.trim().length > 0 && (pin === '' || isValidPin(pin));

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const p: Profile = { id: uid(), name: name.trim().slice(0, 40), foil, createdAt: Date.now() };
    if (pin) {
      p.salt = newSalt();
      p.pinHash = await hashPin(pin, p.salt);
    }
    await onCreate(p, imported);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {canGoBack && (
        <button type="button" className="btn-ghost -ml-3 mt-6 h-9 px-3" onClick={onBack}>
          <ArrowLeft size={16} strokeWidth={1.75} /> Back
        </button>
      )}
      <h1 className={`${canGoBack ? 'mt-3' : 'mt-8'} text-2xl text-ink`}>{imported ? 'Restore a map' : 'Start your map'}</h1>
      <p className="mt-2 text-sm text-ink-2">
        {imported
          ? `The backup has ${count} ${count === 1 ? 'place' : 'places'}. Check the name, then open it.`
          : 'Scratch off the countries, states and cities you’ve been to. Your map is saved on this device, only for you.'}
      </p>
      <label className="mt-6 block">
        <span className="label mb-1.5 block">Your name</span>
        <input className="field" value={name} maxLength={40} autoFocus={!imported} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="mt-5">
        <div className="label mb-2">Foil</div>
        <div className="flex gap-3" role="radiogroup" aria-label="Foil colour">
          {(Object.keys(FOILS) as Foil[]).map((f) => (
            <button
              type="button"
              key={f}
              role="radio"
              aria-checked={foil === f}
              aria-label={FOILS[f].label}
              onClick={() => setFoil(f)}
              className={`h-10 w-10 rounded-full transition-shadow ${foil === f ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper' : ''}`}
              style={{ background: foilSwatch(f) }}
            />
          ))}
        </div>
      </div>
      <label className="mt-5 block">
        <span className="label mb-1.5 block">PIN (optional)</span>
        <input
          className="field num tracking-[0.4em]"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="4 digits"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        <span className="mt-1.5 block text-xs text-ink-2">Only needed if other people use this phone or computer.</span>
      </label>
      <button type="submit" className="btn-primary mt-6 w-full" disabled={!valid || busy}>
        {imported ? 'Open map' : 'Start scratching'}
      </button>
      {!imported && !canGoBack && (
        <button type="button" className="btn-ghost mt-2 w-full" onClick={onRestore}>
          <Upload size={16} strokeWidth={1.75} /> I have a backup file
        </button>
      )}
    </form>
  );
}

function Unlock({ profile, onBack, onOk }: { profile: Profile; onBack: () => void; onOk: () => void }) {
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const locked = waitUntil > now;

  useEffect(() => {
    if (!locked) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [locked]);

  useEffect(() => {
    if (pin.length !== 4) return;
    let alive = true;
    hashPin(pin, profile.salt!).then((h) => {
      if (!alive) return;
      if (h === profile.pinHash) onOk();
      else {
        const n = wrong + 1;
        setWrong(n);
        setPin('');
        if (n % 5 === 0) {
          setWaitUntil(Date.now() + 30_000);
          setNow(Date.now());
        }
      }
    });
    return () => {
      alive = false;
    };
  }, [pin, profile, onOk, wrong]);

  const press = (d: string) => !locked && setPin((p) => (p.length < 4 ? p + d : p));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <div>
      <button className="btn-ghost -ml-3 mt-6 h-9 px-3" onClick={onBack}>
        <ArrowLeft size={16} strokeWidth={1.75} /> Back
      </button>
      <h1 className="mt-3 text-2xl text-ink">{profile.name}</h1>
      <p className="mt-2 text-sm text-ink-2" aria-live="polite">
        {locked ? `Too many tries. Wait ${Math.ceil((waitUntil - now) / 1000)} seconds.` : wrong ? 'That PIN didn’t match. Try again.' : 'Enter your PIN'}
      </p>
      <div className="mt-6 flex justify-center gap-4" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-3.5 w-3.5 rounded-full border border-ink/40 transition-colors duration-150 ${i < pin.length ? 'bg-ink' : ''}`} />
        ))}
      </div>
      <div className="mx-auto mt-8 grid max-w-[264px] grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} className="num h-16 rounded-full bg-surface text-xl text-ink hover:bg-sunk active:bg-ink/10 disabled:opacity-40" disabled={locked} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button className="num h-16 rounded-full bg-surface text-xl text-ink hover:bg-sunk active:bg-ink/10 disabled:opacity-40" disabled={locked} onClick={() => press('0')}>0</button>
        <button className="flex h-16 items-center justify-center rounded-full text-ink-2 hover:bg-ink/5" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete digit">
          <Delete size={20} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
