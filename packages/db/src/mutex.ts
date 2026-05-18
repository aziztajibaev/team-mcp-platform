/** Minimal async mutex: one holder at a time; FIFO waiters. */
export class Mutex {
  private locked = false;
  private readonly waiters: Array<() => void> = [];

  acquire(): Promise<() => void> {
    return new Promise(resolveRelease => {
      const attempt = (): void => {
        if (!this.locked) {
          this.locked = true;
          resolveRelease(() => {
            this.locked = false;
            const next = this.waiters.shift();
            if (next) {
              next();
            }
          });
        } else {
          this.waiters.push(attempt);
        }
      };
      attempt();
    });
  }
}
