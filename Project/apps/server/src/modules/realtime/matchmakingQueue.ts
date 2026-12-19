import type { TimeControlKey } from '@chess/contracts';
import { participantKey, type ParticipantIdentity } from './guestAuth.js';
import type { RealtimeSocketLike } from './matchRepository.js';

export interface QueueEntry {
  participant: ParticipantIdentity;
  key: string;
  elo: number;
  socket: RealtimeSocketLike;
  joinedAt: number;
}

export class MatchmakingQueue {
  private readonly queues = new Map<TimeControlKey, QueueEntry[]>();

  enqueueOrMatch(
    timeControlKey: TimeControlKey,
    entry: Omit<QueueEntry, 'joinedAt'>,
  ): { matched: true; opponent: QueueEntry } | { matched: false; queueSize: number } {
    const queue = (this.queues.get(timeControlKey) ?? []).filter(
      (item) => item.socket.readyState === 1,
    );

    let opponentIdx = -1;
    let bestEloDiff = Number.POSITIVE_INFINITY;
    for (let i = 0; i < queue.length; i += 1) {
      const candidate = queue[i]!;
      if (candidate.key === entry.key) {
        continue;
      }
      const diff = Math.abs(candidate.elo - entry.elo);
      if (diff < bestEloDiff) {
        bestEloDiff = diff;
        opponentIdx = i;
      }
    }

    if (opponentIdx === -1) {
      queue.push({ ...entry, joinedAt: Date.now() });
      this.queues.set(timeControlKey, queue);
      return { matched: false, queueSize: queue.length };
    }

    const [opponent] = queue.splice(opponentIdx, 1);
    this.queues.set(timeControlKey, queue);
    return { matched: true, opponent: opponent! };
  }

  remove(socket: RealtimeSocketLike, participant?: ParticipantIdentity): void {
    const key = participant ? participantKey(participant) : null;
    for (const [tcKey, entries] of this.queues.entries()) {
      const filtered = entries.filter(
        (entry) => entry.socket !== socket && (key ? entry.key !== key : true),
      );
      this.queues.set(tcKey, filtered);
    }
  }

  clear(): void {
    this.queues.clear();
  }
}
