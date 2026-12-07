import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { BarChart3, Hand, Minus, Move, Plus, RotateCcw, Share2 } from 'lucide-react';
import { MapHandle, MapView, Mode } from './MapView';
import { PlaceSheet } from './PlaceSheet';
import { SearchBox } from './SearchBox';
import { StatsSheet } from './StatsSheet';
import { ShareSheet } from './ShareSheet';
import { SettingsSheet } from './SettingsSheet';
import { Toast, ToastMsg } from './Toast';
import { useIsWide } from './Sheet';
import { useGeo } from '../state/useGeo';
import { ChangeResult, useTravel } from '../state/useTravel';
import { PlaceKey, Profile } from '../lib/model';
import { placeInfo, search } from '../lib/places';
import { foilStops, foilSwatch } from '../lib/theme';
import { Prefs } from '../lib/storage';
import { chime, unlockAudio } from '../lib/sound';
import { addImpliedCountries, markLegacyTownsDone, missedLegacyTowns, storeImportedPhotos } from '../lib/backup';

interface Props {
  profile: Profile;
  prefs: Prefs;
  dark: boolean;
  persisted: boolean;
  storageOk: boolean;
  onProfile: (p: Profile) => void;
  onPrefs: (p: Partial<Prefs>) => void;
  onSwitch: () => void;
  onDelete: () => void;
}

type Panel = 'stats' | 'share' | 'settings' | null;

