import { useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { Sheet } from './Sheet';
import { Foil, Profile } from '../lib/model';
import { FOILS, foilSwatch } from '../lib/theme';
import { Prefs } from '../lib/storage';
import { hashPin, isValidPin, newSalt } from '../lib/pin';

interface Props {
  open: boolean;
  onClose: () => void;
  profile: Profile;
  prefs: Prefs;
  persisted: boolean;
  storageOk: boolean;
  onProfile: (p: Profile) => void;
  onPrefs: (p: Partial<Prefs>) => void;
  onSwitch: () => void;
  onDelete: () => void;
}

export function SettingsSheet(props: Props) {
  return (
    <Sheet open={props.open} onClose={props.onClose} label="Settings" title="Settings" eyebrow={props.profile.name} side="left">
      <Body {...props} />
    </Sheet>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid rounded-md bg-sunk p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, l]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          className={`h-9 rounded-sm text-sm transition-colors duration-150 ${value === v ? 'bg-surface font-medium text-ink shadow-sm dark:bg-ink/15' : 'text-ink-2 hover:text-ink'}`}
          onClick={() => onChange(v)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Body({ profile, prefs, persisted, storageOk, onProfile, onPrefs, onSwitch, onDelete }: Props) {
  const [name, setName] = useState(profile.name);
  const [pinMode, setPinMode] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);

  const saveName = () => {
    const n = name.trim().slice(0, 40);
    if (n && n !== profile.name) onProfile({ ...profile, name: n });
    else setName(profile.name);
  };
  const savePin = async () => {
    if (!isValidPin(pin)) return;
    const salt = newSalt();
    onProfile({ ...profile, salt, pinHash: await hashPin(pin, salt) });
    setPin('');
    setPinMode(false);
  };

  return (
    <div className="space-y-7">
      <label className="block">
        <span className="label mb-1.5 block">Name on the map</span>
        <input className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>

      <div>
        <div className="label mb-2">Foil</div>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Foil colour">
          {(Object.keys(FOILS) as Foil[]).map((f) => (
            <button
              key={f}
              role="radio"
              aria-checked={profile.foil === f}
              onClick={() => onProfile({ ...profile, foil: f })}
              className={`flex flex-col items-center gap-1.5 rounded-md p-2 text-xs transition-colors ${profile.foil === f ? 'bg-sunk text-ink' : 'text-ink-2 hover:bg-ink/5'}`}
            >
              <span
                className={`h-9 w-9 rounded-full ${profile.foil === f ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`}
                style={{ background: foilSwatch(f) }}
              />
              {FOILS[f].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="label mb-2">Appearance</div>
        <Segmented label="Appearance" value={prefs.theme} onChange={(theme) => onPrefs({ theme })} options={[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]} />
      </div>

      <div>
        <div className="label mb-2">Sound while scratching</div>
        <Segmented label="Sound" value={prefs.sound ? 'on' : 'off'} onChange={(v) => onPrefs({ sound: v === 'on' })} options={[['on', 'On'], ['off', 'Off']]} />
      </div>

      <section className="border-t hairline pt-6">
        <h3 className="mb-1 font-sans text-sm font-medium text-ink">PIN</h3>
        <p className="mb-3 text-sm text-ink-2">
          {profile.pinHash
            ? 'Your map asks for a PIN when it opens. It keeps others on this device out; it is not encryption.'
            : 'Add a 4-digit PIN if other people use this phone or computer.'}
        </p>
        {pinMode ? (
          <div className="flex gap-2">
            <input
              className="field num tracking-[0.4em]"
              inputMode="numeric"
              autoComplete="off"
              pattern="\d{4}"
              maxLength={4}
              placeholder="0000"
              aria-label="New 4-digit PIN"
              value={pin}
              autoFocus
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => e.key === 'Enter' && savePin()}
            />
            <button className="btn-primary" disabled={!isValidPin(pin)} onClick={savePin}>Save</button>
            <button className="btn-ghost" onClick={() => { setPinMode(false); setPin(''); }}>Cancel</button>
          </div>
        ) : (
          <div className="flex gap-2">
            <button className="btn-quiet" onClick={() => setPinMode(true)}>
              <Lock size={16} strokeWidth={1.75} /> {profile.pinHash ? 'Change PIN' : 'Add PIN'}
            </button>
            {profile.pinHash && (
              <button className="btn-ghost" onClick={() => onProfile({ ...profile, pinHash: undefined, salt: undefined })}>Remove PIN</button>
            )}
          </div>
        )}
      </section>

      <section className="border-t hairline pt-6">
        <h3 className="mb-1 font-sans text-sm font-medium text-ink">This device</h3>
        <p className="mb-3 text-sm text-ink-2">
          {!storageOk
            ? 'This browser is not letting the map save (private browsing does this). Anything you scratch will be lost when you close the tab.'
            : persisted
              ? 'Saved in this browser, and the browser has agreed to keep it.'
              : 'Saved in this browser. Browsers can clear sites you have not opened for a while, so keep a backup from the Share panel. On iPhone, adding the map to your home screen helps.'}
        </p>
        <button className="btn-quiet" onClick={onSwitch}>
          <LogOut size={16} strokeWidth={1.75} /> Switch traveller
        </button>
      </section>

      <section className="border-t hairline pt-6">
        <h3 className="mb-1 font-sans text-sm font-medium text-ink">Delete this map</h3>
        {deleting ? (
          <>
            <p className="mb-3 text-sm text-ink-2">This removes {profile.name}’s map, notes and photos from this device. It cannot be undone. Type the name to confirm.</p>
            <input className="field mb-2" value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} aria-label="Type the name to confirm" placeholder={profile.name} />
            <div className="flex gap-2">
              <button className="btn bg-danger text-white" disabled={confirmDelete.trim() !== profile.name} onClick={onDelete}>Delete map</button>
              <button className="btn-ghost" onClick={() => { setDeleting(false); setConfirmDelete(''); }}>Cancel</button>
            </div>
          </>
        ) : (
          <button className="btn-ghost -ml-4 text-danger hover:text-danger" onClick={() => setDeleting(true)}>Delete map…</button>
        )}
      </section>
    </div>
  );
}
