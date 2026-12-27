import { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';

import { useAppState } from '../app/AppState';
import { uriAvailable, relinkFromSaf } from '../media/importMedia';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

export function ProjectManagerScreen() {
  const { session, projects, currentProject, refreshProjects, openProject, setRoute, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [name, setName] = useState('Untitled Project');
  const [width, setWidth] = useState('1920');
  const [height, setHeight] = useState('1080');
  const [fps, setFps] = useState('30');
  const [rename, setRename] = useState('');
  const [integrity, setIntegrity] = useState('Not checked');

  if (!session) return null;

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 32 + safe.bottom }}>
      <Title icon="folder-open">Project Manager</Title>
      <Subtitle>Create, open, rename, duplicate, delete, save, and inspect local projects.</Subtitle>
      <Card>
        <Field value={name} onChangeText={setName} placeholder="Project name" />
        <Row>
          <Field value={width} onChangeText={setWidth} keyboardType="numeric" placeholder="Width" style={{ flex: 1 }} />
          <Field value={height} onChangeText={setHeight} keyboardType="numeric" placeholder="Height" style={{ flex: 1 }} />
          <Field value={fps} onChangeText={setFps} keyboardType="numeric" placeholder="FPS" style={{ flex: 1 }} />
        </Row>
        <Button
          label="Create project"
          icon="add"
          onPress={() =>
            void run(async () => {
              const project = await session.projects.createProject({
                name,
                width: Number(width) || 1920,
                height: Number(height) || 1080,
                fpsNum: Number(fps) || 30,
              });
              await refreshProjects();
              await openProject(project.id);
            })
          }
        />
      </Card>
      {projects.map((project) => (
        <Card key={project.id}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{project.name}</Text>
          <Subtitle>
            {project.width}×{project.height} · {project.fps_num} fps · {project.duration_us} µs
          </Subtitle>
          <Row>
            <Button
              label="Open"
              icon="open"
              onPress={() =>
                void run(async () => {
                  await openProject(project.id);
                  setRoute('editor');
                })
              }
            />
            <Button
              label="Duplicate"
              icon="duplicate"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.projects.duplicateProject(project.id);
                  await refreshProjects();
                })
              }
            />
            <Button
              label="Delete"
              icon="trash"
              tone="danger"
              onPress={() =>
                Alert.alert('Delete project', `Delete ${project.name}? This cannot be undone.`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () =>
                      void run(async () => {
                        await session.projects.deleteProject(project.id);
                        await refreshProjects();
                      }),
                  },
                ])
              }
            />
          </Row>
        </Card>
      ))}
      {currentProject ? (
        <Card>
          <Subtitle>Open project settings</Subtitle>
          <Field value={rename} onChangeText={setRename} placeholder={`Rename ${currentProject.name}`} />
          <Button
            label="Rename"
            icon="create"
            onPress={() =>
              void run(async () => {
                await session.projects.renameProject(currentProject.id, rename || currentProject.name);
                await openProject(currentProject.id);
              })
            }
          />
          <Button
            label="Apply resolution and frame rate"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                await session.projects.updateProjectSettings(currentProject.id, {
                  width: Number(width) || currentProject.width,
                  height: Number(height) || currentProject.height,
                  fps_num: Number(fps) || currentProject.fps_num,
                });
                await openProject(currentProject.id);
              })
            }
          />
          <Button
            label="Manual save"
            icon="save"
            tone="secondary"
            onPress={() => void run(async () => void (await session.projects.manualSave(currentProject.id)))}
          />
          <Button
            label="Check integrity and missing media"
            icon="warning"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                await session.projects.detectMissingMedia(currentProject.id, uriAvailable);
                const report = await session.projects.checkIntegrity(currentProject.id);
                setIntegrity(report.ok ? 'Integrity OK' : report.issues.join(' · '));
              })
            }
          />
          <Subtitle>{integrity}</Subtitle>
          <Button
            label="Relink first missing asset"
            icon="link"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const missing = await session.projects.detectMissingMedia(currentProject.id, uriAvailable);
                if (missing.length === 0) {
                  setIntegrity('No missing media');
                  return;
                }
                const replacement = await relinkFromSaf();
                if (!replacement) return;
                await session.projects.relinkMedia(missing[0].id, replacement.uri, replacement.displayName);
                setIntegrity(`Relinked ${missing[0].display_name}`);
              })
            }
          />
        </Card>
      ) : null}
    </ScrollView>
  );
}
