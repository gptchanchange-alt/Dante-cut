import DanteMediaEngine from '../../modules/dante-media-engine';
import { AppSession } from '../app/session';
import { serializeDcp } from '../dcp/format';
import { uriAvailable } from '../media/importMedia';
import { collectPackageAssets } from './service';

export async function exportProjectArchive(session: AppSession, projectId: string, projectName: string): Promise<string> {
  const document = await session.projects.exportDocument(projectId);
  const packDir = session.files.join(session.files.root, 'dante-cut', 'packages');
  await session.files.ensureDir(packDir);
  const outputPath = session.files.join(packDir, `${projectId}.dcpz`);
  const files: Array<{ path: string; contents?: string; sourcePath?: string }> = [
    { path: 'project.dcp', contents: serializeDcp(document) },
    ...collectPackageAssets(document, { includeMedia: true }).map((asset) => ({
      path: asset.path,
      contents: typeof asset.contents === 'string' ? asset.contents : new TextDecoder().decode(asset.contents),
    })),
  ];
  for (const asset of document.mediaAssets) {
    const uri = String(asset.uri ?? '');
    if (!uri) continue;
    const localCopy = session.files.join(packDir, `src-${String(asset.id)}`);
    try {
      await DanteMediaEngine.copyDocumentAsync(uri, localCopy);
      files.push({
        path: `media/${String(asset.id)}-${String(asset.display_name ?? 'asset')}`,
        sourcePath: localCopy,
      });
    } catch {
      // Missing originals stay as references.
    }
  }
  await DanteMediaEngine.packDcpzAsync(outputPath, JSON.stringify(files), true);
  const saved = await DanteMediaEngine.createDocumentFromFileAsync(`${projectName}.dcpz`, 'application/zip', outputPath);
  if (saved.cancelled) {
    return 'Ekspor cadangan dibatalkan';
  }
  return 'Cadangan .dcpz tersimpan';
}

export async function importProjectArchive(session: AppSession): Promise<{ projectId: string; missing: number } | null> {
  const picked = await DanteMediaEngine.pickDocumentsAsync('application/zip', false);
  if (picked.cancelled || picked.documents.length === 0) {
    return null;
  }
  const packDir = session.files.join(session.files.root, 'dante-cut', 'packages');
  await session.files.ensureDir(packDir);
  const archivePath = session.files.join(packDir, `import-${Date.now()}.dcpz`);
  await DanteMediaEngine.copyDocumentAsync(picked.documents[0].uri, archivePath);
  const unpacked = await DanteMediaEngine.unpackDcpzAsync(archivePath, session.files.join(packDir, `unpacked-${Date.now()}`));
  const project = await session.projects.importDcp(unpacked.projectJson);
  const missing = await session.projects.detectMissingMedia(project.id, uriAvailable);
  return { projectId: project.id, missing: missing.length };
}
