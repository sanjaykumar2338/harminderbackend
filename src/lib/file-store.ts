import fs from 'node:fs/promises';
import path from 'node:path';

export class JsonFileStore<T> {
  private cache: T | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly createDefaultValue: () => T
  ) {}

  async read(): Promise<T> {
    const value = await this.load();
    return structuredClone(value);
  }

  async update<R>(mutator: (draft: T) => Promise<R> | R): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      this.queue = this.queue
        .then(async () => {
          const current = await this.load();
          const draft = structuredClone(current);
          const result = await mutator(draft);
          await this.persist(draft);
          resolve(result);
        })
        .catch(reject);
    });
  }

  private async load(): Promise<T> {
    if (this.cache) return this.cache;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });

    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.cache = JSON.parse(raw) as T;
      return this.cache;
    } catch (error) {
      const typed = error as NodeJS.ErrnoException;
      if (typed.code !== 'ENOENT') throw error;
      const value = this.createDefaultValue();
      await this.persist(value);
      return value;
    }
  }

  private async persist(value: T) {
    this.cache = value;
    await fs.writeFile(this.filePath, JSON.stringify(value, null, 2), 'utf8');
  }
}
