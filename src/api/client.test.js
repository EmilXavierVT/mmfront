import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
const originalStorage = globalThis.localStorage;
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
let client;
let moduleId = 0;

function token(id = 1, seconds = 900) {
  return `header.${btoa(JSON.stringify({ id, email: `user${id}@example.test`, roles: 'USER', exp: Math.floor(Date.now() / 1000) + seconds }))}.signature`;
}

function session(id = 1, seconds = 900) {
  return { token: token(id, seconds), username: `user${id}@example.test`, id, tenantId: id + 10, role: 'USER' };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

async function signIn(data = session()) {
  globalThis.fetch = async () => json(data);
  return client.login({ email: data.username, password: 'test-password' });
}

beforeEach(async () => {
  const values = new Map();
  let queue = Promise.resolve();
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { request: (_name, action) => {
      const result = queue.then(action);
      queue = result.catch(() => {});
      return result;
    } } },
  });
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  globalThis.window = new EventTarget();
  client = await import(`./client.js?test=${moduleId++}`);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.window = originalWindow;
  globalThis.localStorage = originalStorage;
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete globalThis.navigator;
});

test('login uses a cookie session and keeps access tokens out of persistent storage', async () => {
  const data = session();
  globalThis.fetch = async (url, options) => {
    assert.match(url, /\/auth\/login\/?$/);
    assert.equal(options.credentials, 'include');
    assert.equal(JSON.parse(options.body).persistSession, true);
    return json(data);
  };
  const user = await client.login({ email: data.username, password: 'test-password' });
  assert.equal(user.id, 1);
  assert.equal(localStorage.getItem('mm_api_token'), null);
  assert.ok(!localStorage.getItem('mm_api_user').includes(data.token));
  assert.ok(!localStorage.getItem('mm_api_user').includes('test-password'));
});

test('a new page restores the account from the HttpOnly cookie and updates subscribers', async () => {
  await signIn();
  client = await import(`./client.js?test=${moduleId++}`);
  let observed;
  const unsubscribe = client.subscribeToAuthChanges(user => { observed = user; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/auth/refresh');
    assert.equal(options.credentials, 'include');
    assert.equal(options.headers['X-MM-Session'], '1');
    return json(session());
  };
  assert.equal((await client.restoreSession()).id, 1);
  assert.equal(observed.id, 1);
  assert.equal(localStorage.getItem('mm_api_token'), null);
  unsubscribe();
});

test('concurrent requests share one renewal and send only the renewed token', async () => {
  await signIn(session(1, -60));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let renewals = 0;
  let requests = 0;
  const fresh = session();
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/refresh')) {
      renewals += 1;
      await gate;
      return json(fresh);
    }
    requests += 1;
    assert.equal(options.headers.Authorization, `Bearer ${fresh.token}`);
    return json({ ok: true });
  };
  const pending = Array.from({ length: 6 }, () => client.apiRequest('/private'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(renewals, 1);
  release();
  await Promise.all(pending);
  assert.equal(requests, 6);
});

test('a 401 renews once and retries the original request including its body', async () => {
  await signIn();
  let requests = 0;
  let renewals = 0;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/refresh')) {
      renewals += 1;
      return json(session());
    }
    requests += 1;
    assert.equal(options.method, 'POST');
    assert.equal(options.body, '{"value":42}');
    return requests === 1 ? json({ msg: 'Expired' }, 401) : json({ saved: true });
  };
  assert.deepEqual(await client.apiRequest('/private', { method: 'POST', body: '{"value":42}' }), { saved: true });
  assert.equal(requests, 2);
  assert.equal(renewals, 1);
});

test('a rejected renewal clears authentication and informs the visible app', async () => {
  await signIn(session(1, -60));
  let observed = 'unchanged';
  const unsubscribe = client.subscribeToAuthChanges(user => { observed = user; });
  globalThis.fetch = async () => json({ msg: 'Session expired' }, 401);
  await assert.rejects(client.apiRequest('/private'), /Session expired/);
  assert.equal(client.getStoredUser(), null);
  assert.equal(observed, null);
  unsubscribe();
});

test('a second 401 stops retrying and clears authentication', async () => {
  await signIn();
  let renewals = 0;
  let requests = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/refresh')) {
      renewals += 1;
      return json(session());
    }
    requests += 1;
    return json({ msg: 'Unauthorized' }, 401);
  };
  await assert.rejects(client.apiRequest('/private'), /session expired/);
  assert.equal(renewals, 1);
  assert.equal(requests, 2);
  assert.equal(client.getStoredUser(), null);
});

for (const failure of ['network', 'server']) {
  test(`${failure} failures retain the account so reconnect can renew it`, async () => {
    await signIn(session(1, -60));
    globalThis.fetch = async () => {
      if (failure === 'network') throw new TypeError('offline');
      return json({ msg: 'Try later' }, 503);
    };
    await assert.rejects(client.apiRequest('/private'));
    assert.equal(client.getStoredUser().id, 1);
    globalThis.fetch = async () => json(session());
    assert.equal((await client.restoreSession()).id, 1);
  });
}

test('403 and explicitly supplied tokens do not renew or clear the operator login', async () => {
  await signIn();
  const paths = [];
  globalThis.fetch = async (url, options) => {
    paths.push(url);
    if (url.endsWith('/customer')) {
      assert.equal(options.headers.Authorization, 'Bearer customer-token');
      assert.equal(options.credentials, 'omit');
      return json({ msg: 'Customer expired' }, 401);
    }
    return json({ msg: 'Forbidden' }, 403);
  };
  await assert.rejects(client.apiRequest('/private'), error => error.status === 403);
  await assert.rejects(client.apiRequest('/customer', { authToken: 'customer-token' }), error => error.status === 401);
  assert.equal(client.getStoredUser().id, 1);
  assert.deepEqual(paths, ['/api/private', '/api/customer']);
});

