/**
 * Centralized API Client for ReleaseGuard AI
 * Supports custom per-request timeout:
 * - Default: 10s for ordinary checkout/analytics requests
 * - Extended: 45s for deep AI evaluations
 */

const API_BASE = '/api/v1';

export async function apiRequest(endpoint, options = {}) {
  const url = endpoint.startsWith('/') ? `${API_BASE}${endpoint}` : `${API_BASE}/${endpoint}`;
  const defaultHeaders = {
    'Accept': 'application/json'
  };

  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    defaultHeaders['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }

  const timeoutMs = options.timeoutMs || 10000; // default 10s

  const config = {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options.headers
    }
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    config.signal = controller.signal;

    const response = await fetch(url, config);
    clearTimeout(timeout);

    const rawText = await response.text();
    let data = null;

    if (rawText && rawText.trim().length > 0) {
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error(`Invalid JSON received from server (${response.status} ${response.statusText}): ${rawText.substring(0, 100)}`);
      }
    } else {
      data = { success: response.ok, status: response.status };
    }

    if (!response.ok) {
      const errorMsg = (data && (data.error || data.message)) || `Server returned HTTP ${response.status}`;
      throw new Error(errorMsg);
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Request timed out (${timeoutMs / 1000}s limit exceeded). Please verify backend connectivity.`);
    }
    console.error(`[API Client Error] ${options.method || 'GET'} ${url}:`, err.message);
    throw err;
  }
}
