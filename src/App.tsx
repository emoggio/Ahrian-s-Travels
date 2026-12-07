import { useCallback, useEffect, useState } from 'react';
import { ProfileGate } from './components/ProfileGate';
import { MapScreen, Centered } from './components/MapScreen';
import { ShareView } from './components/ShareView';
import { Profile } from './lib/model';
import {
  Prefs, deleteProfile, initStorage, listProfiles, readPrefs, requestPersist, saveDoc, sessionProfile, upsertProfile, writePrefs,
} from './lib/storage';
import { ImportResult, fromLegacy, markLegacyImported, readLegacy, storeImportedPhotos } from './lib/backup';
import { readShareCode } from './lib/share';
import { setSoundEnabled } from './lib/sound';
import { uid } from './lib/model';

function useDark(theme: Prefs['theme']) {
  const [system, setSystem] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystem(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && system);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#131416' : '#edeee9');
  }, [dark]);
  return dark;
}

export function App() {
  const [ready, setReady] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [persisted, setPersisted] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [active, setActive] = useState<Profile | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const [legacy, setLegacy] = useState(() => readLegacy());
  const [shareCode, setShareCode] = useState(() => readShareCode());
  const dark = useDark(prefs.theme);

  useEffect(() => setSoundEnabled(prefs.sound), [prefs.sound]);

  useEffect(() => {
    const on = () => setShareCode(readShareCode());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    (async () => {
      const mode = await initStorage();
      setStorageOk(mode === 'idb');
      const list = await listProfiles();
      setProfiles(list);
      // Reopen the map that was open in this tab, or the last one used if it has no PIN.
      const unlocked = sessionProfile.get();
      const last = readPrefs().lastProfile;
      const p = list.find((x) => x.id === unlocked) ?? list.find((x) => x.id === last && !x.pinHash);
      if (p) setActive(p);
      setReady(true);
      setPersisted(await requestPersist());
    })();
  }, []);

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    writePrefs(p);
    setPrefsState((cur) => ({ ...cur, ...p }));
  }, []);

  const enter = useCallback(
    (p: Profile) => {
      sessionProfile.set(p.id);
      setPrefs({ lastProfile: p.id });
      setActive(p);
      void requestPersist().then(setPersisted);
    },
    [setPrefs],
  );

  const create = useCallback(
    async (p: Profile, imported?: ImportResult) => {
      await upsertProfile(p);
      if (imported) {
        await storeImportedPhotos(p.id, imported.photos);
        await saveDoc(p.id, imported.doc);
      }
      setProfiles(await listProfiles());
      enter(p);
    },
    [enter],
  );

  const importLegacy = useCallback(async () => {
    if (!legacy) return;
    const result = await fromLegacy(legacy.data);
    const p: Profile = { id: uid(), name: legacy.name, foil: 'gold', createdAt: Date.now() };
    await create(p, result);
    markLegacyImported();
    setLegacy(null);
  }, [legacy, create]);

  const updateProfile = useCallback(async (p: Profile) => {
    await upsertProfile(p);
    setProfiles(await listProfiles());
    setActive(p);
  }, []);

  const switchProfile = useCallback(() => {
    sessionProfile.set(null);
    setPrefs({ lastProfile: undefined });
    setActive(null);
  }, [setPrefs]);

  const removeProfile = useCallback(async () => {
    if (!active) return;
    await deleteProfile(active.id);
    switchProfile();
    setProfiles(await listProfiles());
  }, [active, switchProfile]);

  if (shareCode)
    return (
      <ShareView
        code={shareCode}
        dark={dark}
        onLeave={() => {
          history.replaceState(null, '', location.pathname + location.search);
          setShareCode(null);
          document.title = 'Scratch map';
        }}
      />
    );
  if (!ready) return <Centered><span className="sr-only">Loading</span></Centered>;
  if (!active)
    return (
      <ProfileGate
        profiles={profiles}
        legacy={legacy ? { name: legacy.name, count: Object.keys(legacy.data).length } : null}
        storageOk={storageOk}
        onEnter={enter}
        onCreate={create}
        onImportLegacy={importLegacy}
      />
    );
  return (
    <MapScreen
      key={active.id}
      profile={active}
      prefs={prefs}
      dark={dark}
      persisted={persisted}
      storageOk={storageOk}
      onProfile={updateProfile}
      onPrefs={setPrefs}
      onSwitch={switchProfile}
      onDelete={removeProfile}
    />
  );
}

export default App;
