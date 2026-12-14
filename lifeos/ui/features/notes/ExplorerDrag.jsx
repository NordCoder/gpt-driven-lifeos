import React, { useRef, useState } from 'react';
import { DndContext, DragOverlay, pointerWithin, useDraggable, useDroppable } from '@dnd-kit/core';
import { useDragSensors } from '../../shared/ui/useDragSensors.mjs';
import styles from './NotesWorkspace.module.css';

export function ExplorerDrag({ onMove, children }) {
  const sensors = useDragSensors(6, false);
  const [drag, setDrag] = useState(null);
  const snapshot = useRef(null);
  function clear() {
    snapshot.current = null;
    setDrag(null);
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => {
        snapshot.current = active.data.current;
        setDrag(snapshot.current);
      }}
      onDragCancel={clear}
      onDragEnd={({ over }) => {
        const current = snapshot.current;
        clear();
        if (current && over) onMove(current, over.data.current.path);
      }}
    >
      {children}
      {drag && (
        <FolderTarget path="" className={styles.rootDrop}>
          Move to top level
        </FolderTarget>
      )}
      <DragOverlay dropAnimation={null}>
        {drag && <div className={styles.dragPreview}>{drag.target.title || drag.target.name}</div>}
      </DragOverlay>
    </DndContext>
  );
}

export function FolderTarget({ path, children, ...props }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'destination:' + path, data: { path } });
  return (
    <div ref={setNodeRef} data-drop-active={isOver || undefined} {...props}>
      {children}
    </div>
  );
}

export function DragButton({ target, blocked, children, ...props }) {
  const folder = target.path !== undefined;
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: folder ? 'folder:' + target.path : target.id,
    data: { type: folder ? 'move-folder' : 'move', target },
    disabled: blocked,
  });
  return (
    <button
      ref={setNodeRef}
      data-movable={!blocked || undefined}
      data-dragging={isDragging || undefined}
      {...props}
      {...listeners}
    >
      {children}
    </button>
  );
}
