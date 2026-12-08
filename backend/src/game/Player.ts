import { randomUUID } from 'crypto';

export class Player {
  readonly id = randomUUID();
  /** Secret for this browser only; needed to take the seat back after a reconnect. */
  readonly token = randomUUID();
  socketId: string | null;
  isConnected = true;
  score = 0;

  constructor(
    socketId: string,
    public name: string,
    public color: string,
    public avatar: string
  ) {
    this.socketId = socketId;
  }

  reconnect(socketId: string): void {
    this.socketId = socketId;
    this.isConnected = true;
  }

  disconnect(): void {
    this.isConnected = false;
    this.socketId = null;
  }
}
