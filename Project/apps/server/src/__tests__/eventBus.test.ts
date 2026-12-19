import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../shared/events.js';

describe('EventBus', () => {
  it('isolates listener errors so sibling listeners still run and onError is notified', async () => {
    const onError = vi.fn();
    const bus = new EventBus(onError);
    const secondListener = vi.fn();

    bus.on('review.saved', () => {
      throw new Error('listener boom');
    });
    bus.on('review.saved', secondListener);

    await bus.emit('review.saved', {
      gameId: 'g-1',
      userId: 'u-1',
      reviewId: 'r-1',
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toBe('review.saved');
    expect(secondListener).toHaveBeenCalledWith({
      gameId: 'g-1',
      userId: 'u-1',
      reviewId: 'r-1',
    });
  });

  it('supports unsubscribing listeners cleanly', async () => {
    const bus = new EventBus();
    const listener = vi.fn();
    const off = bus.on('game.deleted', listener);
    off();

    await bus.emit('game.deleted', { gameId: 'g-2', userId: 'u-2' });
    expect(listener).not.toHaveBeenCalled();
  });
});
