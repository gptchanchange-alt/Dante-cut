import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';

import DanteMediaEngine from '../../modules/dante-media-engine';
import { useAppState } from '../app/AppState';
import { serializeDcp } from '../dcp/format';
import { collectPackageAssets } from '../portability/service';
import { uriAvailable, relinkFromSaf } from '../media/importMedia';
import { Button, Card, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';

export function PortabilityScreen() {
  const { session, currentProject, refreshProjects, refreshMedia, openProject, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [versions, setVersions] = useState<Array<{ id: string; label: string; dcp_path: string; created_at: string }>>(
    []
  );
  const [includeMedia, setIncludeMedia] = useState(false);
  const [status, setStatus] = useState('No portable operation yet');
  const [relinkNotes, setRelinkNotes] = useState<string[]>([]);

  useEffect(() => {
    if (!session || !currentProject) return;
    void session.projects.listVersions(currentProject.id).then(setVersions);
  }, [session, currentProject]);

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 32 + safe.bottom }}>
      <Title icon="archive">Project Portability</Title>
      <Subtitle>
        `.dcp` stores editing instructions and media references. `.dcpz` is a ZIP archive with a SHA-256
        manifest, schema version, fonts, LUTs, and optional media copies. Import never overwrites user originals.
      </Subtitle>
      {!currentProject || !session ? <Subtitle>Open a project to export, back up, or restore.</Subtitle> : null}
      {currentProject && session ? (
        <Card>
          <Button
            label="Export .dcp"
            icon="download"
            onPress={() =>
              void run(async () => {
                const document = await session.projects.exportDocument(currentProject.id);
                const result = await DanteMediaEngine.createDocumentAsync(
                  `${currentProject.name}.dcp`,
                  'application/json',
                  serializeDcp(document)
                );
                setStatus(result.cancelled ? 'Export cancelled' : `Exported to ${result.uri}`);
              })
            }
          />
          <Button
            label={includeMedia ? 'Include media copies: on' : 'Include media copies: off'}
            tone="secondary"
            onPress={() => setIncludeMedia((value) => !value)}
          />
          <Button
            label="Export .dcpz archive"
            icon="archive"
            onPress={() =>
              void run(async () => {
                const document = await session.projects.exportDocument(currentProject.id);
                const packDir = session.files.join(session.files.root, 'dante-cut', 'packages');
                await session.files.ensureDir(packDir);
                const outputPath = session.files.join(packDir, `${currentProject.id}.dcpz`);
                const files: Array<{ path: string; contents?: string; sourcePath?: string }> = [
                  { path: 'project.dcp', contents: serializeDcp(document) },
                  ...collectPackageAssets(document, { includeMedia }).map((asset) => ({
                    path: asset.path,
                    contents: typeof asset.contents === 'string' ? asset.contents : new TextDecoder().decode(asset.contents),
                  })),
                ];
                if (includeMedia) {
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
                      // Missing originals stay as references and are reported on import.
                    }
                  }
                }
                await DanteMediaEngine.packDcpzAsync(outputPath, JSON.stringify(files), includeMedia);
                const saved = await DanteMediaEngine.createDocumentFromFileAsync(
                  `${currentProject.name}.dcpz`,
                  'application/zip',
                  outputPath
                );
                setStatus(saved.cancelled ? 'Archive export cancelled' : `Packed .dcpz to ${saved.uri}`);
              })
            }
          />
          <Button
            label="Import .dcp"
            icon="cloud-download"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const picked = await DanteMediaEngine.pickDocumentsAsync('application/json', false);
                if (picked.cancelled || picked.documents.length === 0) return;
                const raw = await DanteMediaEngine.readDocumentAsync(picked.documents[0].uri);
                const project = await session.projects.importDcp(raw);
                await refreshProjects();
                await openProject(project.id);
                setStatus(`Imported ${project.name}`);
              })
            }
          />
          <Button
            label="Import .dcpz"
            icon="cloud-download"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const picked = await DanteMediaEngine.pickDocumentsAsync('application/zip', false);
                if (picked.cancelled || picked.documents.length === 0) return;
                const packDir = session.files.join(session.files.root, 'dante-cut', 'packages');
                await session.files.ensureDir(packDir);
                const archivePath = session.files.join(packDir, `import-${Date.now()}.dcpz`);
                await DanteMediaEngine.copyDocumentAsync(picked.documents[0].uri, archivePath);
                const unpacked = await DanteMediaEngine.unpackDcpzAsync(
                  archivePath,
                  session.files.join(packDir, `unpacked-${Date.now()}`)
                );
                const project = await session.projects.importDcp(unpacked.projectJson);
                await refreshProjects();
                await openProject(project.id);
                const missing = await session.projects.detectMissingMedia(project.id, uriAvailable);
                const notes = missing.map(
                  (asset) =>
                    `${asset.display_name} is missing. Relink the original file; packaged copies stay in app storage and never overwrite user originals.`
                );
                setRelinkNotes(notes);
                setStatus(
                  unpacked.valid
                    ? `Imported ${project.name} after checksum verification. Missing assets: ${missing.length}`
                    : 'Package validation failed'
                );
              })
            }
          />
          {relinkNotes.map((note) => (
            <Button
              key={note}
              label={`Relink: ${note}`}
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  if (!currentProject) return;
                  const missing = await session.projects.detectMissingMedia(currentProject.id, uriAvailable);
                  const target = missing[0];
                  if (!target) {
                    setStatus('No missing media to relink');
                    return;
                  }
                  const replacement = await relinkFromSaf();
                  if (!replacement) return;
                  await session.projects.relinkMedia(target.id, replacement.uri, replacement.displayName);
                  await refreshMedia();
                  setRelinkNotes(
                    (await session.projects.detectMissingMedia(currentProject.id, uriAvailable)).map(
                      (asset) => `${asset.display_name} is still missing`
                    )
                  );
                })
              }
            />
          ))}
          <Button
            label="Backup project"
            icon="save"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const path = await session.projects.backupProject(currentProject.id);
                setVersions(await session.projects.listVersions(currentProject.id));
                setStatus(`Backup written to ${path}`);
              })
            }
          />
          <Button
            label="Restore latest backup"
            icon="refresh"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const history = await session.projects.listVersions(currentProject.id);
                const backup = history.find((version) => version.label === 'Backup');
                if (!backup) {
                  setStatus('No backup version is available');
                  return;
                }
                await session.projects.restoreProject(currentProject.id, backup.dcp_path);
                await openProject(currentProject.id);
                setVersions(await session.projects.listVersions(currentProject.id));
                setStatus('Project restored from backup');
              })
            }
          />
          <Subtitle>{status}</Subtitle>
        </Card>
      ) : null}
      <Card>
        <Subtitle>Version history</Subtitle>
        {versions.map((version) => (
          <Subtitle key={version.id}>
            {version.created_at} · {version.label}
          </Subtitle>
        ))}
      </Card>
    </ScrollView>
  );
}
