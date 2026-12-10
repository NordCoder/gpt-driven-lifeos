import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';

export function ProjectTree({ nodes, expanded, onToggle, entry, prefix, depth = 0 }) {
  return nodes.map((project) => {
    const children = project.children || [];
    const open = Boolean(expanded[project.id]);
    const id = prefix + '-project-' + project.id;
    return (
      <div className="project-tree-node" key={project.id}>
        <div
          className="sidebar-tree-heading project-tree-heading"
          style={{ paddingInlineStart: Math.min(depth, 5) * 12 }}
        >
          {children.length ? (
            <button
              type="button"
              className="sidebar-tree-toggle project-tree-toggle"
              aria-label={`${open ? 'Collapse' : 'Expand'} ${project.title}`}
              aria-expanded={open}
              aria-controls={id}
              onClick={() => onToggle(project.id, !open)}
            >
              <ChevronRight size={14} className={open ? 'is-expanded' : ''} />
            </button>
          ) : (
            <span className="sidebar-tree-spacer" aria-hidden="true" />
          )}
          {entry(project)}
        </div>
        {children.length > 0 && (
          <AnimatedDisclosure open={open} id={id}>
            <ProjectTree
              nodes={children}
              expanded={expanded}
              onToggle={onToggle}
              entry={entry}
              prefix={prefix}
              depth={depth + 1}
            />
          </AnimatedDisclosure>
        )}
      </div>
    );
  });
}
