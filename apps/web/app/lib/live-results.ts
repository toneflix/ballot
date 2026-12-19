import type { Schemas } from '@ballot/api-client';
import { useEffect, useRef, useState } from 'react';
import { API_BASE } from './api';

export interface LiveState {
  ballotCount: number;
  tallies: Schemas['TallyRow'][] | null;
  latestSequence: number | null;
  closed: boolean;
  connected: boolean;
}

interface LiveMessage {
  ballot_count: number;
  tallies: Schemas['TallyRow'][] | null;
  latest_sequence: number | null;
  closed: boolean;
}

/**
 * Follows the election's live feed while voting is open, reconnecting with a growing delay.
 * `initial` must be memoised; the feed stops and `onClosed` runs once the box is sealed.
 */
export function useLiveResults(
  electionId: string,
  initial: LiveState,
  enabled: boolean,
  onClosed: () => void,
): LiveState {
  const [state, setState] = useState(initial);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;

  useEffect(() => setState(initial), [initial]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const connect = () => {
      const url = new URL(`${API_BASE}/public/elections/${electionId}/live`, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url);

      socket.onopen = () => {
        attempts = 0;
        setState((current) => ({ ...current, connected: true }));
      };
      socket.onmessage = (event) => {
        let message: LiveMessage;

        try {
          message = JSON.parse(String(event.data)) as LiveMessage;
        } catch {
          return;
        }

        if (message.closed) {
          stopped = true;
          closedRef.current();
        }

        setState({
          ballotCount: message.ballot_count,
          tallies: message.tallies,
          latestSequence: message.latest_sequence,
          closed: message.closed,
          connected: true,
        });
      };
      socket.onclose = () => {
        setState((current) => ({ ...current, connected: false }));
        if (!stopped) {
          attempts++;
          retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts));
        }
      };
    };

    connect();

    return () => {
      stopped = true;
      clearTimeout(retry);

      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.close();
      }
    };
  }, [electionId, enabled]);

  return state;
}
