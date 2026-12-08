import axios, { AxiosAdapter, AxiosResponse } from 'axios';

const catalogTtl = 30 * 60 * 1000;

type CacheEntry = {
  revision: string;
  expiresAt: number;
  data: unknown[];
};

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Le catalogue reste utilisable si le stockage du navigateur est indisponible.
  }
}

function readEntry(key: string, revision: string): unknown[] | undefined {
  try {
    const raw = readStorage(key);
    if (!raw) return undefined;
    const entry: Partial<CacheEntry> = JSON.parse(raw);
    if (entry.revision === revision && typeof entry.expiresAt === 'number'
      && entry.expiresAt > Date.now() && Array.isArray(entry.data)) {
      return entry.data;
    }
  } catch {
    // Une entrée illisible est remplacée lors du prochain appel réseau.
  }
  return undefined;
}

function responseData(data: unknown): unknown[] | undefined {
  try {
    const value: unknown = typeof data === 'string' ? JSON.parse(data) : data;
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function catalogCache(apiBase: string, session = '') {
  const base = new URL(apiBase, window.location.href);
  const namespace = `mainecoorse:catalog:v1:${base.href}`;
  const revisionKey = `${namespace}:revision`;
  const versionKey = `${namespace}:server-version`;
  let invalidatedAt = 0;
  let observedVersion: string | undefined;
  const revision = () => {
    const version = observedVersion ?? readStorage(versionKey) ?? '';
    return `${session}:${version}:${Math.max(invalidatedAt, Number(readStorage(revisionKey)) || 0)}`;
  };
  const network = axios.getAdapter(axios.defaults.adapter);
  const pending = new Map<string, Promise<AxiosResponse<unknown>>>();
  const listeners = new Set<() => void>();

  const adapter: AxiosAdapter = async config => {
    const url = new URL(axios.getUri(config), window.location.href);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return network(config);

    const route = url.pathname.slice(base.pathname.length).split('/')[0];
    const catalog = route === 'articles' || route === 'recettes';
    if (config.method !== 'get') {
      const response = await network(config);
      if ((catalog || route === 'settings') && response.status >= 200 && response.status < 300) {
        invalidatedAt = Math.max(Date.now(), invalidatedAt + 1, (Number(readStorage(revisionKey)) || 0) + 1);
        writeStorage(revisionKey, String(invalidatedAt));
      }
      return response;
    }
    if (!catalog) return network(config);

    const version = revision();
    const key = `${namespace}:${url.pathname}${url.search}`;
    const cached = readEntry(key, version);
    if (cached) {
      return { config, data: cached, status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' } };
    }

    const pendingKey = `${version}:${key}`;
    let request = pending.get(pendingKey);
    if (!request) {
      // Une navigation peut annuler son attente sans interrompre une lecture partagée.
      request = network({ ...config, signal: undefined })
        .then(response => {
          const data = response.status === 200 ? responseData(response.data) : undefined;
          if (data && revision() === version) {
            const entry: CacheEntry = { revision: version, expiresAt: Date.now() + catalogTtl, data };
            writeStorage(key, JSON.stringify(entry));
          }
          return response;
        })
        .finally(() => pending.delete(pendingKey));
      pending.set(pendingKey, request);
    }

    return { ...await request, config };
  };

  function updateVersion(version: string): void {
    const previous = observedVersion ?? readStorage(versionKey) ?? '';
    observedVersion = version;
    if (previous !== version) {
      writeStorage(versionKey, version);
      for (const listener of listeners) listener();
    }
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  return { adapter, updateVersion, subscribe };
}
