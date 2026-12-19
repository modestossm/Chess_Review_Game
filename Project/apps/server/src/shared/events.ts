export interface ServerEventMap {
  'game.deleted': { gameId: string; userId: string };
  'review.saved': { gameId: string; userId: string; reviewId: string };
}

export type ServerEventName = keyof ServerEventMap;
export type EventHandler<K extends ServerEventName> = (
  payload: ServerEventMap[K],
) => void | Promise<void>;

export type EventBusErrorHandler = (event: ServerEventName, error: unknown) => void;

export class EventBus {
  private readonly handlers = new Map<ServerEventName, Set<EventHandler<ServerEventName>>>();

  constructor(private readonly onError?: EventBusErrorHandler) {}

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

  /**
   * Emits an event to all registered listeners with per-listener error isolation
   * so one failing subscriber cannot block sibling listeners or abort the publisher.
   */
  async emit<K extends ServerEventName>(event: K, payload: ServerEventMap[K]): Promise<void> {
    const set = this.handlers.get(event);
    if (!set || set.size === 0) {
      return;
    }
    for (const handler of [...set]) {
      try {
        await handler(payload);
      } catch (err) {
        this.onError?.(event, err);
      }
    }
  }
}
