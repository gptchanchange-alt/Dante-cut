import { useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { useAppState } from '../app/AppState';
import { appendAssetsToTimeline } from '../editor/projectFlow';
import { importAssetsFromSaf } from '../media/importMedia';
import { detectAspectRatio, projectSizeForAspect } from '../export/aspect';
import { exportProjectArchive } from '../portability/actions';
import { persistTemplateProject } from '../templates/apply';
import { OFFLINE_TEMPLATES, TEMPLATE_CATEGORIES, TemplateCategory, templateDurationUs } from '../templates/catalog';
import { formatDate, formatDuration, formatResolutionBadge } from '../ui/format';
import { AppIcon } from '../ui/icons';
import { Field } from '../ui/primitives';
import { mediaDisplayUri } from '../ui/mediaUri';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

export function HomeScreen() {
  const { session, projects, refreshProjects, openProject, setRoute, run } = useAppState();
  const [menuId, setMenuId] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [category, setCategory] = useState<TemplateCategory | 'Semua'>('Semua');
  const menuProject = projects.find((project) => project.id === menuId) ?? null;
  const templates = useMemo(
    () => (category === 'Semua' ? OFFLINE_TEMPLATES : OFFLINE_TEMPLATES.filter((item) => item.category === category)),
    [category]
  );
  const { width } = useWindowDimensions();
  const desktop = width > 768;
  const safe = useSafeAreaPadding();
  const templateColumns = width > 1100 ? 3 : desktop ? 2 : 1;

  const createAndOpen = (withMedia: boolean) =>
    run(async () => {
      if (!session) return;
      const resolution = await session.settings.get('default_resolution', '1080p');
      const project = await session.projects.createProject({
        name: 'Proyek Baru',
        width: resolution === '720p' ? 1280 : 1920,
        height: resolution === '720p' ? 720 : 1080,
        fpsNum: 30,
      });
      await openProject(project.id);
      if (withMedia) {
        const assets = await importAssetsFromSaf(session.media, 'visual', project.id);
        if (assets.length > 0) {
          const timeline = await session.projects.loadTimeline(project.id);
          const next = appendAssetsToTimeline(timeline, assets, 'video');
          await session.projects.saveTimeline(next);
          if (assets[0].thumbnail_path) {
            await session.projects.updateProjectSettings(project.id, { thumbnail_path: assets[0].thumbnail_path });
          }
          const firstVideo = assets.find((asset) => asset.kind === 'video' && asset.width && asset.height);
          if (firstVideo?.width && firstVideo.height) {
            await session.projects.updateProjectSettings(project.id, projectSizeForAspect(detectAspectRatio(firstVideo.width, firstVideo.height)));
          }
        }
      }
      await refreshProjects();
      await openProject(project.id);
      setRoute('editor');
    });

  const useTemplate = (templateId: string) =>
    run(async () => {
      if (!session) return;
      const template = OFFLINE_TEMPLATES.find((item) => item.id === templateId);
      if (!template) return;
      const project = await session.projects.createProject({
        name: template.name,
        width: template.width,
        height: template.height,
        fpsNum: 30,
      });
      const assets = await importAssetsFromSaf(session.media, 'visual', project.id);
      if (assets.length === 0) {
        await session.projects.deleteProject(project.id);
        await refreshProjects();
        return;
      }
      await persistTemplateProject({
        projects: session.projects,
        studio: session.studio,
        projectId: project.id,
        template,
        assets,
      });
      if (assets[0]?.thumbnail_path) {
        await session.projects.updateProjectSettings(project.id, { thumbnail_path: assets[0].thumbnail_path });
      }
      await refreshProjects();
      await openProject(project.id);
      setRoute('editor');
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: safe.top + 8, alignItems: desktop ? 'center' : 'stretch' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: desktop ? 1080 : undefined }}>
      <View style={{ paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
        <AppIcon name="film" size={22} color={colors.accent} />
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 22, marginLeft: 8, flex: 1 }}>Dante Cut</Text>
        <Pressable onPress={() => setRoute('settings')} accessibilityLabel="Pengaturan">
          <AppIcon name="settings" size={24} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + safe.bottom, gap: 14 }}>
        <Pressable
          onPress={() => void createAndOpen(true)}
          style={{ backgroundColor: colors.accent, borderRadius: 16, paddingVertical: 18, alignItems: 'center' }}
        >
          <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 18 }}>+ Proyek Baru</Text>
        </Pressable>
        <Pressable onPress={() => void createAndOpen(false)} style={{ alignItems: 'center' }}>
          <Text style={{ color: colors.muted, fontWeight: '700' }}>Mulai proyek kosong</Text>
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <Pressable
            onPress={() => setShowTemplates(false)}
            style={{
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: showTemplates ? colors.panel : colors.accent,
            }}
          >
            <Text style={{ color: showTemplates ? colors.text : colors.accentText, fontWeight: '800' }}>Proyek</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowTemplates(true)}
            style={{
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: showTemplates ? colors.accent : colors.panel,
            }}
          >
            <Text style={{ color: showTemplates ? colors.accentText : colors.text, fontWeight: '800' }}>Template</Text>
          </Pressable>
        </View>

        {showTemplates ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Template Offline</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(['Semua', ...TEMPLATE_CATEGORIES] as Array<TemplateCategory | 'Semua'>).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setCategory(item)}
                  style={{
                    borderRadius: 14,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    backgroundColor: category === item ? colors.accent : colors.panel,
                  }}
                >
                  <Text style={{ color: category === item ? colors.accentText : colors.text, fontWeight: '700', fontSize: 12 }}>{item}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {templates.map((template) => (
              <View
                key={template.id}
                style={{
                  backgroundColor: colors.panel,
                  borderRadius: 16,
                  overflow: 'hidden',
                  width: templateColumns === 1 ? '100%' : templateColumns === 2 ? '48%' : '31.5%',
                  flexGrow: templateColumns === 1 ? 0 : 1,
                }}
              >
                <View style={{ height: 120, backgroundColor: template.accent, justifyContent: 'flex-end', padding: 12 }}>
                  <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(11,13,16,0.72)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 11 }}>{template.category}</Text>
                  </View>
                </View>
                <View style={{ padding: 12, gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{template.name}</Text>
                  <Text style={{ color: colors.muted }}>
                    {template.aspect} · {template.slots.length} klip · {formatDuration(templateDurationUs(template))}
                  </Text>
                  <Pressable
                    onPress={() => void useTemplate(template.id)}
                    style={{ backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}
                  >
                    <Text style={{ color: colors.accentText, fontWeight: '800' }}>Gunakan Template</Text>
                  </Pressable>
                </View>
              </View>
            ))}
            </View>
          </View>
        ) : (
          <>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 8 }}>Proyek tersimpan</Text>
            {projects.length === 0 ? (
              <Text style={{ color: colors.muted }}>Belum ada proyek. Ketuk Proyek Baru untuk memilih video atau foto.</Text>
            ) : null}
            {projects.map((project) => (
              <Pressable
                key={project.id}
                onPress={() =>
                  void run(async () => {
                    await openProject(project.id);
                    setRoute('editor');
                  })
                }
                style={{ flexDirection: 'row', gap: 12, backgroundColor: colors.panel, borderRadius: 14, padding: 10, alignItems: 'center' }}
              >
                <View style={{ width: 72, height: 72, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.panelAlt }}>
                  {project.thumbnail_path ? (
                    <Image
                      source={{
                        uri: mediaDisplayUri(project.thumbnail_path),
                      }}
                      style={{ width: 72, height: 72 }}
                    />
                  ) : (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                      <AppIcon name="film" size={22} color={colors.muted} />
                    </View>
                  )}
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{project.name}</Text>
                  <Text style={{ color: colors.muted }}>
                    {formatDuration(project.duration_us)} · {formatResolutionBadge(project.width, project.height, project.fps_num, project.fps_den)}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{formatDate(project.updated_at)}</Text>
                </View>
                <Pressable
                  onPress={() => {
                    setMenuId(project.id);
                    setRename(project.name);
                  }}
                  hitSlop={8}
                >
                  <Text style={{ color: colors.text, fontSize: 22, paddingHorizontal: 6 }}>⋮</Text>
                </Pressable>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
      </View>

      <Modal visible={Boolean(menuProject)} transparent animationType="fade" onRequestClose={() => setMenuId(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }} onPress={() => setMenuId(null)}>
          <Pressable style={{ backgroundColor: colors.panel, padding: 16, paddingBottom: 16 + safe.bottom, gap: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{menuProject?.name}</Text>
            <Field value={rename} onChangeText={setRename} placeholder="Nama proyek" />
            <MenuAction
              label="Ubah Nama"
              onPress={() =>
                void run(async () => {
                  if (!session || !menuProject) return;
                  await session.projects.renameProject(menuProject.id, rename || menuProject.name);
                  await refreshProjects();
                  setMenuId(null);
                })
              }
            />
            <MenuAction
              label="Duplikat"
              onPress={() =>
                void run(async () => {
                  if (!session || !menuProject) return;
                  await session.projects.duplicateProject(menuProject.id);
                  await refreshProjects();
                  setMenuId(null);
                })
              }
            />
            <MenuAction
              label="Ekspor Cadangan .dcpz"
              onPress={() =>
                void run(async () => {
                  if (!session || !menuProject) return;
                  await exportProjectArchive(session, menuProject.id, menuProject.name);
                  setMenuId(null);
                })
              }
            />
            <MenuAction
              label="Hapus"
              danger
              onPress={() =>
                Alert.alert('Hapus proyek', `Hapus ${menuProject?.name}?`, [
                  { text: 'Batal', style: 'cancel' },
                  {
                    text: 'Hapus',
                    style: 'destructive',
                    onPress: () =>
                      void run(async () => {
                        if (!session || !menuProject) return;
                        await session.projects.deleteProject(menuProject.id);
                        await refreshProjects();
                        setMenuId(null);
                      }),
                  },
                ])
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function MenuAction({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 10 }}>
      <Text style={{ color: danger ? colors.danger : colors.text, fontWeight: '700', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}
