import { createHmac, randomBytes } from 'node:crypto';
import { createDemoData, LOCAL_ADMIN_EMAIL, LOCAL_ADMIN_PASSWORD } from './local-demo-data.mjs';

const COOKIE = 'mm_local_demo_session';

export function createLocalDemoApi() {
  const data = createDemoData();
  const signingKey = randomBytes(32);
  const sessions = new Map();
  const passwords = new Map([[1, LOCAL_ADMIN_PASSWORD]]);
  const collections = {
    user: data.users, product: data.products, request: data.requests,
    'cleaning-appointment': data.appointments, 'subscription-deal': data.subscriptions,
    worklog: data.worklogs, 'youth-island-booking': data.bookings,
  };

  function sessionUser(sessionId) {
    const session = sessions.get(sessionId);
    if (!session || session.expiresAt < Date.now()) return null;
    return data.users.find(user => user.id === session.userId) || null;
  }

  function sessionResponse(user, sessionId) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ ...user, sid: sessionId, exp: Math.floor(Date.now() / 1000) + 900 })}`;
    return { ...user, token: `${payload}.${createHmac('sha256', signingKey).update(payload).digest('base64url')}` };
  }

  function authenticatedUser(request) {
    const token = request.headers.authorization?.replace(/^Bearer /i, '');
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const signature = createHmac('sha256', signingKey).update(`${parts[0]}.${parts[1]}`).digest('base64url');
    if (signature !== parts[2]) return null;
    try {
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      if (claims.exp * 1000 <= Date.now()) return null;
      return sessionUser(claims.sid);
    } catch { return null; }
  }

  function issueSession(user, response, persist = true) {
    const id = randomBytes(24).toString('hex');
    sessions.set(id, { userId: user.id, expiresAt: Date.now() + (persist ? 86400000 : 900000) });
    if (persist) response.setHeader('Set-Cookie', `${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=86400`);
    return sessionResponse(user, id);
  }

  function visitsFor(key) {
    const [type, id] = key.split(':');
    return data.appointments.filter(visit => String(type === 'economic' ? visit.economicCustomerNumber : visit.cleaningClientId) === id)
      .map(visit => ({ ...visit, canComplete: true, staffName: data.users.find(user => user.id === visit.cleaningStaffId)?.firstName || 'Unassigned' }));
  }

  function checklistFor(key, visitId) {
    const storageKey = `${key}/${visitId}`;
    const template = data.lists[key];
    if (!template || !visitsFor(key).some(visit => String(visit.id) === visitId)) return null;
    data.checklists[storageKey] ||= {
      id: Number(visitId), canComplete: true, title: template.title, notes: template.notes,
      sections: template.sections.map((section, index) => ({ title: section.title, tasks: section.tasks.map((text, taskIndex) => ({ id: index * 100 + taskIndex + 1, text, completed: false })) })),
    };
    return data.checklists[storageKey];
  }

  return async function localDemoApi(request, response, next) {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return next();
    const send = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(value));
    };
    const fail = (status, message) => send(status, { message });
    // This middleware owns every /api request in demo mode. Nothing falls through to a live proxy.
    if (request.headers.origin && request.headers.origin !== `http://${request.headers.host}`) return fail(403, 'Use the local test site to access this test API.');
    const path = pathname.slice(4).replace(/\/+$/, '') || '/';
    const method = request.method;
    try {
      let raw = '';
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > 1024 * 1024) return fail(413, 'Test request is too large.');
      }
      let body;
      try { body = raw ? JSON.parse(raw) : {}; }
      catch { return fail(400, 'Send valid JSON.'); }
      const cookieId = request.headers.cookie?.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

      if (method === 'POST' && path === '/auth/login') {
        const email = String(body.email || body.username || body.userName || body.name || '').trim().toLowerCase();
        const user = data.users.find(user => user.email.toLowerCase() === email);
        if (!user || passwords.get(user.id) !== body.password) return fail(401, `Use the local test account: ${LOCAL_ADMIN_EMAIL}`);
        return send(200, issueSession(user, response, body.persistSession !== false));
      }
      if (method === 'POST' && path === '/auth/refresh') {
        const user = sessionUser(cookieId);
        return user ? send(200, sessionResponse(user, cookieId)) : fail(401, 'Please log in to the local test account.');
      }
      if (method === 'POST' && path === '/auth/logout') {
        sessions.delete(cookieId);
        response.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=0`);
        return send(200, { message: 'Logged out of the local test account.' });
      }
      if (method === 'POST' && path === '/auth/register') {
        if (data.users.some(user => user.email === body.email)) return fail(409, 'User already exists.');
        if (!body.email || !body.password) return fail(400, 'Enter an email and password.');
        const user = { id: Math.max(...data.users.map(user => user.id)) + 1, tenantId: 1, email: body.email, firstName: '', lastName: '', roles: ['USER'] };
        data.users.push(user);
        passwords.set(user.id, body.password);
        return send(201, user);
      }
      // Products stay visible on the public homepage, as they do in the normal app.
      if (method === 'GET' && path === '/product/all') return send(200, data.products);
      const currentUser = authenticatedUser(request);
      if (!currentUser) return fail(401, 'Please log in to the local test account.');

      if (method === 'PUT' && path === '/auth/change-password') {
        if (passwords.get(currentUser.id) !== body.currentPassword) return fail(400, 'Current password is incorrect.');
        if (!body.newPassword) return fail(400, 'Enter a new password.');
        passwords.set(currentUser.id, body.newPassword);
        for (const [id, session] of sessions) if (session.userId === currentUser.id) sessions.delete(id);
        return send(200, issueSession(currentUser, response));
      }
      if (path === '/email/send' || /^\/(cleaning|youth-island)-invoice\/create$/.test(path)) return fail(409, 'Email delivery and invoice creation are disabled in local layout testing.');
      if (method === 'GET' && path === '/economic/customer/all') return send(200, data.customers);
      if (method === 'POST' && path === '/cleaning-appointment/sync-sheets') return send(200, { created: 0, updated: 0, message: 'Local sample schedule loaded.' });
      if (method === 'GET' && path === '/cleaning-list/customers') return send(200, data.customers.filter(customer => customer.customerGroup.customerGroupNumber === 5).map(customer => ({ key: `economic:${customer.customerNumber}`, name: customer.name, customerNumber: customer.customerNumber, hasList: Boolean(data.lists[`economic:${customer.customerNumber}`]?.id) })));
      if (method === 'GET' && path === '/cleaning-list/templates') return send(200, Object.entries(data.lists).map(([key, list]) => ({ ...list, key })));
      const listRoute = path.match(/^\/cleaning-list\/(economic|client)\/(\d+)(?:\/visits(?:\/(\d+)(?:\/(start|tasks\/\d+))?)?)?$/);
      if (listRoute) {
        const [, type, id, visitId, action] = listRoute;
        const key = `${type}:${id}`;
        const list = data.lists[key];
        if (!list) return fail(404, 'No sample cleaning list was found.');
        if (path.endsWith('/visits')) return send(200, visitsFor(key));
        if (visitId) {
          const checklist = checklistFor(key, visitId);
          if (!checklist) return fail(404, 'Sample visit was not found.');
          if (method === 'PATCH' && action?.startsWith('tasks/')) {
            const task = checklist.sections.flatMap(section => section.tasks).find(task => task.id === Number(action.slice(6)));
            if (!task) return fail(404, 'Sample task was not found.');
            task.completed = Boolean(body.completed);
            return send(200, task);
          }
          return send(200, checklist);
        }
        if (method === 'PUT') Object.assign(list, body, { id: list.id, version: list.version + 1 });
        return send(200, list);
      }
      if (path.startsWith('/calendar-subscriptions/')) return fail(409, 'External calendar subscriptions are disabled in local layout testing.');
      if (method === 'POST' && path === '/cleaning-invoice/preview') {
        const lines = data.customers.slice(0, 2).map(customer => ({ customerNumber: customer.customerNumber, customerName: customer.name, appointmentCount: 2, quantityHours: 4, unitNetPrice: 400, netAmount: 1600, alreadyInvoiced: false }));
        return send(200, { invoiceMonth: body.invoiceMonth, totalCustomers: 2, totalNetAmount: 3200, lines });
      }
      if (method === 'POST' && path === '/youth-island-invoice/preview') return send(200, { invoiceCount: 0, totalNetAmount: 0, invoices: [] });
      const history = path.match(/^\/youth-island-booking\/(\d+)\/history$/);
      if (history && method === 'GET') return send(200, data.bookingHistory[history[1]] || []);
      const roleChange = path.match(/^\/user\/(\d+)\/(admin|employee|cleaning-client|cleaning-staff|cleaning-manager|youth-island)$/);
      if (roleChange && method === 'PUT') {
        const user = data.users.find(user => user.id === Number(roleChange[1]));
        if (!user) return fail(404, 'Sample user was not found.');
        user.roles = [...new Set([...user.roles, roleChange[2].replaceAll('-', '_').toUpperCase()])];
        return send(200, user);
      }
      const route = path.match(/^\/([^/]+)(?:\/(all|\d+|user\/\d+))?$/);
      const collection = route && collections[route[1]];
      if (collection) {
        const [, name, selector] = route;
        if (method === 'GET' && selector === 'all') return send(200, collection);
        if (method === 'GET' && selector?.startsWith('user/')) {
          const id = Number(selector.slice(5));
          return send(200, collection.filter(item => item.userId === id || item.userDTO?.id === id));
        }
        const item = collection.find(item => String(item.id) === selector);
        if (method === 'GET' && item) return send(200, item);
        if (method === 'POST' && !selector) {
          const created = { ...body, id: Math.max(0, ...collection.map(item => Number(item.id))) + 1 };
          collection.push(created);
          return send(201, created);
        }
        if (method === 'PUT' && item) {
          const { password, ...update } = body;
          if (name === 'user' && password) passwords.set(item.id, password);
          Object.assign(item, update, { id: item.id });
          if (name === 'request' && body.status != null) {
            item.statusDTO = { id: Number(body.status), name: { 1: 'New', 2: 'Accepted', 6: 'History', 99: 'Dismissed' }[body.status] || 'Pending' };
          }
          return send(200, item);
        }
        if (method === 'DELETE' && item) {
          collection.splice(collection.indexOf(item), 1);
          return send(200, { message: 'Sample record deleted.' });
        }
        return fail(404, 'Sample record was not found.');
      }
      return fail(404, 'This endpoint is unavailable in local layout testing.');
    } catch {
      return fail(500, 'The local test API could not process this request.');
    }
  };
}

export function localDemoApiPlugin() {
  return {
    name: 'local-demo-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(createLocalDemoApi());
    },
  };
}
