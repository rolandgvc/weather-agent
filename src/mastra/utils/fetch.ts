type FetchRetryOptions = {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  retryStatusCodes?: number[];
};

const defaultRetryStatusCodes = [429, 500, 502, 503, 504];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchWithRetry(
  url: string,
  init?: RequestInit,
  options: FetchRetryOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 8000,
    retries = 2,
    retryDelayMs = 500,
    retryStatusCodes = defaultRetryStatusCodes,
  } = options;

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (response.ok) {
        return response;
      }

      if (!retryStatusCodes.includes(response.status) || attempt === retries) {
        throw new Error(`Request failed with status ${response.status} ${response.statusText}`);
      }
    } catch (error) {
      lastError = error as Error;
      if (attempt === retries) {
        break;
      }
    } finally {
      clearTimeout(timeout);
    }

    await sleep(retryDelayMs * (attempt + 1));
  }

  if (lastError) {
    throw lastError;
  }

  throw new Error('Request failed after retries');
}
