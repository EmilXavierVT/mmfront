export const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || '/api';

const TOKEN_STORAGE_KEY = 'mm_api_token';
const USER_STORAGE_KEY = 'mm_api_user';
const LOGIN_PATHS = ['/auth/login/', '/auth/login'];
const SIGNED_OUT_STORAGE_KEY = 'mm_session_signed_out';
const AUTH_SESSION_EVENT = 'mm-auth-session-changed';
let accessToken = null;
let refreshPromise = null;
let sessionGeneration = 0;

function withSessionLock(action) {
  return globalThis.navigator?.locks?.request
    ? navigator.locks.request('mm-auth-session', action)
    : action();
}

function notifySessionChanged() {
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

export function subscribeToAuthChanges(listener) {
  let knownUserId = getStoredUser()?.id;
  const onSessionChanged = () => {
    const user = getStoredUser();
    knownUserId = user?.id;
    listener(user);
  };
  const onStorage = (event) => {
    if (event.key === SIGNED_OUT_STORAGE_KEY || event.key === USER_STORAGE_KEY || event.key === null) {
      // Profile/role updates from a neighbouring tab do not interrupt a renewal for the same account.
      if (event.key !== USER_STORAGE_KEY || knownUserId !== getStoredUser()?.id) {
        sessionGeneration += 1;
        accessToken = null;
      }
      onSessionChanged();
    }
  };
  window.addEventListener(AUTH_SESSION_EVENT, onSessionChanged);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(AUTH_SESSION_EVENT, onSessionChanged);
    window.removeEventListener('storage', onStorage);
  };
}

function tokenIsFresh(token, bufferSeconds = 30) {
  const claims = decodeJwtPayload(token);
  return typeof claims?.exp === 'number' && claims.exp * 1000 > Date.now() + bufferSeconds * 1000;
}

class ApiError extends Error {
  constructor(message, response, data) {
    super(message);
    this.name = 'ApiError';
    this.status = response?.status;
    this.data = data;
  }
}

function decodeJwtPayload(token) {
  if (!token) return null;

  try {
    const [, payload] = token.split('.');
    if (!payload) return null;

    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), '=');

    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function extractAuthToken(data) {
  if (!data) return null;

  if (typeof data === 'string') {
    return data.replace(/^Bearer\s+/i, '').trim() || null;
  }

  const token = data.token
    || data.accessToken
    || data.access_token
    || data.jwt
    || data.jwtToken
    || data.bearerToken
    || data.authToken
    || data.data?.token
    || data.data?.accessToken
    || data.data?.access_token
    || data.data?.jwt
    || data.user?.token
    || data.user?.accessToken
    || data.userDTO?.token
    || data.userDTO?.accessToken
    || null;

  return typeof token === 'string' ? token.replace(/^Bearer\s+/i, '').trim() || null : null;
}

function pickId(data, claims) {
  return data?.id
    ?? data?.userId
    ?? data?.user?.id
    ?? data?.user?.userId
    ?? claims?.id
    ?? claims?.userId
    ?? claims?.user_id
    ?? (Number.isFinite(Number(claims?.sub)) ? Number(claims.sub) : null);
}

function pickTenantId(data, claims) {
  return data?.tenantId
    ?? data?.tenantDTO?.id
    ?? data?.tenant?.id
    ?? data?.user?.tenantId
    ?? data?.user?.tenantDTO?.id
    ?? data?.user?.tenant?.id
    ?? claims?.tenantId
    ?? claims?.tenant_id
    ?? claims?.tenant?.id
    ?? null;
}

function normalizeRoles(value) {
  if (Array.isArray(value)) {
    return value.flatMap(role => normalizeRoles(role)).filter(Boolean);
  }

  if (typeof value === 'object') {
    return normalizeRoles(
      value?.name
      ?? value?.role
      ?? value?.authority
      ?? value?.roles,
    );
  }

  if (!value) return [];

  return String(value)
    .split(',')
    .map(item => item.trim().replace(/^ROLE_/i, '').toUpperCase())
    .filter(Boolean);
}

function dedupeRoles(roles) {
  return Array.from(new Set(roles.filter(Boolean)));
}

function getPrimaryRole(roles) {
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (roles.includes('CLEANING_MANAGER')) return 'CLEANING_MANAGER';
  if (roles.includes('CLEANING_STAFF')) return 'CLEANING_STAFF';
  if (roles.includes('EMPLOYEE')) return 'EMPLOYEE';
  if (roles.includes('CLEANING_CLIENT')) return 'CLEANING_CLIENT';
  return roles[0] || '';
}

function pickRoles(data, claims) {
  return dedupeRoles(normalizeRoles([
    data?.role,
    data?.user?.role,
    data?.roles,
    data?.user?.roles,
    claims?.role,
    claims?.roles,
    claims?.authorities,
    claims?.authority,
  ]));
}

function pickRole(data, claims) {
  return getPrimaryRole(pickRoles(data, claims));
}

function normalizeCredentials(credentials, key = 'email') {
  return {
    [key]: String(credentials?.email || credentials?.username || '').trim(),
    password: credentials?.password || '',
  };
}

