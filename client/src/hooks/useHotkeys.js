import { useEffect, useLayoutEffect, useRef } from 'react';

const isTyping = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

// useHotkeys({ 'mod+k': fn, n: fn, '/': fn, '?': fn })
// Single-key shortcuts are ignored while the user is typing in a field.
export function useHotkeys(bindings) {
  const ref = useRef(bindings);
  // Always call the latest handlers without re-subscribing on every render.
  useLayoutEffect(() => {
    ref.current = bindings;
  });

  useEffect(() => {
    function onKeyDown(e) {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && ref.current[`mod+${key}`]) {
        e.preventDefault();
        ref.current[`mod+${key}`](e);
        return;
      }
      if (mod || e.altKey || isTyping(document.activeElement)) return;
      const fn = ref.current[e.key] || ref.current[key];
      if (fn) {
        e.preventDefault();
        fn(e);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
