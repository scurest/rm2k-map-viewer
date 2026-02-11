class Cache {
  constructor(loader) {
    this.loader = loader;
    this.generation = 0;
    this.store = new Map();
  }

  /**
   * Get a value from the cache. Must have been loaded beforehand.
   * Access updates the entry's generation.
   */
  get(key) {
    const entry = this.store.get(key);

    if (entry) {
        entry.lastAccessGen = this.generation;
        return entry.value;
    }

    return null;
  }

  /**
   * Loads a value into the cache.
   */
  async load(key) {
    const entry = this.store.get(key);

    if (entry) {
        entry.lastAccessGen = this.generation;
        return entry.value;
    }

    const value = await this.loader(key);
    this.store.set(key, {
        lastAccessGen: this.generation,
        value: value,
    });
    return value;
  }

  /**
   * Increment the global generation counter.
   */
  incrementGeneration() {
    this.generation += 1;
  }

  /**
   * Remove all entries except those accessed in the last `n` generations.
   */
  prune(n) {
    if (n <= 0) {
      this.store.clear();
      return;
    }

    const minGeneration = this.generation - n + 1;

    for (const [key, entry] of this.store) {
      if (entry.lastAccessGen < minGeneration) {
        this.store.delete(key);
      }
    }
  }

  clear() {
    this.store.clear();
  }
}

export default Cache;