function buildLoginPayloads(credentials) {
  const loginValue = String(credentials?.email || credentials?.username || '').trim();
  const preferredKeys = loginValue.includes('@')
    ? ['email', 'username', 'userName', 'name']
    : ['username', 'userName', 'name', 'email'];

  return preferredKeys.map(key => normalizeCredentials(credentials, key));
}

function buildUserSession(data, credentials = {}) {
  const claims = decodeJwtPayload(extractAuthToken(data));
  const email = credentials.email
    || credentials.username
    || data?.email
    || data?.username
    || data?.user?.email
    || data?.user?.username
    || claims?.email
    || (String(claims?.sub || '').includes('@') ? claims.sub : '');

  return {
    email,
    id: pickId(data, claims),
    tenantId: pickTenantId(data, claims),
    roles: pickRoles(data, claims),
    role: pickRole(data, claims),
  };
}

async function parseJsonResponse(response) {
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message = data?.title || data?.msg || data?.message || data || 'Request failed';
    throw new ApiError(message, response, data);
  }

  return data;
}

async function fetchJson(path, options = {}) {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    return parseJsonResponse(response);
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error('Could not reach the API. Check your connection and try again.', { cause: err });
    }

    throw err;
  }
}

function storeAuthSession(data, credentials) {
  const token = extractAuthToken(data);

  if (token) {
    accessToken = token;
  }
  // Keep the access credential in memory; the HttpOnly cookie restores it after a browser restart.
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(SIGNED_OUT_STORAGE_KEY);

  const user = buildUserSession(data, credentials);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  notifySessionChanged();

  return user;
}

export function setStoredUser(user) {
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function getStoredUser() {
  if (localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) return null;
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;

  try {
    const storedUser = JSON.parse(raw);
    const token = getToken();
    const claims = decodeJwtPayload(token);
    const id = storedUser?.id || storedUser?.userId || pickId(null, claims);
    const tenantId = storedUser?.tenantId
      || storedUser?.tenantDTO?.id
      || storedUser?.tenant?.id
      || pickTenantId(storedUser, claims);
    const roles = pickRoles(storedUser, null);
    const fallbackRoles = Array.isArray(storedUser?.roles)
      ? dedupeRoles(normalizeRoles(storedUser.roles))
      : storedUser?.role
        ? dedupeRoles(normalizeRoles(storedUser.role))
        : [];
    const nextRoles = roles.length ? roles : fallbackRoles.length ? fallbackRoles : pickRoles(null, claims);
    const role = getPrimaryRole(nextRoles) || storedUser?.role;

    if (!id && !tenantId && !role) return storedUser;

    const nextUser = { ...storedUser, id, tenantId, roles: nextRoles, role };
    delete nextUser.userId;
    setStoredUser(nextUser);
    return nextUser;
  } catch {
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
}

function clearAuthSession() {
  accessToken = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  notifySessionChanged();
}

async function revokeBrowserSession() {
  return fetchJson('/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-MM-Session': '1' },
  });
}

function revokeIfSignedOut() {
  return localStorage.getItem(SIGNED_OUT_STORAGE_KEY) ? revokeBrowserSession() : Promise.resolve();
}

export async function logout() {
  sessionGeneration += 1;
  // This marker also prevents an offline logout from silently restoring the cookie on reopening.
  localStorage.setItem(SIGNED_OUT_STORAGE_KEY, '1');
  clearAuthSession();
  try {
    await withSessionLock(revokeIfSignedOut);
  } catch {
    // Retry server revocation on the next visit/reconnect. Local logout is immediate.
  }
}

async function refreshSession(allowLegacyToken = false) {
  if (localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) return null;
  if (refreshPromise) return refreshPromise;
  const generation = sessionGeneration;
  const legacyToken = allowLegacyToken ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;

  const pending = withSessionLock(async () => {
    if (generation !== sessionGeneration || localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) return null;
    try {
      let data;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          data = await fetchJson('/auth/refresh', {
            method: 'POST',
            credentials: 'include',
            headers: { 'X-MM-Session': '1' },
          });
          break;
        } catch (error) {
          if (error.status !== 409 || attempt === 3) throw error;
          // Fallback for browsers without Web Locks: let the other tab's Set-Cookie arrive.
          await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
        }
      }
      if (!extractAuthToken(data)) throw new Error('Session renewal did not include a token.');
      if (generation !== sessionGeneration || localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) return null;
      return storeAuthSession(data);
    } catch (error) {
      if (generation !== sessionGeneration) return null;
      if (error.status === 401) {
        if (legacyToken && tokenIsFresh(legacyToken, 0)) {
          // Existing logins can finish their original lifetime before one fresh login is needed.
          accessToken = legacyToken;
          return getStoredUser();
        }
        clearAuthSession();
      }
      // Network failures and server errors retain the cached user so reconnect can recover.
      throw error;
    }
  });
  refreshPromise = pending;
  try {
    return await pending;
  } finally {
    if (refreshPromise === pending) refreshPromise = null;
  }
}

