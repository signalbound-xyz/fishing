/**
 * Where the Trophy Rooms are kept: a key-value store with three operations, so that any durable store can stand
 * behind it. In production it is a Redis database reached over HTTPS (Upstash, which is what Vercel's storage
 * integration provides): no connection to hold, no driver to install, one request per operation. For development
 * and rehearsals it is a JSON file on this machine; in the tests it is a Map.
 *
 * What is kept (server/room.ts): one small record per room (ids of the saved fish, the design, published or not)
 * and, for five minutes each, the sign-in challenges that were handed out.
 */

export interface RoomStore {
  get(key: string): Promise<string | null>;
  /**
   * Writes `next` only if the key still holds `expected` (null: holds nothing), and says whether it did. This is
   * what keeps two devices from overwriting each other: the loser reads again and repeats its change.
   */
  swap(key: string, expected: string | null, next: string, ttlSeconds?: number): Promise<boolean>;
  /** Reads a key and removes it, in one step: a value handed out by this can never be handed out twice. */
  take(key: string): Promise<string | null>;
}

/** A store that lives as long as the process: the tests, and nothing else. */
export function memoryStore(now: () => number = Date.now): RoomStore & { size(): number } {
  const data = new Map<string, { value: string; until: number }>();
  const live = (key: string): string | null => {
    const e = data.get(key);
    if (!e) return null;
    if (e.until && e.until <= now()) {
      data.delete(key);
      return null;
    }
    return e.value;
  };
  return {
    async get(key) {
      return live(key);
    },
    async swap(key, expected, next, ttl) {
      if (live(key) !== expected) return false;
      data.set(key, { value: next, until: ttl ? now() + ttl * 1000 : 0 });
      return true;
    },
    async take(key) {
      const v = live(key);
      data.delete(key);
      return v;
    },
    size: () => data.size,
  };
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

// KEYS[1] the key; ARGV[1] "1" when a value is expected, ARGV[2] that value, ARGV[3] the new value, ARGV[4] ttl or "0"
const SWAP = `local cur = redis.call('GET', KEYS[1])
if ARGV[1] == '1' then
  if cur ~= ARGV[2] then return 0 end
elseif cur then
  return 0
end
if ARGV[4] ~= '0' then
  redis.call('SET', KEYS[1], ARGV[3], 'EX', tonumber(ARGV[4]))
else
  redis.call('SET', KEYS[1], ARGV[3])
end
return 1`;

/**
 * Redis over its REST interface (Upstash): every command is one POST of a JSON array, authorized by a bearer
 * token. A failed request throws, and the caller answers "try again": nothing is assumed about what is stored.
 */
export function upstashStore(url: string, token: string, fetcher: Fetch = fetch as unknown as Fetch): RoomStore {
  const base = url.replace(/\/+$/, '');
  const run = async (command: (string | number)[]): Promise<unknown> => {
    const res = await fetcher(base, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(command) });
    const body = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    if (!res.ok || !body || body.error) throw new Error(`the room store refused a command (${res.status})`);
    return body.result ?? null;
  };
  const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  return {
    get: async (key) => text(await run(['GET', key])),
    swap: async (key, expected, next, ttl) => (await run(['EVAL', SWAP, 1, key, expected === null ? '0' : '1', expected ?? '', next, String(ttl ?? 0)])) === 1,
    take: async (key) => text(await run(['GETDEL', key])),
  };
}

interface Files {
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  mkdir(path: string, opts: { recursive: true }): Promise<unknown>;
}

/**
 * One JSON file on this machine, for `pnpm api:dev` and for rehearsals: one process, one writer. Never for a
 * deployed function, whose disk is neither shared nor kept.
 */
export function fileStore(path: string, files: Files, now: () => number = Date.now): RoomStore {
  type Entry = { value: string; until: number };
  let queue: Promise<unknown> = Promise.resolve();
  /** One change at a time: read, change, write. */
  const locked = <T>(job: (data: Record<string, Entry>) => Promise<T> | T, write: boolean): Promise<T> => {
    const run = queue.then(async () => {
      let data: Record<string, Entry> = {};
      try {
        data = JSON.parse(await files.readFile(path, 'utf8')) as Record<string, Entry>;
      } catch {
        // no file yet
      }
      for (const [k, e] of Object.entries(data)) if (e.until && e.until <= now()) delete data[k];
      const out = await job(data);
      if (write) {
        const dir = path.slice(0, Math.max(0, path.lastIndexOf('/')));
        if (dir) await files.mkdir(dir, { recursive: true });
        await files.writeFile(`${path}.tmp`, JSON.stringify(data, null, 1));
        await files.rename(`${path}.tmp`, path);
      }
      return out;
    });
    queue = run.catch(() => undefined);
    return run;
  };
  return {
    get: (key) => locked((d) => d[key]?.value ?? null, false),
    swap: (key, expected, next, ttl) =>
      locked((d) => {
        if ((d[key]?.value ?? null) !== expected) return false;
        d[key] = { value: next, until: ttl ? now() + ttl * 1000 : 0 };
        return true;
      }, true),
    take: (key) =>
      locked((d) => {
        const v = d[key]?.value ?? null;
        delete d[key];
        return v;
      }, true),
  };
}
