/** Ignore late successes/errors after a refresh, identity change, or unmount. */
export class LatestRequest {
  private generation = 0;

  invalidate() {
    this.generation += 1;
  }

  async run<T>(load: () => Promise<T>, success: (data: T) => void, failure: (error: unknown) => void) {
    const generation = ++this.generation;
    try {
      const data = await load();
      if (generation === this.generation) success(data);
    } catch (error) {
      if (generation === this.generation) failure(error);
    }
  }
}