export function MapScreen({ profile, prefs, dark, persisted, storageOk, onProfile, onPrefs, onSwitch, onDelete }: Props) {
  const geo = useGeo();
  const travel = useTravel(profile);
  const mapRef = useRef<MapHandle>(null);
  const wide = useIsWide();
  const [mode, setMode] = useState<Mode>('explore');
  const [selected, setSelected] = useState<PlaceKey | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const toastId = useRef(0);

  const visited = useMemo(() => new Set(Object.keys(travel.doc?.visits ?? {})), [travel.doc]);
  const stats = travel.stats;

  const say = useCallback((text: string, action?: ToastMsg['action']) => setToast({ id: ++toastId.current, text, action }), []);

  // Towns the first release of the rebuild left behind when it brought an old map over.
  const loaded = !!travel.doc && geo.citiesReady;
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    void missedLegacyTowns(profile.createdAt).then(async (found) => {
      const cur = travel.doc;
      if (!found || !alive || !cur) return;
      const fresh = Object.values(found.doc.visits).filter((v) => !cur.visits[v.key]);
      if (fresh.length) {
        await storeImportedPhotos(profile.id, found.photos);
        const next = { ...cur, visits: { ...cur.visits, ...Object.fromEntries(fresh.map((v) => [v.key, v])) } };
        addImpliedCountries(next);
        travel.replace(next);
        say(`Brought back ${fresh.length} ${fresh.length === 1 ? 'town' : 'towns'} from the earlier version`);
      }
      markLegacyTownsDone();
    });
    return () => {
      alive = false;
    };
    // Runs once, when the map and the city list are both there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, profile.id]);

  const celebrate = useCallback(
    (before: number, after: number) => {
      const milestone = (before === 0 && after > 0) || Math.floor(after / 10) > Math.floor(before / 10);
      if (!milestone || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.75 }, colors: foilStops(profile.foil, dark), disableForReducedMotion: true });
    },
    [profile.foil],
  );

  const afterScratch = useCallback(
    (res: ChangeResult) => {
      const main = placeInfo(res.added[0]);
      const extra = res.added.length > 1 ? placeInfo(res.added[1]) : null;
      chime();
      const before = Object.values(res.before.visits).filter((v) => v.key.startsWith('c:')).length;
      celebrate(before, before + res.added.filter((k) => k.startsWith('c:')).length);
      say(`Scratched off ${main?.name}${extra ? ` and ${extra.name}` : ''}`, { label: 'Undo', run: () => travel.undo(res.before) });
    },
    [celebrate, say, travel],
  );

  // Rubbing on the map.
  const onScratch = useCallback(
    (key: PlaceKey) => {
      const res = travel.scratch(key);
      if (!res) return false;
      afterScratch(res);
      return true;
    },
    [travel, afterScratch],
  );

  // Buttons in the sheet.
  const scratchFromSheet = useCallback(
    (key: PlaceKey) => {
      const res = travel.scratch(key);
      if (!res) return;
      mapRef.current?.reveal(key);
      afterScratch(res);
    },
    [travel, afterScratch],
  );

  const remove = useCallback(
    (key: PlaceKey) => {
      const res = travel.unscratch(key);
      if (!res) return;
      const name = placeInfo(key)?.name;
      const more = res.removed.length - 1;
      say(more ? `Removed ${name} and ${more} ${more === 1 ? 'place' : 'places'} in it` : `Removed ${name}`, {
        label: 'Undo',
        run: () => travel.undo(res.before),
      });
    },
    [travel, say],
  );

  const sheetInsets = useCallback(() => (wide ? { right: 430, top: 80 } : { bottom: Math.round(window.innerHeight * 0.5), top: 72 }), [wide]);

  const pick = useCallback(
    (key: PlaceKey) => {
      setPanel(null);
      setSelected(key);
      requestAnimationFrame(() => mapRef.current?.flyTo(key, sheetInsets()));
    },
    [sheetInsets],
  );

  const onMapSelect = useCallback((key: PlaceKey | null) => setSelected(key), []);

  // Keyboard: S toggles scratch mode, Escape clears selection.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 's' && !e.metaKey && !e.ctrlKey) setMode((m) => (m === 'scratch' ? 'explore' : 'scratch'));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  if (geo.error)
    return (
      <Centered>
        <p className="text-sm text-ink-2">The map could not load. Check the connection and try again.</p>
        <button className="btn-primary mt-4" onClick={geo.retry}>Try again</button>
      </Centered>
    );
  if (!geo.countries || !travel.doc)
    return (
      <Centered>
        <div className="h-1 w-32 overflow-hidden rounded-full bg-ink/10">
          <div className="h-full w-1/3 animate-[loading_1.1s_ease-in-out_infinite] rounded-full bg-ink/60" />
        </div>
        <p className="mt-3 text-sm text-ink-2">Unrolling {profile.name}’s map</p>
      </Centered>
    );

  const empty = stats?.places === 0;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapView
        ref={mapRef}
        countries={geo.countries}
        states={geo.states}
        visited={visited}
        foil={profile.foil}
        dark={dark}
        mode={mode}
        selected={selected}
        onSelect={onMapSelect}
        onScratch={onScratch}
        onGesture={unlockAudio}
      />

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))] md:p-4">
        <button
          className="pointer-events-auto flex h-11 shrink-0 items-center gap-2.5 rounded-md border hairline bg-surface/95 pl-1.5 pr-1.5 shadow-float backdrop-blur hover:bg-surface md:pr-4"
          onClick={() => setPanel('settings')}
          aria-label={`${profile.name}, settings`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium text-[#3a352b]" style={{ background: foilSwatch(profile.foil) }}>
            {profile.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="hidden text-left md:block">
            <span className="block text-sm font-medium leading-4 text-ink">{profile.name}’s map</span>
            <span className="num block text-xs text-ink-2">{stats ? `${stats.countries} of ${stats.totalCountries} countries` : ''}</span>
          </span>
        </button>
        <div className="pointer-events-auto mx-auto w-full max-w-md">
          <SearchBox search={(q) => search(q, 12)} isVisited={(k) => visited.has(k)} onPick={pick} ready={geo.citiesReady} />
        </div>
        <div className="pointer-events-auto hidden shrink-0 gap-2 md:flex">
          <TopButton label="Stats" onClick={() => setPanel('stats')} icon={<BarChart3 size={18} strokeWidth={1.75} />} />
          <TopButton label="Share" onClick={() => setPanel('share')} icon={<Share2 size={18} strokeWidth={1.75} />} />
        </div>
      </div>

      {/* first-run hint */}
      {empty && !selected && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-10 flex justify-center px-4">
          <p className="max-w-xs rounded-md border hairline bg-surface/95 px-4 py-3 text-center text-sm text-ink-2 shadow-float backdrop-blur">
            {mode === 'scratch' ? 'Rub a country with your finger to scratch it off. Use two fingers to move the map.' : 'Tap a country to open it, or switch to Scratch and rub the foil away.'}
          </p>
        </div>
      )}

      {/* bottom bar */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-center gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))] md:p-4"
        style={selected && wide ? { paddingRight: 428, paddingLeft: 72 } : undefined}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border hairline bg-surface/95 p-1 shadow-float backdrop-blur">
          <button className="flex h-11 items-center gap-2 rounded-md px-3 hover:bg-ink/5 md:hidden" onClick={() => setPanel('stats')} aria-label="Stats">
            <span className="num text-sm font-medium text-ink">{stats?.countries ?? 0}</span>
            <span className="text-xs text-ink-2">{stats?.countries === 1 ? 'country' : 'countries'}</span>
          </button>
          <div role="radiogroup" aria-label="Map mode" className="flex rounded-md bg-sunk p-0.5">
            <ModeButton active={mode === 'explore'} onClick={() => setMode('explore')} icon={<Move size={16} strokeWidth={1.75} />} label="Explore" />
            <ModeButton active={mode === 'scratch'} onClick={() => setMode('scratch')} icon={<Hand size={16} strokeWidth={1.75} />} label="Scratch" />
          </div>
          <button className="icon-btn md:hidden" onClick={() => setPanel('share')} aria-label="Share">
            <Share2 size={18} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* zoom controls, desktop */}
      <div className="absolute bottom-4 left-4 z-20 hidden flex-col overflow-hidden rounded-md border hairline bg-surface/95 shadow-float backdrop-blur md:flex">
        <button className="icon-btn rounded-none" onClick={() => mapRef.current?.zoomBy(1.8)} aria-label="Zoom in"><Plus size={18} strokeWidth={1.75} /></button>
        <button className="icon-btn rounded-none border-y hairline" onClick={() => mapRef.current?.zoomBy(1 / 1.8)} aria-label="Zoom out"><Minus size={18} strokeWidth={1.75} /></button>
        <button className="icon-btn rounded-none" onClick={() => mapRef.current?.reset()} aria-label="Show whole world"><RotateCcw size={16} strokeWidth={1.75} /></button>
      </div>

      <PlaceSheet
        placeKey={selected}
        onClose={() => setSelected(null)}
        shapes={geo.shapes}
        visits={travel.doc.visits}
        dark={dark}
        foil={profile.foil}
        profileId={profile.id}
        onScratch={scratchFromSheet}
        onRemove={remove}
        onUpdate={travel.updateVisit}
        onAddPhoto={travel.addPhoto}
        onRemovePhoto={travel.removePhoto}
        onSelect={pick}
      />
      <StatsSheet open={panel === 'stats'} onClose={() => setPanel(null)} stats={stats} doc={travel.doc} name={`${profile.name}’s map`} onPick={pick} />
      <ShareSheet
        open={panel === 'share'}
        onClose={() => setPanel(null)}
        profile={profile}
        doc={travel.doc}
        stats={stats}
        countries={geo.countries}
        states={geo.states}
        visited={visited}
        onRestored={travel.replace}
        onBackedUp={travel.markBackedUp}
        toast={say}
      />
      <SettingsSheet
        open={panel === 'settings'}
        onClose={() => setPanel(null)}
        profile={profile}
        prefs={prefs}
        persisted={persisted}
        storageOk={storageOk}
        onProfile={onProfile}
        onPrefs={onPrefs}
        onSwitch={onSwitch}
        onDelete={onDelete}
      />
      <Toast toast={toast} onDone={() => setToast(null)} bottom={selected && !wide ? 24 : 84} />
    </div>
  );
}

function ModeButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex h-10 items-center gap-1.5 rounded-[8px] px-3.5 text-sm transition-colors duration-150 ${active ? 'bg-surface font-medium text-ink shadow-sm dark:bg-ink/15' : 'text-ink-2 hover:text-ink'}`}
    >
      {icon}
      {label}
    </button>
  );
}

function TopButton({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button className="flex h-11 items-center gap-2 rounded-md border hairline bg-surface/95 px-3.5 text-sm text-ink shadow-float backdrop-blur hover:bg-surface" onClick={onClick}>
      {icon}
      {label}
    </button>
  );
}

export function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center px-6 text-center">{children}</div>;
}
