import React from 'react';
import { EditorBoundary } from '../features/record-editor/EditorBoundary.jsx';
import { RecordEditor } from '../features/record-editor/RecordEditor.jsx';
import { TaskEditorBridge } from '../features/task-editor/TaskEditorBridge.jsx';
import { getSectionScope } from '../features/task-sections/section-actions.mjs';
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
  const { records, sections, schema } = workspace;
  const editorScope = editor?.origin ? getSectionScope(editor.origin) : sectionScope;
  const editorSections = sections.filter(
    (section) =>
      section.data.scope_type === 'global' ||
      section.data.scope_type === 'project' ||
      (section.data.scope_type === editorScope.scope_type &&
        (section.data.scope_id || null) === (editorScope.scope_id || null)),
  );
  const isStudySubject = Boolean(editor?.isStudySubject);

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
          openingPointer={addMenu.pointer}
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
