import { Platform } from 'react-native';

import { DasService } from '../das/dasService';
import { ExpoSqlClient } from '../db/expoClient';
import { migrateDatabase } from '../db/migrate';
import { SqlClient } from '../db/sqlClient';
import { ExportService } from '../export/exportService';
import { MediaService } from '../media/mediaService';
import { StudioService } from '../studio/studioService';
import { ProjectService } from '../projects/projectService';
import { SettingsService } from '../settings/settingsService';
import { ExpoFileStore } from '../storage/expoFileStore';
import { seedWebDemoIfNeeded } from './webDemo';

export type AppSession = {
  db: SqlClient;
  files: ExpoFileStore;
  projects: ProjectService;
  media: MediaService;
  das: DasService;
  settings: SettingsService;
  exports: ExportService;
  studio: StudioService;
};

let sessionPromise: Promise<AppSession> | null = null;

export async function getAppSession(): Promise<AppSession> {
  if (!sessionPromise) {
    sessionPromise = createSession();
  }
  return sessionPromise;
}

async function createSession(): Promise<AppSession> {
  const db = await ExpoSqlClient.open('dante-cut.db');
  await migrateDatabase(db);
  const files = new ExpoFileStore();
  const rootDir = files.join(files.root, 'dante-cut');
  await files.ensureDir(rootDir);
  const session = {
    db,
    files,
    projects: new ProjectService(db, files, rootDir),
    media: new MediaService(db),
    das: new DasService(db),
    settings: new SettingsService(db),
    exports: new ExportService(db, files),
    studio: new StudioService(db),
  };
  if (Platform.OS === 'web') {
    await seedWebDemoIfNeeded(session);
  }
  return session;
}