test('booking login requests an access-only token without changing the browser account', async () => {
  await signIn();
  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(JSON.parse(options.body).persistSession, false);
    return json(session(2));
  };
  const customer = await client.getAuthSession({ email: 'user2@example.test', password: 'customer-password' });
  assert.equal(customer.user.id, 2);
  assert.equal(client.getStoredUser().id, 1);
});

test('logout cannot be undone by an in-flight renewal', async () => {
  await signIn(session(1, -60));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
    if (url.endsWith('/auth/refresh')) {
      await gate;
      return json(session());
    }
    throw new Error('A logged-out request must not be sent');
  };
  const pending = client.apiRequest('/private');
  const loggingOut = client.logout();
  release();
  await assert.rejects(pending, /session expired/);
  await loggingOut;
  assert.equal(client.getStoredUser(), null);
  assert.equal(localStorage.getItem('mm_session_signed_out'), '1');
});

test('offline logout survives a reload and retries revocation before any restoration', async () => {
  await signIn();
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await client.logout();
  client = await import(`./client.js?test=${moduleId++}`);
  const paths = [];
  globalThis.fetch = async (url) => {
    paths.push(url);
    return new Response(null, { status: 204 });
  };
  assert.equal(await client.restoreSession(), null);
  assert.deepEqual(paths, ['/api/auth/logout']);
  await signIn();
  assert.equal(localStorage.getItem('mm_session_signed_out'), null);
});

test('password changes replace the in-memory token with the new session', async () => {
  await signIn();
  const fresh = session(1, 1200);
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/change-password')) return json({ ...fresh, msg: 'Password changed' });
    assert.equal(options.headers.Authorization, `Bearer ${fresh.token}`);
    return json({ ok: true });
  };
  await client.changePassword({ currentPassword: 'old', newPassword: 'new' });
  await client.apiRequest('/private');
  assert.equal(localStorage.getItem('mm_api_token'), null);
});

test('a valid legacy login lasts until its original expiry', async () => {
  const data = session();
  localStorage.setItem('mm_api_token', data.token);
  localStorage.setItem('mm_api_user', JSON.stringify({ id: 1, email: data.username, role: 'USER' }));
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/refresh')) return json({ msg: 'No cookie' }, 401);
    assert.equal(options.headers.Authorization, `Bearer ${data.token}`);
    return json({ ok: true });
  };
  assert.equal((await client.restoreSession()).id, 1);
  assert.deepEqual(await client.apiRequest('/private'), { ok: true });
});

test('renewal does not replay a pending write under a different account', async () => {
  await signIn(session(1, -60));
  globalThis.fetch = async (url) => {
    assert.equal(url, '/api/auth/refresh');
    return json(session(2));
  };
  await assert.rejects(client.apiRequest('/private', { method: 'POST', body: '{}' }), /account changed/);
  assert.equal(client.getStoredUser().id, 2);
});

test('a simultaneous-tab conflict retries renewal without signing out', async () => {
  delete navigator.locks;
  await signIn(session(1, -60));
  let attempts = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/refresh')) {
      attempts += 1;
      return attempts === 1 ? json({ msg: 'Already renewed' }, 409) : json(session());
    }
    return json({ ok: true });
  };
  assert.deepEqual(await client.apiRequest('/private'), { ok: true });
  assert.equal(attempts, 2);
  assert.equal(client.getStoredUser().id, 1);
});

test('role updates from another tab do not restore roles from an older access token', async () => {
  await signIn();
  let observed;
  const unsubscribe = client.subscribeToAuthChanges(user => { observed = user; });
  localStorage.setItem('mm_api_user', JSON.stringify({ id: 1, email: 'user1@example.test', roles: ['EMPLOYEE'], role: 'EMPLOYEE' }));
  window.dispatchEvent(Object.assign(new Event('storage'), { key: 'mm_api_user' }));
  assert.deepEqual(observed.roles, ['EMPLOYEE']);
  globalThis.fetch = async (url) => {
    assert.equal(url, '/api/private');
    return json({ ok: true });
  };
  await client.apiRequest('/private');
  unsubscribe();
});

test('logout also cancels a login already in flight', async () => {
  await signIn();
  let release;
  let markStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
    markStarted();
    await gate;
    return json(session(2));
  };
  const signingIn = client.login({ email: 'user2@example.test', password: 'test-password' });
  await started;
  const loggingOut = client.logout();
  release();
  await assert.rejects(signingIn, /Sign-in was cancelled/);
  await loggingOut;
  assert.equal(client.getStoredUser(), null);
});

test('an old queued logout retry does not revoke a subsequent successful login', async () => {
  localStorage.setItem('mm_session_signed_out', '1');
  let release;
  let markStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  let revocations = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/logout')) {
      revocations += 1;
      return new Response(null, { status: 204 });
    }
    markStarted();
    await gate;
    return json(session());
  };
  const signingIn = client.login({ email: 'user1@example.test', password: 'test-password' });
  await started;
  const restoring = client.restoreSession();
  release();
  await signingIn;
  await restoring;
  assert.equal(client.getStoredUser().id, 1);
  assert.equal(revocations, 0);
});
