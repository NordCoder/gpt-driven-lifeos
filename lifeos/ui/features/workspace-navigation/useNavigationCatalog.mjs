import { useEffect, useMemo, useState } from 'react';
import { readAll } from '../../shared/api/pagination.mjs';
import { buildNavigationCatalog } from './catalog.mjs';
import { createCatalogLoader } from './catalog-loader.mjs';

export function useNavigationCatalog(active, selectedProject = null, read = readAll) {
  const [records, setRecords] = useState({});
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [loader] = useState(() =>
    createCatalogLoader({
      read,
      onSuccess: (snapshot) => {
        setRecords(snapshot.records);
        setPartial(snapshot.partial);
        setError(snapshot.failed.length > 0);
        setReady(true);
      },
      onError: () => setError(true),
    }),
  );
  useEffect(() => {
    const onFocus = () => void loader.refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      loader.invalidate();
      window.removeEventListener('focus', onFocus);
    };
  }, [loader]);
  useEffect(() => {
    if (selectedProject && active === 'project:' + selectedProject.id) {
      void loader.ensureProject(selectedProject);
    } else {
      void loader.ensure();
    }
  }, [active, selectedProject, loader]);
  const tree = useMemo(() => buildNavigationCatalog(records), [records]);
  return { records, tree, partial, error, ready, refresh: loader.refresh };
}
