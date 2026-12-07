import React from 'react';
import { EditorBoundary } from '../features/record-editor/EditorBoundary.jsx';
import { RecordEditor } from '../features/record-editor/RecordEditor.jsx';
import { TaskEditorBridge } from '../features/task-editor/TaskEditorBridge.jsx';
import { AddMenu } from '../features/record-editor/AddMenu.jsx';

export function WorkspaceEditors({
  editor,
  workspace,
  sectionScope,
  projects,
  catalog,
  onClose,
  onSaved,
  addMenu,
  onCloseAdd,
  onAdd,
}) {
  const { records, sections, schema, selectedArea } = workspace;
  const editorSections = sections.filter(
    (section) =>
      section.data.scope_type === 'global' ||
      section.data.scope_type === 'project' ||
      (section.data.scope_type === sectionScope.scope_type &&
        (section.data.scope_id || null) === (sectionScope.scope_id || null)),
  );
  const isStudySubject = Boolean(
    editor?.kind === 'CollectionRecord' &&
      editor.collection?.title === 'Предметы' &&
      /^(уч[её]ба|study)$/iu.test(selectedArea?.title?.trim() || ''),
  );

  return (
    <>
      {editor && (
        <EditorBoundary key={(editor.record?.id || 'new') + editor.kind} onClose={onClose}>
          {editor.kind === 'Task' ? (
            <TaskEditorBridge
              editor={editor}
              records={records}
              sections={editorSections}
              projects={projects}
              onClose={onClose}
              onSaved={onSaved}
            />
          ) : (
            <RecordEditor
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
            />
          )}
        </EditorBoundary>
      )}
      {addMenu && (
        <AddMenu
          onClose={onCloseAdd}
          onSelect={(kind) => {
            onCloseAdd();
            onAdd(kind);
          }}
        />
      )}
    </>
  );
}
