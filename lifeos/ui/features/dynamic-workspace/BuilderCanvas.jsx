import React from 'react';
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { GripVertical, ChevronUp, ChevronDown, X } from 'lucide-react';
import { names, reorderBlocks } from './builder-model.mjs';

function BlockSketch({ block }) {
  if (block.type === 'text') return <p className="builder-text-sketch">{block.text || 'Empty text'}</p>;
  if (block.type === 'cards') return <div className="builder-metric-sketch">— <small>{block.aggregation || 'count'}</small></div>;
  if (block.type === 'chart') return <div className="builder-chart-sketch" aria-hidden="true">{[32, 58, 42, 75, 55].map((height, index) => <i key={index} style={{height: height + '%'}} />)}</div>;
  if (block.type === 'calendar') return <div className="builder-calendar-sketch" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <i key={index} />)}</div>;
  if (block.type === 'board') return <div className="builder-board-sketch" aria-hidden="true"><i /><i /><i /></div>;
  return <div className={'builder-lines-sketch ' + block.type} aria-hidden="true"><i /><i /><i /></div>;
}

function CanvasBlock({ block, active, index, length, disabled, onSelect, onMove, onRemove }) {
  const drag = useDraggable({ id: block.key, disabled });
  const drop = useDroppable({ id: block.key, disabled });
  return (
    <section
      ref={(node) => { drop.setNodeRef(node); drag.setNodeRef(node); }}
      className={'builder-canvas-block span-' + (block.span || 2) + (active ? ' is-selected' : '') + (drop.isOver && !drag.isDragging ? ' is-over' : '')}
      data-block-key={block.key}
      style={drag.transform ? { transform: 'translate3d(' + drag.transform.x + 'px,' + drag.transform.y + 'px,0)', zIndex: 2 } : undefined}
    >
      <div className="builder-block-tools">
        <button type="button" className="ghost-button builder-drag-handle" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} aria-label={'Drag block ' + (index + 1)} disabled={disabled}>
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <small>{names[block.type]} · {block.span === 1 ? 'Half' : 'Full'}</small>
        <button type="button" className="ghost-button" aria-label={'Move block ' + (index + 1) + ' up'} disabled={disabled || index === 0} onClick={() => onMove(-1)}><ChevronUp size={15} /></button>
        <button type="button" className="ghost-button" aria-label={'Move block ' + (index + 1) + ' down'} disabled={disabled || index === length - 1} onClick={() => onMove(1)}><ChevronDown size={15} /></button>
        <button type="button" className="ghost-button" aria-label={'Remove block ' + (index + 1)} disabled={disabled} onClick={onRemove}><X size={15} /></button>
      </div>
      <button type="button" className="builder-block-select" disabled={disabled} aria-pressed={active} onClick={onSelect}>
        <strong>{block.title || 'Untitled block'}</strong>
        <BlockSketch block={block} />
        {block.source && <small>{block.source.kind}{block.source.plan_scope ? ' · ' + block.source.plan_scope + ' plan' : ''}</small>}
      </button>
    </section>
  );
}

export function BuilderCanvas({ layout, selected, disabled, onSelect, onChange }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
      if (over) onChange(reorderBlocks(layout, active.id, over.id));
    }}>
      <div className="builder-canvas" aria-label="Page canvas">
        {!layout.length && <p className="planning-empty">Add a block to start building your page.</p>}
        {layout.map((block, index) => (
          <CanvasBlock key={block.key} block={block} active={selected === block.key} index={index} length={layout.length} disabled={disabled}
            onSelect={() => onSelect(block.key)}
            onMove={(direction) => onChange(reorderBlocks(layout, block.key, layout[index + direction].key))}
            onRemove={() => onChange(layout.filter((item) => item.key !== block.key))} />
        ))}
      </div>
    </DndContext>
  );
}
