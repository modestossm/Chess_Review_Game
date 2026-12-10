export interface ServerEventMap {
  'game.deleted': { gameId: string; userId: string };
  'review.saved': { gameId: string; userId: string; reviewId: string };
  'user.registered': { userId: string; email: string };
  'match.finished': {
    matchId: string;
    kind: 'private' | 'ranked';
    category: 'bullet' | 'blitz' | 'rapid' | 'casual';
    timeControlKey: string;
    whiteUserId: string | null;
    blackUserId: string | null;
    whiteName: string;
    blackName: string;
    result: '1-0' | '0-1' | '1/2-1/2';
    terminationReason: string;
    pgn: string;
    startingFen: string;
    finalFen: string;
    playedAt: string;
  };
}

export type ServerEventName = keyof ServerEventMap;
export type EventHandler<K extends ServerEventName> = (
  payload: ServerEventMap[K],
) => void | Promise<void>;

export class EventBus {
  private readonly handlers = new Map<ServerEventName, Set<EventHandler<ServerEventName>>>();

  on<K extends ServerEventName>(event: K, handler: EventHandler<K>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    const typedHandler = handler as EventHandler<ServerEventName>;
    set.add(typedHandler);
    return () => {
      set?.delete(typedHandler);
    };
  }

  async emit<K extends ServerEventName>(event: K, payload: ServerEventMap[K]): Promise<void> {
    const set = this.handlers.get(event);
    if (!set || set.size === 0) {
      return;
    }
    for (const handler of set) {
      await handler(payload);
    }
  }
}