export async function restoreSession() {
  if (localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) {
    await withSessionLock(revokeIfSignedOut).catch(() => {});
    return getStoredUser();
  }
  if (tokenIsFresh(accessToken)) return getStoredUser();
  try {
    return await refreshSession(true);
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

async function requestLogin(credentials, persistUser = true, includeSession = false) {
  if (persistUser) {
    const generation = ++sessionGeneration;
    return withSessionLock(() => {
      if (generation !== sessionGeneration) throw new Error('Sign-in was cancelled. Please try again.');
      return performLogin(credentials, persistUser, includeSession, generation);
    });
  }
  return performLogin(credentials, persistUser, includeSession);
}

async function performLogin(credentials, persistUser, includeSession, generation) {
  const loginPayloads = buildLoginPayloads(credentials);
  let nextCredentials = loginPayloads[0];
  let data;
  let lastError;

  for (let index = 0; index < loginPayloads.length; index += 1) {
    const payload = loginPayloads[index];

    for (let pathIndex = 0; pathIndex < LOGIN_PATHS.length; pathIndex += 1) {
      const path = LOGIN_PATHS[pathIndex];

      try {
        data = await fetchJson(path, {
          method: 'POST',
          credentials: persistUser ? 'include' : 'omit',
          headers: { 'X-MM-Session': '1' },
          body: JSON.stringify({ ...payload, persistSession: persistUser }),
        });
        nextCredentials = payload;
        break;
      } catch (err) {
        lastError = err;
        const message = String(err.message || '').toLowerCase();
        const shouldTryAlternatePath = pathIndex < LOGIN_PATHS.length - 1
          && (err.status === 404 || err.status === 405);
        const shouldTryAlternateIdentifier = index < loginPayloads.length - 1
          && (message.includes('user not found') || message.includes('not found') || err.status === 400);

        if (shouldTryAlternatePath) {
          continue;
        }

        if (!shouldTryAlternateIdentifier) {
          throw err;
        }

        break;
      }
    }

    if (data) break;
  }

  const token = extractAuthToken(data);

  if (!token) {
    if (lastError) {
      throw lastError;
    }

    throw new Error('Login response did not include a token.');
  }

  if (persistUser) {
    if (generation !== sessionGeneration) {
      await revokeIfSignedOut().catch(() => {});
      throw new Error('Sign-in was cancelled. Please try again.');
    }
    return storeAuthSession(data, nextCredentials);
  }

  if (includeSession) {
    return {
      token,
      user: buildUserSession(data, nextCredentials),
    };
  }

  return token;
}

export async function getAuthToken(credentials) {
  return requestLogin(credentials, false);
}

export async function getAuthSession(credentials) {
  return requestLogin(credentials, false, true);
}

export async function login(credentials) {
  return requestLogin(credentials);
}

export async function registerAccount(credentials) {
  const nextCredentials = normalizeCredentials(credentials);
  return fetchJson('/auth/register/', {
    method: 'POST',
    body: JSON.stringify(nextCredentials),
  });
}

export async function register(credentials) {
  const nextCredentials = normalizeCredentials(credentials);
  const data = await registerAccount(nextCredentials);

  if (extractAuthToken(data)) {
    return storeAuthSession(data, nextCredentials);
  }

  return login(nextCredentials);
}

export async function changePassword({ currentPassword, newPassword }) {
  if (!tokenIsFresh(getToken())) await refreshSession();
  return withSessionLock(async () => {
    const generation = sessionGeneration;
    const data = await apiRequest('/auth/change-password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }, false);
    if (generation === sessionGeneration && !localStorage.getItem(SIGNED_OUT_STORAGE_KEY)) {
      storeAuthSession(data);
    }
    return data;
  });
}

function getToken() {
  return accessToken || localStorage.getItem(TOKEN_STORAGE_KEY);
}

export async function apiRequest(path, options = {}, retryWithFreshToken = true) {
  const { authToken, headers, ...fetchOptions } = options;
  const explicitToken = authToken != null;
  let token = explicitToken ? authToken : getToken();
  const originalUserId = getStoredUser()?.id;
  if (!explicitToken && retryWithFreshToken && (token || getStoredUser()) && !tokenIsFresh(token)) {
    await refreshSession();
    token = getToken();
    if (!token) throw new Error('Your session expired. Please log in again.');
    if (originalUserId != null && originalUserId !== getStoredUser()?.id) {
      throw new Error('The signed-in account changed. Please try again.');
    }
  }
  const send = () => fetch(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    credentials: explicitToken ? 'omit' : 'include',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  let response = await send();

  if (response.status === 401 && retryWithFreshToken && !explicitToken && token) {
    // Another request may already have renewed the token while this one was in flight.
    if (token === getToken()) await refreshSession();
    token = getToken();
    if (!token) throw new Error('Your session expired. Please log in again.');
    if (originalUserId != null && originalUserId !== getStoredUser()?.id) {
      throw new Error('The signed-in account changed. Please try again.');
    }
    response = await send();
    if (response.status === 401) {
      clearAuthSession();
      throw new Error('Your session expired. Please log in again.');
    }
  }

  return parseJsonResponse(response);
}
