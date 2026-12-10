import { useCallback, useEffect, useState } from 'react';

// Board filters, the current view and the open task live in the URL
// (?view=board&project=2&q=lambda&status=todo&task=12), so any view can be bookmarked or shared.
const DEFAULTS = { view: 'board', project: '', q: '', status: 'all', assignee: '', priority: '', label: '', overdue: '', task: '' };

function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const state = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (params.has(key)) state[key] = params.get(key);
  }
  return state;
}

function writeUrl(state) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) {
    if (value && value !== DEFAULTS[key]) params.set(key, value);
  }
  const qs = params.toString();
  const url = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  if (url !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, '', url);
  }
}

export function useUrlState() {
  const [state, setState] = useState(readUrl);

  useEffect(() => writeUrl(state), [state]);

  useEffect(() => {
    const onPop = () => setState(readUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // update({ q: 'x' }) merges; update(prev => ...) also works
  const update = useCallback((patch) => {
    setState((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }, []);

  const clearFilters = useCallback(() => {
    setState((prev) => ({ ...DEFAULTS, view: prev.view, project: prev.project, task: prev.task }));
  }, []);

  return [state, update, clearFilters];
}
