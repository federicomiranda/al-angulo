/**
 * Keeps things that are dear to build. Whoever takes one gives it back when
 * done, and only what nobody holds, starting with the oldest, is thrown away.
 */
export class Shelf<T> {
  private readonly items = new Map<string, { value: T; used: number }>();

  constructor(
    private readonly room: number,
    private readonly drop: (value: T) => void,
  ) {}

  take(key: string, make: () => T): T {
    const it = this.items.get(key) ?? { value: make(), used: 0 };
    // The last one taken goes to the end of the line.
    this.items.delete(key);
    this.items.set(key, it);
    it.used++;
    return it.value;
  }

  giveBack(key: string): void {
    const it = this.items.get(key);
    if (it) it.used--;
    for (const [k, i] of this.items) {
      if (this.items.size <= this.room) return;
      if (i.used > 0) continue;
      this.items.delete(k);
      this.drop(i.value);
    }
  }

  get size(): number {
    return this.items.size;
  }
}
