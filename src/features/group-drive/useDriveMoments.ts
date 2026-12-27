import { useCallback, useEffect, useRef, useState } from 'react';

export type DriveOutcome = 'ended' | 'left' | 'cancelled' | 'closed';
type Moment = { roomId: string; kind: 'departure' | DriveOutcome };

// Presentation only. A resumed drive or a successful Start RPC alone is not
// a departure. Both the lobby and verified membership must be observed.
export function useDriveMoments(
  roomId: string | null, visible: boolean, waiting: boolean, verified: boolean,
) {
  const lobby = useRef<string | null>(null);
  const observed = useRef<string | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  useEffect(() => {
    if (!roomId || !visible) {
      lobby.current = null;
      observed.current = null;
      if (!visible) setMoment(null);
      return;
    }
    if (observed.current === roomId) return;
    if (lobby.current !== roomId) lobby.current = null;
    if (verified) {
      observed.current = roomId;
      if (lobby.current === roomId) setMoment({ roomId, kind: 'departure' });
      lobby.current = null;
    } else if (waiting) {
      lobby.current = roomId;
    }
  }, [roomId, visible, waiting, verified]);

  const finish = useCallback((id: string, kind: DriveOutcome) => {
    // A vanished row may mean access was revoked. Never infer completion.
    if (kind === 'closed' && observed.current !== id && lobby.current !== id) return;
    setMoment({ roomId: id, kind });
  }, []);

  const refineOutcome = useCallback((id: string, kind: Exclude<DriveOutcome, 'closed'>) => {
    setMoment(previous => previous?.kind === 'closed' && previous.roomId === id
      ? { roomId: id, kind } : previous);
  }, []);

  useEffect(() => {
    if (!moment) return;
    if (!visible || (moment.kind === 'departure' ? moment.roomId !== roomId : roomId !== null)) {
      setMoment(null);
      return;
    }
    const timer = setTimeout(() => setMoment(null), moment.kind === 'departure' ? 2400 : moment.kind === 'ended' ? 4600 : 3400);
    return () => clearTimeout(timer);
  }, [moment, roomId, visible]);

  return {
    completedId: visible && !roomId && moment?.kind === 'ended' ? moment.roomId : null,
    departing: Boolean(visible && verified && moment?.kind === 'departure' && moment.roomId === roomId),
    outcome: visible && !roomId && moment && moment.kind !== 'departure' ? moment.kind : null,
    finish,
    refineOutcome,
  };
}
