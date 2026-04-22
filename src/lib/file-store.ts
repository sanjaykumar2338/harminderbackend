import fs from 'node:fs/promises';
import path from 'node:path';

type PlainObject = Record<string, unknown>;

const isPlainObject = (value: unknown): value is PlainObject => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const normalizeStoredValue = <T>(value: unknown, defaults: T): { value: T; changed: boolean } => {
  if (Array.isArray(defaults)) {
    if (Array.isArray(value)) {
      return { value: value as T, changed: false };
    }
    return { value: structuredClone(defaults), changed: true };
  }

  if (isPlainObject(defaults)) {
    if (!isPlainObject(value)) {
      return { value: structuredClone(defaults), changed: true };
    }

    const source = value as PlainObject;
    const result: PlainObject = { ...source };
    let changed = false;

    Object.entries(defaults).forEach(([key, defaultValue]) => {
      const normalizedEntry = normalizeStoredValue(source[key], defaultValue);
      if (!(key in source) || normalizedEntry.changed) {
        changed = true;
      }
      result[key] = normalizedEntry.value;
    });

    return { value: result as T, changed };
  }

  if (value === undefined) {
    return { value: defaults, changed: true };
  }

  return { value: value as T, changed: false };
};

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
      const parsed = JSON.parse(raw) as unknown;
      const normalized = normalizeStoredValue(parsed, this.createDefaultValue());
      if (normalized.changed) {
        await this.persist(normalized.value);
        return this.cache as T;
      }
      this.cache = normalized.value;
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
