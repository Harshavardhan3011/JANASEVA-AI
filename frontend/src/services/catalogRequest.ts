import { isAxiosError, isCancel } from 'axios';
import { api } from './api';

const attempts = 3;
class StartingResponse extends Error {}

function retryable(error: unknown) {
  if (error instanceof StartingResponse) return true;
  if (!isAxiosError(error) || isCancel(error)) return false;
  return error.response
    ? [408, 502, 503, 504].includes(error.response.status)
    : ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code || '');
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(new DOMException('Catalog request cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

// Explicitly opt in only public catalog GETs. Never replay saves, auth or sync actions.
export async function readCatalog<T>(
  path: string,
  options: { signal: AbortSignal; params?: Record<string, string>; onRetry?: (attempt: number, total: number) => void },
): Promise<T> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    options.signal.throwIfAborted();
    try {
      const response = await api.get<{ data: T }>(path, {
        params: options.params, signal: options.signal, timeout: 45000,
      });
      // A waking host can return an HTML loading page rather than the JSON API.
      if (typeof response.data === 'string' && /^\s*(?:<!doctype html|<html)/i.test(response.data)) {
        throw new StartingResponse('The catalog server is starting.');
      }
      if (!response.data || typeof response.data !== 'object' || !('data' in response.data)) {
        throw new Error('Invalid catalog response');
      }
      return response.data.data;
    } catch (error) {
      if (options.signal.aborted || attempt === attempts || !retryable(error)) throw error;
      options.onRetry?.(attempt + 1, attempts);
      await pause(attempt * 1000, options.signal);
    }
  }
  throw new Error('Catalog unavailable');
}
