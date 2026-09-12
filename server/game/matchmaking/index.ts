export interface QueuedPlayer {
  playerId: string;
  name: string;
  enqueuedAt: number;
  rating?: number;
}

/**
 * Placeholder / foundation for future online matchmaking queue.
 */
export class MatchmakingQueue {
  private queue: QueuedPlayer[] = [];

  enqueue(player: QueuedPlayer): void {
    if (!this.queue.some((p) => p.playerId === player.playerId)) {
      this.queue.push(player);
    }
  }

  dequeue(playerId: string): void {
    this.queue = this.queue.filter((p) => p.playerId !== playerId);
  }

  findMatch(groupSize = 4): QueuedPlayer[] | null {
    if (this.queue.length >= groupSize) {
      return this.queue.splice(0, groupSize);
    }
    return null;
  }

  size(): number {
    return this.queue.length;
  }
}
