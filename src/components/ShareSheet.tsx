import { useEffect, useRef, useState } from 'react';
import { Download, Link2, Share, Upload } from 'lucide-react';
import { Sheet } from './Sheet';
import { MapDoc, Profile } from '../lib/model';
import { Shape } from '../lib/geo';
import { Stats } from '../lib/stats';
import { encodeShare, shareUrl } from '../lib/share';
import { PosterFormat, renderPoster } from '../lib/poster';
import { Segmented } from './SettingsSheet';
import { makeBackup, readBackup, storeImportedPhotos } from '../lib/backup';
import { readText, saveFile, shareOrCopy, slug } from '../lib/files';

interface Props {
  open: boolean;
  onClose: () => void;
  profile: Profile;
  doc: MapDoc | null;
  stats: Stats | null;
  countries: Shape[];
  states: Shape[] | null;
  visited: ReadonlySet<string>;
  onRestored: (doc: MapDoc) => void;
  onBackedUp: () => void;
  toast: (text: string) => void;
}

const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null);

export function ShareSheet(props: Props) {
  const { open, onClose, profile } = props;
  return (
    <Sheet open={open} onClose={onClose} label="Share and back up" title="Share" eyebrow={`${profile.name}’s map`} side="left">
      {props.doc && props.stats && <Body {...props} doc={props.doc} stats={props.stats} />}
    </Sheet>
  );
}

function Body({ profile, doc, stats, countries, states, visited, onRestored, onBackedUp, toast }: Props & { doc: MapDoc; stats: Stats }) {
  const [poster, setPoster] = useState<{ blob: Blob; url: string } | null>(null);
  const [posterError, setPosterError] = useState('');
  const [format, setFormat] = useState<PosterFormat>('story');
  const [restoreError, setRestoreError] = useState('');
  const [pending, setPending] = useState<{ doc: MapDoc; photos: Record<string, Blob>; skipped: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const empty = stats.places === 0;

  useEffect(() => {
    if (empty) return;
    let url: string | null = null;
    let alive = true;
    setPoster(null);
    setPosterError('');
    renderPoster({ countries, states, visited, foil: profile.foil, name: profile.name, stats, format })
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setPoster({ blob, url });
      })
      .catch((e) => setPosterError(e.message));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [countries, states, visited, profile.foil, profile.name, stats, empty, format]);

  const shareLink = async () => {
    const url = shareUrl(await encodeShare(profile.name, profile.foil, doc));
    const r = await shareOrCopy(url, `${profile.name}’s scratch map`);
    if (r === 'copied') toast('Link copied');
    if (r === 'failed') window.prompt('Copy this link', url);
  };

  const backup = async () => {
    const blob = await makeBackup(profile.id, profile.name, profile.foil, doc);
    const r = await saveFile(blob, `${slug(profile.name)}-scratch-map-${new Date().toISOString().slice(0, 10)}.json`);
    if (r !== 'cancelled') {
      onBackedUp();
      toast('Backup saved');
    }
  };

  const pickRestore = async (file?: File) => {
    setRestoreError('');
    if (!file) return;
    try {
      const result = await readBackup(await readText(file));
      setPending(result);
    } catch (e) {
      setRestoreError(e instanceof Error ? e.message : 'Could not read that file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!pending) return;
    await storeImportedPhotos(profile.id, pending.photos);
    onRestored(pending.doc);
    toast(`Restored ${Object.keys(pending.doc.visits).length} places`);
    setPending(null);
  };

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-1 font-sans text-sm font-medium text-ink">Link to your map</h3>
        <p className="mb-3 text-sm text-ink-2">
          Shows the places you’ve scratched as they are right now. Notes, dates and photos stay on this device.
        </p>
        <button className="btn-quiet w-full" onClick={shareLink} disabled={empty}>
          <Link2 size={16} strokeWidth={1.75} /> Share link
        </button>
      </section>

      <section>
        <h3 className="mb-3 font-sans text-sm font-medium text-ink">Picture</h3>
        {empty ? (
          <p className="text-sm text-ink-2">Scratch a place first and a picture of your map will appear here.</p>
        ) : (
          <>
            <div className="mb-3">
              <Segmented label="Picture shape" value={format} onChange={setFormat} options={[['story', 'Story (tall)'], ['wide', 'Wide']]} />
            </div>
            <p className="mb-3 text-xs text-ink-2">
              {format === 'story' ? 'Sized for Instagram and TikTok stories.' : 'For messages, prints and wide screens.'}
            </p>
            <div className={`mb-3 overflow-hidden rounded-md border hairline bg-sunk ${format === 'story' ? 'mx-auto w-3/4 aspect-[9/16]' : poster ? '' : 'aspect-[5/3]'}`}>
              {poster && <img src={poster.url} alt={`${profile.name}’s map with ${stats.countries} countries scratched`} className="block h-auto w-full" />}
              {posterError && <p className="p-4 text-sm text-danger">{posterError}</p>}
            </div>
            <button
              className="btn-quiet w-full"
              disabled={!poster}
              onClick={() => poster && saveFile(poster.blob, `${slug(profile.name)}-world${format === 'story' ? '-story' : ''}.png`)}
            >
              <Share size={16} strokeWidth={1.75} /> Save picture
            </button>
          </>
        )}
      </section>

      <section className="border-t hairline pt-6">
        <h3 className="mb-1 font-sans text-sm font-medium text-ink">Backup</h3>
        <p className="mb-3 text-sm text-ink-2">
          Your map lives in this browser. Save a backup now and then, and use it to move your map to a new phone or computer.
        </p>
        <p className="mb-3 text-xs text-ink-2">Last backup: {fmtDate(doc.lastBackupAt) ?? 'never'}</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-quiet" onClick={backup} disabled={empty}>
            <Download size={16} strokeWidth={1.75} /> Save backup
          </button>
          <button className="btn-quiet" onClick={() => fileRef.current?.click()}>
            <Upload size={16} strokeWidth={1.75} /> Restore
          </button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => pickRestore(e.target.files?.[0])} />
        {restoreError && <p className="mt-2 text-sm text-danger">{restoreError}</p>}
        {pending && (
          <div className="mt-3 rounded-md border hairline bg-sunk p-4" role="alertdialog" aria-label="Confirm restore">
            <p className="text-sm text-ink">
              Replace this map with the backup’s {Object.keys(pending.doc.visits).length} places?
              {stats.places > 0 && ` The ${stats.places} places on it now will be replaced.`}
            </p>
            {pending.skipped.length > 0 && (
              <p className="mt-1 text-xs text-ink-2">{pending.skipped.length} could not be matched: {pending.skipped.slice(0, 5).join(', ')}</p>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button className="btn-ghost h-9" onClick={() => setPending(null)}>Cancel</button>
              <button className="btn-primary h-9" onClick={confirmRestore}>Replace map</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
