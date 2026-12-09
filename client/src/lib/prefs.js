// Small wrappers around localStorage. Every access is wrapped in try/catch
// because storage can be blocked (private mode, strict browser settings).

function read(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

// ---- Who am I? (no login yet; Cognito would replace this) ----
export const getActor = () => read('ttt.actor', '');
export const setActor = (name) => write('ttt.actor', name.trim().slice(0, 100));

// ---- Theme: 'light' | 'dark' | 'system' ----
export const getThemePref = () => read('ttt.theme', 'system');

export function applyTheme(pref) {
  write('ttt.theme', pref);
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f131c' : '#4f46e5');
}
