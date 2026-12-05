import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { copyFile, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadConfigFromFile } from 'vite';
import { createLocalDemoApi } from './local-demo-api.mjs';
import { LOCAL_ADMIN_EMAIL, LOCAL_ADMIN_PASSWORD } from './local-demo-data.mjs';
import viteConfig from '../vite.config.js';
import demoConfig from '../vite.demo.config.js';

async function startApi(t) {
  const api = createLocalDemoApi();
  const server = createServer((request, response) => api(request, response, () => {
    response.writeHead(404);
    response.end();
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method = 'GET', body, token, cookie, origin } = {}) => fetch(`${base}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(origin ? { Origin: origin } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { request, base };
}

async function login(api, persistSession = true) {
  const response = await api.request('/auth/login/', {
    method: 'POST', body: { email: LOCAL_ADMIN_EMAIL, password: LOCAL_ADMIN_PASSWORD, persistSession },
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  return { token: data.token, user: data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

test('local test login requires the test credentials and protects admin data', async t => {
  const api = await startApi(t);
  assert.equal((await api.request('/user/all')).status, 401);
  const wrongPassword = await api.request('/auth/login', { method: 'POST', body: { email: LOCAL_ADMIN_EMAIL, password: 'wrong-password' } });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.headers.get('set-cookie'), null);
  const session = await login(api);
  assert.ok(session.user.roles.includes('ADMIN'));
  assert.equal(session.user.password, undefined);
  const users = await (await api.request('/user/all', session)).json();
  assert.ok(users.length >= 3);
  assert.ok(users.every(user => !Object.hasOwn(user, 'password')));
});

test('test sessions restore from their cookie and logout revokes access', async t => {
  const api = await startApi(t);
  const session = await login(api);
  const refreshed = await api.request('/auth/refresh', { method: 'POST', cookie: session.cookie, body: {} });
  assert.equal(refreshed.status, 200);
  assert.equal((await refreshed.json()).email, LOCAL_ADMIN_EMAIL);
  assert.equal((await api.request('/auth/logout', { method: 'POST', cookie: session.cookie, body: {} })).status, 200);
  assert.equal((await api.request('/user/all', session)).status, 401);
  assert.equal((await api.request('/auth/refresh', { method: 'POST', cookie: session.cookie, body: {} })).status, 401);
});

test('access-only login does not replace the browser session', async t => {
  const api = await startApi(t);
  const session = await login(api, false);
  assert.equal(session.cookie, undefined);
  assert.equal((await api.request('/request/all', session)).status, 200);
});

test('sample edits stay in this server instance and reset on restart', async t => {
  const api = await startApi(t);
  const session = await login(api);
  const response = await api.request('/product/1001', { ...session, method: 'PUT', body: { name: 'Edited sample menu' } });
  assert.equal(response.status, 200);
  assert.equal((await (await api.request('/product/1001', session)).json()).name, 'Edited sample menu');
  const restarted = await startApi(t);
  const products = await (await restarted.request('/product/all')).json();
  assert.equal(products.find(product => product.id === '1001').name, 'Seasonal sharing menu');
});

test('accepting a sample request persists its accepted status', async t => {
  const api = await startApi(t);
  const session = await login(api);
  assert.equal((await api.request('/request/101', { ...session, method: 'PUT', body: { status: 2 } })).status, 200);
  const requests = await (await api.request('/request/all', session)).json();
  assert.deepEqual(requests.find(request => request.id === 101).statusDTO, { id: 2, name: 'Accepted' });
});

test('external actions and unknown endpoints cannot fall through to a live API', async t => {
  const api = await startApi(t);
  const session = await login(api);
  for (const path of ['/email/send', '/cleaning-invoice/create', '/youth-island-invoice/create']) {
    assert.equal((await api.request(path, { ...session, method: 'POST', body: {} })).status, 409);
  }
  assert.equal((await api.request('/not-a-demo-endpoint', session)).status, 404);
  assert.equal((await api.request('/user/all', { ...session, origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await api.request('/user/all', { ...session, origin: api.base })).status, 200);
});

test('test API and API override are enabled only by the explicit dev demo mode', async () => {
  const demo = demoConfig({ command: 'serve', mode: 'demo' });
  assert.ok(demo.plugins.some(plugin => plugin.name === 'local-demo-api'));
  assert.equal(demo.server.proxy, undefined);
  assert.equal(demo.define['import.meta.env.VITE_API_BASE_URL'], '"/api"');
  for (const options of [{ command: 'build', mode: 'production' }, { command: 'build', mode: 'demo' }, { command: 'serve', mode: 'development' }, { command: 'serve', mode: 'demo', isPreview: true }]) {
    assert.throws(() => demoConfig(options), /Use npm run dev:demo/);
  }
  assert.ok(viteConfig.plugins.every(plugin => plugin.name !== 'local-demo-api'));
  assert.equal(viteConfig.define?.['import.meta.env.VITE_API_BASE_URL'], undefined);
});

test('production startup loads without the local test files in the Docker runtime', async t => {
  const runtime = await mkdtemp(join(tmpdir(), 'mmfront-runtime-test-'));
  t.after(() => rm(runtime, { recursive: true, force: true }));
  await copyFile(new URL('../vite.config.js', import.meta.url), join(runtime, 'vite.config.js'));
  await writeFile(join(runtime, 'package.json'), '{"type":"module"}');
  await symlink(new URL('../node_modules', import.meta.url), join(runtime, 'node_modules'), 'dir');
  const result = await loadConfigFromFile({ command: 'serve', mode: 'production', isPreview: true }, join(runtime, 'vite.config.js'), runtime);
  assert.ok(result);
  assert.ok(result.config.plugins.every(plugin => plugin.name !== 'local-demo-api'));
});
