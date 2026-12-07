import React, {useMemo, useState} from 'react';
import {BookOpen, Check, ChevronDown, Circle, FileText, ListTodo, Pencil, Plus} from 'lucide-react';

const isDone = task => ['done', 'completed'].includes(String(task.data?.status || '').toLowerCase());
const statusTone = value => {
  const status = String(value || '').toLocaleLowerCase();
  if (/(done|complete|closed|закрыт|сдан|готов)/u.test(status)) return 'complete';
  if (/(doing|progress|процесс|в работе)/u.test(status)) return 'progress';
  if (/(block|overdue|просроч|заблок)/u.test(status)) return 'blocked';
  if (/(wait|ожида)/u.test(status)) return 'waiting';
  return 'default';
};

function TaskItem({task, onOpen, onComplete, pending}) {
  const complete = isDone(task);
  const due = task.data?.due_date || task.data?.scheduled_at?.slice(0, 10);
  return <div className={'study-item study-task'+(complete ? ' is-complete' : '')}>
    <button type="button" className="study-complete" aria-label={complete ? `Reopen ${task.title}` : `Complete ${task.title}`} disabled={pending} aria-busy={pending||undefined} onClick={() => onComplete?.(task)}>
      {complete ? <Check size={15} aria-hidden="true"/> : <Circle size={16} aria-hidden="true"/>}
    </button>
    <button type="button" className="study-item-title" onClick={() => onOpen?.('Task', task)}>{task.title}</button>
    {due && <time className="study-item-meta" dateTime={due}>{due}</time>}
    <span className={`study-status study-status-${statusTone(task.data?.status)}`}>{task.data?.status || 'todo'}</span>
  </div>;
}

function NoteItem({note, onOpen}) {
  return <button type="button" className="study-item study-note" onClick={() => onOpen?.('JournalEntry', note)}>
    <FileText size={16} aria-hidden="true"/>
    <span className="study-item-title">{note.title}</span>
    <span className="study-item-meta">{note.data?.date || 'Note'}</span>
  </button>;
}

export default function StudyAccordion({subjects = [], tasks = [], notes = [], onOpen, onEditSubject, onAdd, onComplete, pending = new Set(), partial = {}, onToggle, loading = new Set()}) {
  const [expanded, setExpanded] = useState(null);
  const groups=useMemo(()=>{const taskMap=new Map(),noteMap=new Map();for(const task of tasks){const id=task.data?.subject_id;if(id&&!isDone(task)&&task.data?.status!=='cancelled'){if(!taskMap.has(id))taskMap.set(id,[]);taskMap.get(id).push(task)}}for(const note of notes){const id=note.data?.subject_id;if(id){if(!noteMap.has(id))noteMap.set(id,[]);noteMap.get(id).push(note)}}return {taskMap,noteMap}},[tasks,notes]);
  const taskPartial = partial === true || Boolean(partial?.Task);
  const notePartial = partial === true || Boolean(partial?.JournalEntry);

  if (!subjects.length) return <div className="study-empty"><span>No subjects yet</span><button type="button" onClick={() => onAdd?.('CollectionRecord')}>Add subject</button></div>;

  return <div className="study-accordion">
    {subjects.map(subject => {
      const open = expanded === subject.id;
      const subjectTasks = groups.taskMap.get(subject.id)||[];
      const subjectNotes = groups.noteMap.get(subject.id)||[];
      const state = subject.data?.state || subject.data?.status || 'active';
      const openTasks = subjectTasks.filter(task => !isDone(task));
      return <section className={`study-subject${open ? ' is-expanded' : ''}`} key={subject.id}>
        <div className="study-subject-heading">
          <button type="button" className="study-subject-toggle" aria-expanded={open} aria-controls={`study-subject-${subject.id}`} onClick={() => {setExpanded(open ? null : subject.id);if(open)onToggle?.(subject,false);else {if(expanded){const previous=subjects.find(item=>item.id===expanded);if(previous)onToggle?.(previous,false)}onToggle?.(subject,true)}}}>
            <ChevronDown size={17} className="study-chevron" aria-hidden="true"/>
            <span className="study-subject-name">{subject.title}</span>
            <span className={`study-subject-state study-state-${statusTone(state)}`}>{state}</span>
            <span className="study-subject-count">{open?`${openTasks.length} open · ${subjectNotes.length} notes`:''}</span>
          </button>
          <button type="button" className="study-subject-edit" aria-label={`Edit subject ${subject.title}`} title="Edit subject" onClick={() => onEditSubject?.(subject)}><Pencil size={15} aria-hidden="true"/></button>
        </div>
        <div className="study-subject-content" id={`study-subject-${subject.id}`} hidden={!open}>{loading.has(subject.id)&&<p className="study-partial" role="status">Loading…</p>}
          <div className="study-content-heading"><h3><ListTodo size={16} aria-hidden="true"/>Tasks</h3><button type="button" aria-label={`Add task to ${subject.title}`} title="Add task" onClick={() => onAdd?.('Task', {data: {subject_id: subject.id}})}><Plus size={16} aria-hidden="true"/></button></div>
          {subjectTasks.length ? subjectTasks.map(task => <TaskItem key={task.id} task={task} onOpen={onOpen} onComplete={onComplete} pending={pending.has(task.id)}/>) : <p className="study-empty-line">No tasks</p>}
          {taskPartial && <p className="study-partial">Some tasks may not be shown.</p>}
          <div className="study-content-heading study-notes-heading"><h3><BookOpen size={16} aria-hidden="true"/>Notes</h3><button type="button" aria-label={`Add note to ${subject.title}`} title="Add note" onClick={() => onAdd?.('JournalEntry', {data: {subject_id: subject.id}})}><Plus size={16} aria-hidden="true"/></button></div>
          {subjectNotes.length ? subjectNotes.map(note => <NoteItem key={note.id} note={note} onOpen={onOpen}/>) : <p className="study-empty-line">No notes</p>}
          {notePartial && <p className="study-partial">Some notes may not be shown.</p>}
        </div>
      </section>;
    })}
  </div>;
}
