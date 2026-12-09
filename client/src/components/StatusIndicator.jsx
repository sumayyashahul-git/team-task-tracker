import { useEffect, useState } from 'react';
import { api } from '../api';

// Calls the API's database health check on load and every 60 seconds, and
// shows whether live updates are connected, so anyone using the app can see
// the whole stack is up.
export default function StatusIndicator({ live }) {
  const [health, setHealth] = useState({ status: 'checking' });

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const data = await api.getHealth();
        if (!cancelled) setHealth({ status: 'ok', ...data, checkedAt: new Date() });
      } catch {
        if (!cancelled) setHealth({ status: 'down', checkedAt: new Date() });
      }
    }

    check();
    const timer = setInterval(check, 60000);

    // Cleanup when the component is removed (like ngOnDestroy):
    // stop the timer and ignore any request still in flight.
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const label =
    health.status === 'checking' ? 'Checking status' : health.status === 'down' ? 'Service degraded' : live === 'live' ? 'Live' : 'Operational';

  const title = [
    health.status === 'ok' ? `API and database OK (${health.latencyMs} ms)` : health.status === 'down' ? 'API or database unreachable' : '',
    health.version ? `Version ${String(health.version).slice(0, 7)}` : '',
    `Live updates: ${live}`,
    health.checkedAt ? `Checked ${health.checkedAt.toLocaleTimeString()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <span className={`status status-${health.status} ${live === 'live' && health.status === 'ok' ? 'status-live' : ''}`} title={title}>
      <span className="status-dot" />
      <span className="status-label">{label}</span>
    </span>
  );
}
