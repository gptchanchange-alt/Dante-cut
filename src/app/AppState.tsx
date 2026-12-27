import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { ClipboardPayload, MediaAssetRecord, ProjectRecord, TimelineState } from '../domain/types';
import { sanitizePlayheadUs, sequenceDurationUs } from '../timeline/engine';
import { TimelineHistory } from '../timeline/history';
import { AppSession, getAppSession } from './session';
import { AppRoute } from './routes';

type AppStateValue = {
  ready: boolean;
  error: string | null;
  busy: boolean;
  route: AppRoute;
  session: AppSession | null;
  projects: ProjectRecord[];
  currentProject: ProjectRecord | null;
  timeline: TimelineState | null;
  media: MediaAssetRecord[];
  clipboard: ClipboardPayload | null;
  canUndo: boolean;
  canRedo: boolean;
  setRoute: (route: AppRoute) => void;
  setError: (error: string | null) => void;
  refreshProjects: () => Promise<void>;
  refreshMedia: () => Promise<void>;
  refreshCurrentProject: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  applyTimeline: (label: string, mutate: (state: TimelineState) => TimelineState) => Promise<void>;
  replaceTimeline: (state: TimelineState, persist?: boolean) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  setClipboard: (payload: ClipboardPayload | null) => void;
  run: (work: () => Promise<void>) => Promise<void>;
};

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState<AppRoute>('home');
  const [session, setSession] = useState<AppSession | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectRecord | null>(null);
  const [timeline, setTimeline] = useState<TimelineState | null>(null);
  const [media, setMedia] = useState<MediaAssetRecord[]>([]);
  const [clipboard, setClipboard] = useState<ClipboardPayload | null>(null);
  const historyRef = useRef(new TimelineHistory());
  const [historyTick, setHistoryTick] = useState(0);

  const refreshProjects = useCallback(async () => {
    if (!session) return;
    setProjects(await session.projects.listProjects());
  }, [session]);

  const refreshMedia = useCallback(async () => {
    if (!session) return;
    setMedia(await session.media.list({ projectId: currentProject?.id ?? null, sort: 'recent' }));
  }, [session, currentProject?.id]);

  const refreshCurrentProject = useCallback(async () => {
    if (!session || !currentProject) return;
    setCurrentProject(await session.projects.getProject(currentProject.id));
  }, [session, currentProject]);

  const persistHistory = useCallback(async () => {
    if (!session || !currentProject) return;
    await session.projects.saveHistory(currentProject.id, historyRef.current.serialize());
  }, [session, currentProject]);

  const openProject = useCallback(
    async (projectId: string) => {
      if (!session) return;
      const project = await session.projects.openProject(projectId);
      const loadedTimeline = await session.projects.loadTimeline(projectId);
      const nextTimeline = {
        ...loadedTimeline,
        playheadUs: sanitizePlayheadUs(loadedTimeline.playheadUs, 0, sequenceDurationUs(loadedTimeline)),
      };
      const historyRaw = await session.projects.loadHistory(projectId);
      historyRef.current = new TimelineHistory();
      if (historyRaw) {
        historyRef.current.restore(historyRaw);
      }
      setCurrentProject(project);
      setTimeline(nextTimeline);
      setMedia(await session.media.list({ projectId, sort: 'recent' }));
      setHistoryTick((value) => value + 1);
      await refreshProjects();
    },
    [session, refreshProjects]
  );

  const replaceTimeline = useCallback(
    async (state: TimelineState, persist = true) => {
      if (!session) return;
      const duration = sequenceDurationUs(state);
      const playheadUs = sanitizePlayheadUs(state.playheadUs, timeline?.playheadUs ?? 0, duration);
      const safeState = playheadUs === state.playheadUs ? state : { ...state, playheadUs };
      setTimeline(safeState);
      state = safeState;
      if (!persist) {
        return;
      }
      await session.projects.saveTimeline(state);
      if (currentProject) {
        await session.projects.autosave(currentProject.id);
        setCurrentProject(await session.projects.getProject(currentProject.id));
      }
    },
    [session, currentProject, timeline]
  );

  const applyTimeline = useCallback(
    async (label: string, mutate: (state: TimelineState) => TimelineState) => {
      if (!timeline) {
        throw new Error('Open a project before editing the timeline');
      }
      const next = mutate(timeline);
      historyRef.current.push(label, timeline, next);
      setHistoryTick((value) => value + 1);
      await replaceTimeline(next);
      await persistHistory();
    },
    [timeline, replaceTimeline, persistHistory]
  );

  const undo = useCallback(async () => {
    if (!timeline) return;
    const next = historyRef.current.undo(timeline);
    setHistoryTick((value) => value + 1);
    await replaceTimeline(next);
    await persistHistory();
  }, [timeline, replaceTimeline, persistHistory]);

  const redo = useCallback(async () => {
    if (!timeline) return;
    const next = historyRef.current.redo(timeline);
    setHistoryTick((value) => value + 1);
    await replaceTimeline(next);
    await persistHistory();
  }, [timeline, replaceTimeline, persistHistory]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const nextSession = await getAppSession();
        setSession(nextSession);
        setProjects(await nextSession.projects.listProjects());
        setMedia(await nextSession.media.list({ sort: 'recent' }));
        const interval = Number(await nextSession.settings.get('autosave_interval_ms', '15000'));
        if (interval > 0) {
          // Interval is applied by the editor once a project is open.
        }
        setReady(true);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
      }
    })();
  }, []);

  useEffect(() => {
    if (!session || !currentProject) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    void session.settings.get('autosave_interval_ms', '15000').then((value) => {
      const interval = Number(value);
      if (interval > 0) {
        timer = setInterval(() => {
          void session.projects.autosave(currentProject.id);
        }, interval);
      }
    });
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [session, currentProject]);

  const value = useMemo<AppStateValue>(
    () => ({
      ready,
      error,
      busy,
      route,
      session,
      projects,
      currentProject,
      timeline,
      media,
      clipboard,
      canUndo: historyRef.current.canUndo,
      canRedo: historyRef.current.canRedo,
      setRoute,
      setError,
      refreshProjects,
      refreshMedia,
      refreshCurrentProject,
      openProject,
      applyTimeline,
      replaceTimeline,
      undo,
      redo,
      setClipboard,
      run,
    }),
    [
      ready,
      error,
      busy,
      route,
      session,
      projects,
      currentProject,
      timeline,
      media,
      clipboard,
      historyTick,
      refreshProjects,
      refreshMedia,
      refreshCurrentProject,
      openProject,
      applyTimeline,
      replaceTimeline,
      undo,
      redo,
      run,
    ]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (!value) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return value;
}
