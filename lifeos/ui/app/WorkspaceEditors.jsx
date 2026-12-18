import React from 'react';
import { EditorBoundary } from '../features/record-editor/EditorBoundary.jsx';
import { RecordEditor } from '../features/record-editor/RecordEditor.jsx';
import { TaskEditorBridge } from '../features/task-editor/TaskEditorBridge.jsx';
import { TaskDrafts } from '../features/task-editor/TaskDrafts.jsx';
import { AddMenu } from '../features/record-editor/AddMenu.jsx';

export function WorkspaceEditors({
  editor,
  onCheckAccess,
  workspace,
  projects,
  catalog,
  onClose,
  onSaved,
  onRefresh,
  onPatched,
  onComplete,
  onNavigate,
  retries,
  addMenu,
  onCloseAdd,
  onResume,
  onAdd,
}) {
  const { records, sections, schema } = workspace;
  const isStudySubject = Boolean(editor?.isStudySubject);

  return (
    <>
      {editor && (
        <EditorBoundary key={(editor.record?.id || 'new') + editor.kind} onClose={onClose}>
          {editor.kind === 'Task' ? (
            <TaskEditorBridge
              attachments={schema?.attachments}
              editor={editor}
              records={records}
              sections={sections}
              projects={projects}
              catalog={catalog}
              onClose={onClose}
              onSaved={onSaved}
              onRefresh={onRefresh}
              onPatched={onPatched}
              onComplete={onComplete}
              onNavigate={onNavigate}
              retries={retries}
            />
          ) : (
            <RecordEditor
              accessPaused={Boolean(editor.accessCheck)}
              onCheckAccess={onCheckAccess}
              kind={editor.kind}
              record={editor.record}
              schema={schema}
              catalog={catalog}
              collection={editor.collection}
              defaults={editor.defaults}
              taskRecords={records.Task || []}
              isStudySubject={isStudySubject}
              onClose={onClose}
              onSaved={onSaved}
              onRefresh={onRefresh}
            />
          )}
        </EditorBoundary>
      )}
      {addMenu?.drafts ? (
        <TaskDrafts onResume={onResume} onClose={onCloseAdd} />
      ) : (
        addMenu && (
          <AddMenu
            inArea={Boolean(
              workspace.selectedArea && workspace.active === 'area:' + workspace.selectedArea.id,
            )}
            openingPointer={addMenu.pointer}
            onClose={onCloseAdd}
            onSelect={(kind) => {
              onCloseAdd();
              onAdd(kind);
            }}
          />
        )
      )}
    </>
  );
}
