import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Subscribes to the API's Server-Sent Events stream (/api/events).
// The browser's EventSource reconnects by itself after a drop.
// Returns 'connecting' | 'live' | 'offline'.
export function useLiveEvents(onEvent) {
  const supported = typeof EventSource !== 'undefined';
  const [status, setStatus] = useState(supported ? 'connecting' : 'offline');
  const handler = useRef(onEvent);
  useLayoutEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    if (!supported) return undefined;
    const source = new EventSource('/api/events');
    source.addEventListener('ready', () => setStatus('live'));
    source.addEventListener('task', (e) => {
      try {
        handler.current(JSON.parse(e.data));
      } catch {
        /* ignore */
      }
    });
    source.onerror = () => setStatus(source.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
    return () => source.close();
  }, [supported]);

  return status;
}
