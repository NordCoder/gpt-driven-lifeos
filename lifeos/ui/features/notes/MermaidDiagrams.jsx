import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { diagramSources } from './diagram-sources.mjs';
import styles from './NotesWorkspace.module.css';

function Diagram({ source, number }) {
  const [requestId, setRequestId] = useState(null);
  const [result, setResult] = useState(null);
  const frame = useRef(null);
  useLayoutEffect(() => {
    if (!requestId) return;
    function receive(event) {
      const data = event.data;
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== 'null' ||
        data?.id !== requestId
      )
        return;
      if (data.type === 'lifeos-diagram-ready') {
        event.source.postMessage({ type: 'lifeos-diagram-render', id: requestId, source }, '*');
        return;
      }
      if (data.type !== 'lifeos-diagram-result') return;
      setResult({
        ok: data.ok === true,
        height: Math.max(100, Math.min(640, Number(data.height) || 200)),
      });
    }
    const timeout = setTimeout(() => setResult((old) => old || { ok: false, height: 100 }), 15000);
    window.addEventListener('message', receive);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, [requestId, source]);
  return (
    <details className={styles.diagram}>
      <summary>Mermaid diagram {number}</summary>
      {!requestId && (
        <button
          type="button"
          className="ghost-button"
          disabled={source.length > 6000}
          onClick={() => setRequestId(crypto.randomUUID())}
        >
          Render diagram
        </button>
      )}
      {source.length > 6000 && <p>Diagram exceeds the 6,000-character render limit.</p>}
      {requestId && (
        <>
          {!result && <p role="status">Rendering diagram…</p>}
          {result?.ok === false && <p role="alert">Diagram could not be rendered.</p>}
          <iframe
            data-diagram-result={result ? (result.ok ? 'ready' : 'error') : 'pending'}
            ref={frame}
            title={'Mermaid diagram ' + number}
            sandbox="allow-scripts"
            src="/lifeos/diagram-renderer"
            referrerPolicy="no-referrer"
            height={result?.height || 200}
            onLoad={() => {
              frame.current?.contentWindow?.postMessage(
                { type: 'lifeos-diagram-probe', id: requestId },
                '*',
              );
            }}
          />
        </>
      )}
    </details>
  );
}

export function MermaidDiagrams({ source }) {
  const diagrams = useMemo(() => diagramSources(source), [source]);
  if (!diagrams.length) return null;
  return (
    <section aria-label="Mermaid diagrams">
      {diagrams.map((diagram, index) => (
        <Diagram key={index + ':' + diagram} source={diagram} number={index + 1} />
      ))}
    </section>
  );
}
