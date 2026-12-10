/* eslint-env browser */
// User-supplied text is only ever inserted as text nodes, never as HTML.
const app = document.getElementById('app');
const dialog = document.getElementById('dialog');
const toastBox = document.getElementById('toast');
const currencies = ['BDT', 'USDT', 'INR'];
const digits = { BDT: 2, USDT: 6, INR: 2 };
const symbols = { BDT: '৳', USDT: '$', INR: '₹' };
const pages = {
  overview: 'Overview',
  users: 'Users',
  referrals: 'Referrals',
  deposits: 'Deposits',
  withdrawals: 'Withdrawals',
  trading: 'Trade rate',
  settings: 'App settings',
  learn: 'Learn',
  support: 'Live chat',
  notifications: 'Notifications',
  audit: 'Audit log',
  managers: 'Managers and permissions',
};
const permissionLabels = {
  ...pages,
  users: 'Users and wallet accounting',
  support: 'Live chat with users',
  notifications: 'Send notifications',
};
const sessionKey = 'cash.console.session';
let consoleSession = '';
const signedIn = () => !!consoleSession;
// Pages that are covered by another permission.
const pagePermission = { referrals: 'users', learn: 'settings' };
const can = page =>
  !!data &&
  (!data.identity ||
    data.identity.permissions.includes(pagePermission[page] ?? page));
let data = null;
let currency = 'BDT';
let search = '';
let draw = 0;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'value' || name === 'checked') el[name] = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(
    ...children
      .flat(9)
      .filter(c => c !== null && c !== undefined && c !== false),
  );
  return el;
}
// Line icons, drawn as SVG so they follow the text color.
const iconPaths = {
  overview: 'M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z',
  referrals:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21v-2a5 5 0 0 1 5-5h4 M16 14v8 M12 18h8',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  deposits: 'M12 3v12 M7 10l5 5 5-5 M4 17v3h16v-3',
  withdrawals: 'M12 15V3 M7 8l5-5 5 5 M4 17v3h16v-3',
  trading: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  support:
    'M4 15v-3a8 8 0 0 1 16 0v3 M4 13h3.5v6H4z M16.5 13H20v6h-3.5z M18 19c0 1.7-1.5 2.5-4 2.5h-1.5',
  notifications:
    'M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7l1 2H4z M10 21q2 2 4 0',
  send: 'M4 12 20 4l-4 16-4-6-8-2z M12 14l8-10',
  audit:
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5',
  managers: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z M9 12l2 2 4-4',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  learn:
    'M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2z M22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  plus: 'M12 5v14 M5 12h14',
  logo: 'M4 7h16v12H4z M4 7l11-4v4 M15 12h5v3h-5z',
};
function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'icon',
  }))
    svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', iconPaths[name]);
  svg.append(path);
  return svg;
}
const initials = text =>
  (text || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('');
const avatar = text => h('span', { class: 'avatar' }, initials(text));
const logo = () => h('span', { class: 'logo' }, icon('logo', 20));
const token = () =>
  Date.now().toString(36) +
  '-' +
  crypto.getRandomValues(new Uint32Array(3)).join('-');
// Trades every active wallet's available demo balance once at the current rate.
function autoTradeCard() {
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, 'Auto trade'),
    h(
      'p',
      { class: 'muted' },
      `Runs one demo trade for every active user at ${rateText(data.rate)}, ` +
        'using their available balance. Users see it as a demo trade.',
    ),
    h(
      'button',
      {
        class: 'primary',
        type: 'button',
        disabled: data.rate === 0 || !data.settings.features.trade,
        onclick: () =>
          ask({
            title: 'Run auto trade',
            text:
              `Every active wallet with available funds gets ${rateText(
                data.rate,
              )} ` +
              'of its available balance now. This cannot be undone in one step.',
            action: 'Run auto trade',
            danger: data.rate < 0,
            submit: async (_, requestId) => {
              const r = (await call('/admin/autotrade', { requestId }))
                .autoTrade;
              toast(
                `Auto trade: ${r.users} wallets, ${money(
                  r.total,
                  'BDT',
                  true,
                )}`,
              );
            },
          }),
      },
      'Run auto trade',
    ),
    !data.settings.features.trade &&
      h('p', { class: 'error' }, 'Trading is turned off in App settings.'),
  );
}
// Exchange rates are stored as units per USDT, times 10000.
function exchangeForm() {
  const codes = ['BDT', 'INR'];
  const inputs = Object.fromEntries(
    codes.map(code => [
      code,
      h('input', {
        value: data.fx?.[code] ? String(data.fx[code] / 10000) : '',
        inputmode: 'decimal',
      }),
    ]),
  );
  const error = h('div', { class: 'error', role: 'alert' });
  return h(
    'form',
    {
      class: 'card',
      onsubmit: async e => {
        e.preventDefault();
        error.textContent = '';
        const fx = {};
        for (const code of codes) {
          const text = inputs[code].value.trim();
          if (!/^\d+(\.\d{1,4})?$/.test(text) || Number(text) <= 0)
            return (error.textContent =
              'Enter a positive rate with up to four decimals.');
          fx[code] = Math.round(Number(text) * 10000);
        }
        try {
          await call('/admin/fx', { fx, requestId: token() });
          toast('Exchange rate updated');
          await reload();
          render();
        } catch (err) {
          error.textContent = err.message;
        }
      },
    },
    h('h2', {}, 'Exchange rate'),
    h(
      'p',
      { class: 'muted' },
      'Each user has one wallet. Deposits, withdrawals and trades in any currency are converted with these rates.',
    ),
    codes.map(code => field(`1 USDT = … ${code}`, inputs[code])),
    error,
    h('button', { class: 'primary' }, 'Save exchange rate'),
  );
}
function plain(amount, code) {
  const text = String(Math.abs(amount)).padStart(digits[code] + 1, '0');
  const fraction = text.slice(-digits[code]).replace(/0+$/, '');
  return (
    (amount < 0 ? '-' : '') +
    text.slice(0, -digits[code]) +
    (fraction ? '.' + fraction : '')
  );
}
function money(amount, code = currency, signed = false) {
  const [whole, fraction = ''] = plain(Math.abs(amount), code).split('.');
  return (
    (amount < 0 ? '−' : signed ? '+' : '') +
    symbols[code] +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    '.' +
    fraction.padEnd(2, '0')
  );
}
function parse(value, code) {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m || (m[3]?.length ?? 0) > digits[code]) return NaN;
  const n = Number(m[2] + (m[3] ?? '').padEnd(digits[code], '0'));
  return Number.isSafeInteger(n) ? (m[1] ? -n : n) : NaN;
}
const when = time =>
  new Date(time).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const rateChangeTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  dateStyle: 'medium',
  timeStyle: 'medium',
});
const rateChangeDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const rateText = r =>
  (r < 0 ? '−' : '+') + (Math.abs(r) / 100).toFixed(2) + '%';
const titles = {
  deposit: 'Demo deposit',
  withdraw: 'Withdrawal',
  trade: 'Demo trade',
  income: 'Other income',
  expense: 'Expense',
  adjustment: 'Balance adjustment',
};
const nameOf = id =>
  data.users.find(u => u.id === id)?.name ||
  data.users.find(u => u.id === id)?.email ||
  `User #${id}`;
const pill = status => h('span', { class: 'pill ' + status }, status);

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastBox.textContent = ''), 3500);
}
function saveSession(token) {
  consoleSession = token;
  try {
    if (token) sessionStorage.setItem(sessionKey, token);
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // Browsers that block session storage can still use the console in memory.
  }
}
async function call(route, body, key) {
  const session = consoleSession;
  const res = await fetch(route, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { 'x-admin-pin': key } : {}),
      ...(session ? { Authorization: 'Bearer ' + session } : {}),
    },
    body: body && JSON.stringify(body),
    keepalive: route === '/admin/logout',
  });
  // A proxy in front of the server (such as nginx) may answer with an HTML
  // page, for example "413 Request Entity Too Large"; never show that raw.
  const text = await res.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw Error(
      res.status === 413
        ? 'The file is too large for the server. Use a smaller photo.'
        : `Server error (${res.status}). Try again.`,
    );
  }
  if (res.status === 401 && session && session === consoleSession)
    signOut(result.error);
  if (!res.ok) throw Error(result.error || 'Request failed');
  return result;
}
async function reload() {
  const session = consoleSession;
  const next = await call('/admin/overview');
  if (session === consoleSession) data = next;
}
function signOut(message = '') {
  const manager = consoleSession.startsWith('manager_');
  if (!message && signedIn()) call('/admin/logout', {}).catch(() => {});
  saveSession('');
  data = null;
  if (dialog.open) dialog.close();
  login(message, manager);
}

function login(message = '', manager = false) {
  const email = h('input', {
    type: 'email',
    autocomplete: 'username',
    required: true,
  });
  const password = h('input', {
    type: 'password',
    autocomplete: manager ? 'current-password' : 'off',
    required: true,
  });
  const error = h('div', { class: 'error', role: 'alert' }, message);
  const button = h(
    'button',
    { class: 'primary' },
    manager ? 'Sign in' : 'Open console',
  );
  const mode = h(
    'button',
    { type: 'button', class: 'ghost', onclick: () => login('', !manager) },
    manager ? 'Use admin key' : 'Manager sign-in',
  );
  app.replaceChildren(
    h(
      'div',
      { class: 'login' },
      h(
        'form',
        {
          class: 'card',
          onsubmit: async event => {
            event.preventDefault();
            button.disabled = true;
            mode.disabled = true;
            error.textContent = '';
            try {
              const session = manager
                ? await call('/admin/manager/login', {
                    email: email.value,
                    password: password.value,
                  })
                : await call('/admin/session', {}, password.value);
              saveSession(session.token);
              await reload();
              if (signedIn()) render();
            } catch (err) {
              saveSession('');
              if (button.isConnected) error.textContent = err.message;
            }
            button.disabled = false;
            mode.disabled = false;
          },
        },
        h(
          'div',
          { class: 'brand' },
          logo(),
          manager ? 'Manager sign-in' : 'Cash admin',
          h('span', { class: 'badge' }, 'Demo'),
        ),
        h(
          'p',
          { class: 'muted login-note' },
          manager
            ? 'Sign in with the account the administrator created for you.'
            : 'Enter the admin key to open the console.',
        ),
        manager && field('Manager email', email),
        field(manager ? 'Password' : 'Admin key', password),
        error,
        button,
        mode,
      ),
    ),
  );
  (manager ? email : password).focus();
}
const field = (label, input) => h('label', { class: 'field' }, label, input);

// Opens a form dialog. Each opening uses one request id, so a retry is not applied twice.
function ask({ title, text, fields = [], action, danger, submit }) {
  const requestId = token();
  const inputs = {};
  const error = h('div', { class: 'error', role: 'alert' });
  const button = h('button', { class: danger ? 'danger' : 'primary' }, action);
  dialog.replaceChildren(
    h(
      'form',
      {
        onsubmit: async e => {
          e.preventDefault();
          button.disabled = true;
          error.textContent = '';
          try {
            const values = Object.fromEntries(
              Object.entries(inputs).map(([k, i]) => [
                k,
                i.type === 'checkbox' ? i.checked : i.value,
              ]),
            );
            await submit(values, requestId);
            dialog.close();
            toast('Saved');
            await reload();
            render();
          } catch (err) {
            error.textContent = err.message;
          }
          button.disabled = false;
        },
      },
      h('h2', {}, title),
      text && h('p', { class: 'muted' }, text),
      fields.map(f => {
        if (f.type === 'checkbox') {
          const checkbox = h('input', { type: 'checkbox', checked: f.value });
          inputs[f.name] = checkbox;
          return h('label', { class: 'check' }, checkbox, f.label);
        }
        inputs[f.name] = f.options
          ? h(
              'select',
              {},
              f.options.map(([v, l]) => h('option', { value: v }, l)),
            )
          : h(f.multiline ? 'textarea' : 'input', {
              type: f.multiline ? undefined : f.type || 'text',
              value: f.value ?? '',
              maxlength: f.max,
              autocomplete: f.type === 'password' ? 'new-password' : 'off',
              inputmode: f.mode,
            });
        if (f.options && f.value !== undefined) inputs[f.name].value = f.value;
        return field(f.label, inputs[f.name]);
      }),
      error,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { type: 'button', class: 'ghost', onclick: () => dialog.close() },
          'Cancel',
        ),
        button,
      ),
    ),
  );
  dialog.showModal();
}

const segment = () =>
  h(
    'div',
    { class: 'segment', role: 'group', 'aria-label': 'Currency' },
    currencies.map(c =>
      h(
        'button',
        {
          'aria-pressed': String(c === currency),
          onclick: () => {
            currency = c;
            render();
          },
        },
        c,
      ),
    ),
  );
const stat = (label, value, dark) =>
  h(
    'div',
    { class: 'card stat' + (dark ? ' dark' : '') },
    h('span', { class: 'muted small' }, label),
    h('b', {}, value),
  );
// Shows the admin exchange rates; a click opens the page that changes them.
const fxChips = () =>
  [
    ['BDT', '৳'],
    ['INR', '₹'],
  ].map(([code, sign]) =>
    h(
      'a',
      { class: 'fx', href: '#trading', title: 'Change exchange rate' },
      `1 USDT = ${sign}${(data.fx?.[code] ?? 0) / 10000}`,
    ),
  );
const head = (title, ...right) =>
  h(
    'div',
    { class: 'head' },
    h('h1', {}, title),
    h('div', { class: 'row' }, right),
  );
function table(columns, rows, empty) {
  if (!rows.length) return h('div', { class: 'empty' }, empty);
  return h(
    'div',
    { class: 'scroll' },
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          columns.map(([label, num]) =>
            h('th', { class: num && 'num', scope: 'col' }, label),
          ),
        ),
      ),
      h('tbody', {}, rows),
    ),
  );
}
const td = (content, num, extra = '') =>
  h('td', { class: (num ? 'num ' : '') + extra }, content);

function rateHistoryTable(changes) {
  const datedChanges = changes.map(change => {
    const parts = Object.fromEntries(
      rateChangeDay
        .formatToParts(change.time)
        .map(({ type, value }) => [type, value]),
    );
    return {
      ...change,
      day: Date.parse(`${parts.year}-${parts.month}-${parts.day}`),
    };
  });
  let page = 1;
  const results = h('div', { class: 'rate-history-results' });
  const status = h('span', { class: 'small muted', role: 'status' });
  const error = h('p', {
    class: 'error small',
    id: 'rate-history-date-error',
    role: 'alert',
    hidden: true,
  });
  const from = h('input', { type: 'date', onchange: resetPage });
  const to = h('input', { type: 'date', onchange: resetPage });
  const pageSize = h(
    'select',
    { onchange: resetPage },
    [10, 25, 50].map(size => h('option', { value: size }, size)),
  );
  const clear = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        from.value = '';
        to.value = '';
        resetPage();
      },
    },
    'Clear dates',
  );
  const previous = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        page--;
        update();
      },
    },
    'Previous',
  );
  const next = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        page++;
        update();
      },
    },
    'Next',
  );

  function resetPage() {
    page = 1;
    update();
  }

  function update() {
    const start = from.valueAsNumber;
    const end = to.valueAsNumber;
    const invalid = start > end;
    const hasDates = !!from.value || !!to.value;
    error.hidden = !invalid;
    error.textContent = invalid ? 'To date must be on or after From date.' : '';
    to.setAttribute('aria-invalid', String(invalid));
    clear.disabled = !hasDates;
    const filtered = invalid
      ? []
      : datedChanges.filter(
          change =>
            (!from.value || change.day >= start) &&
            (!to.value || change.day <= end),
        );
    const size = Number(pageSize.value);
    const pageCount = Math.max(1, Math.ceil(filtered.length / size));
    page = Math.max(1, Math.min(page, pageCount));
    const offset = (page - 1) * size;
    previous.disabled = page <= 1;
    next.disabled = page >= pageCount;
    status.textContent = filtered.length
      ? `Showing ${offset + 1}–${Math.min(offset + size, filtered.length)} of ${
          filtered.length
        } · Page ${page} of ${pageCount}`
      : '0 changes';
    if (invalid) {
      results.replaceChildren();
      return;
    }
    results.replaceChildren(
      table(
        [
          ['Changed at (Dhaka time)'],
          ['Previous rate', 1],
          ['New rate', 1],
          ['Changed by'],
        ],
        filtered
          .slice(offset, offset + size)
          .map(change =>
            h(
              'tr',
              {},
              td(
                h(
                  'time',
                  { datetime: new Date(change.time).toISOString() },
                  rateChangeTime.format(change.time),
                ),
              ),
              td(rateText(change.previous), 1),
              td(h('strong', {}, rateText(change.rate)), 1),
              td(change.actor),
            ),
          ),
        hasDates
          ? 'No rate changes in this date range.'
          : 'No trade rate changes recorded yet.',
      ),
    );
  }

  to.setAttribute('aria-describedby', error.id);
  update();
  return h(
    'section',
    { class: 'card', 'aria-labelledby': 'rate-history-title' },
    h('h2', { id: 'rate-history-title' }, 'Daily rate history'),
    h(
      'div',
      { class: 'rate-history-filters' },
      field('From date', from),
      field('To date', to),
      clear,
    ),
    error,
    results,
    h(
      'div',
      { class: 'rate-history-footer' },
      field('Rows per page', pageSize),
      status,
      h(
        'div',
        { class: 'row', role: 'group', 'aria-label': 'Rate history pages' },
        previous,
        next,
      ),
    ),
  );
}

function review(item, status) {
  const kind = item.kind === 'deposit' ? 'deposit' : 'withdrawal';
  const approve = status === 'approved';
  ask({
    title: (approve ? 'Approve ' : 'Decline ') + kind,
    text:
      `${item.name || nameOf(item.user_id)}: ${money(
        item.original?.amount ?? item.amount,
        item.original?.currency ?? item.currency,
      )}. ` +
      (approve
        ? 'This updates the wallet balance.'
        : 'The wallet balance stays the same.'),
    action: approve ? 'Approve' : 'Decline',
    danger: !approve,
    submit: (_, requestId) =>
      call('/admin/review', {
        id: item.id,
        status,
        currency: item.original?.currency ?? item.currency,
        userId: item.user_id,
        requestId,
      }),
  });
}
function reviewActions(item) {
  return h(
    'span',
    {},
    h(
      'button',
      { class: 'primary', onclick: () => review(item, 'approved') },
      'Approve',
    ),
    ' ',
    h(
      'button',
      { class: 'danger', onclick: () => review(item, 'declined') },
      'Decline',
    ),
  );
}
function reviewTable(list, label) {
  return table(
    [
      ['User'],
      ['Requested'],
      [label === 'Withdrawals' ? 'Pay to, commission and pay out' : 'Order ID'],
      ['Amount', 1],
      ['', 1],
    ],
    list.map(item =>
      h(
        'tr',
        {},
        td(
          can('users')
            ? h('a', { href: `#user/${item.user_id}` }, item.name)
            : item.name,
        ),
        td(when(item.time)),
        td(item.note?.replace(/^Order ID: /, '') || '—'),
        td(money(item.amount, item.currency), 1),
        td(reviewActions(item), 1),
      ),
    ),
    `No ${label.toLowerCase()} waiting for review.`,
  );
}
function reviewPage(label, list) {
  return [
    head(label),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, `${list.length} waiting, all currencies`),
      reviewTable(list, label),
    ),
  ];
}

function csv(name, rows) {
  const cell = v => {
    let text = String(v ?? '');
    // Stop spreadsheets from running user text as a formula.
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const url = URL.createObjectURL(
    new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], {
      type: 'text/csv',
    }),
  );
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function editSupport(ticket) {
  ask({
    title: `Support request #${ticket.id}`,
    text: ticket.note,
    action: 'Save',
    fields: [
      {
        name: 'status',
        label: 'Status',
        value: ticket.status,
        options: [
          ['open', 'Open'],
          ['in progress', 'In progress'],
          ['resolved', 'Resolved'],
        ],
      },
      {
        name: 'reply',
        label: 'Reply shown to the user',
        value: ticket.reply,
        multiline: true,
        max: 1000,
      },
    ],
    submit: values =>
      call('/admin/support', {
        id: ticket.id,
        updated: ticket.updated,
        ...values,
      }),
  });
}

function editManager(manager) {
  ask({
    title: manager ? 'Edit manager' : 'Create manager',
    action: 'Save manager',
    fields: [
      {
        name: 'email',
        label: 'Manager email',
        type: 'email',
        value: manager?.email,
        max: 254,
      },
      {
        name: 'password',
        label: manager
          ? 'New password (optional)'
          : 'Password (at least 8 characters)',
        type: 'password',
        max: 128,
      },
      {
        name: 'active',
        label: 'Sign-in enabled',
        type: 'checkbox',
        value: manager ? !!manager.active : true,
      },
      ...data.permissions.map(p => ({
        name: p,
        label: permissionLabels[p],
        type: 'checkbox',
        value: manager?.permissions.includes(p) ?? false,
      })),
    ],
    submit: values =>
      call('/admin/managers', {
        id: manager?.id,
        email: values.email,
        password: values.password,
        active: values.active,
        permissions: data.permissions.filter(p => values[p]),
      }),
  });
}

// Reads a photo as base64. Large photos are scaled down to at most 800 pixels
// on the long side first, so uploads stay well under proxy limits (nginx
// refuses bodies over 1 MB by default).
const maxSide = 800;
async function imageData(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type))
    throw Error('Use a JPEG, PNG or WebP photo');
  if (file.size > 20 * 1024 * 1024) throw Error('Use a photo up to 20 MB');
  let blob = file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error('Could not read the photo');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale < 1 || file.size > 400 * 1024) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext('2d')
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // JPEG has no transparency, so PNG logos stay PNG unless WebP is available.
    const encode = type =>
      new Promise(resolve => canvas.toBlob(resolve, type, 0.9));
    const keepsAlpha = file.type !== 'image/jpeg';
    let out = await encode(keepsAlpha ? 'image/webp' : 'image/jpeg');
    if (!out || (keepsAlpha && out.type !== 'image/webp'))
      out = await encode('image/png');
    if (out && out.size < file.size) blob = out;
  }
  bitmap.close();
  if (blob.size > 2 * 1024 * 1024) throw Error('Use a photo up to 2 MB');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(Error('Could not read the photo'));
    reader.readAsDataURL(blob);
  });
}

function traderSettings() {
  const editor = h('div');
  const code = h(
    'select',
    { onchange: () => show() },
    currencies.map(c => h('option', { value: c }, c)),
  );
  code.value = currency;
  const show = () => {
    const selected = code.value;
    const profile = data.trader[selected];
    const inputs = Object.fromEntries(
      ['name', 'title', 'market', 'photo'].map(field => [
        field,
        h('input', {
          value: profile[field],
          maxlength: field === 'photo' ? 2048 : 80,
          required: field !== 'photo',
        }),
      ]),
    );
    const upload = h('input', {
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
    });
    const error = h('div', { class: 'error', role: 'alert' });
    const save = h('button', { class: 'primary' }, 'Save trader card');
    editor.replaceChildren(
      h(
        'form',
        {
          onsubmit: async event => {
            event.preventDefault();
            save.disabled = true;
            code.disabled = true;
            error.textContent = '';
            try {
              const trader = Object.fromEntries(
                Object.entries(inputs).map(([field, input]) => [
                  field,
                  input.value,
                ]),
              );
              const file = upload.files[0];
              if (file) {
                await call('/admin/trader/upload', {
                  currency: selected,
                  trader,
                  image: await imageData(file),
                });
              } else {
                await call('/admin/trader', {
                  currency: selected,
                  trader,
                  requestId: token(),
                });
              }
              await reload();
              if (data && can('settings')) show();
              toast('Trader card saved');
            } catch (err) {
              error.textContent = err.message;
            } finally {
              code.disabled = false;
              save.disabled = false;
            }
          },
        },
        profile.photo.startsWith('/media/') &&
          h('img', { class: 'trader-photo', src: profile.photo, alt: '' }),
        field('Trader name', inputs.name),
        field('Title', inputs.title),
        field('Market', inputs.market),
        field('Photo URL', inputs.photo),
        field('Upload JPEG, PNG or WebP (up to 2 MB)', upload),
        error,
        save,
      ),
    );
  };
  show();
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, 'Dashboard trader card'),
    field('Currency', code),
    editor,
  );
}

// The app's "How to deposit" and "How to withdraw" pages: texts, WhatsApp
// number, logos and (for withdrawals) the commission.
function paymentPageSettings(kind) {
  const withdraw = kind === 'withdraw';
  const name = withdraw ? 'Withdraw page' : 'Deposit page';
  const page = structuredClone(data[`${kind}Page`]);
  // The console edits the commission as a percent; the server keeps basis points.
  const commission = withdraw
    ? h('input', {
        type: 'number',
        min: 0,
        max: 50,
        step: 0.01,
        required: true,
        value: String((page.commission ?? 0) / 100),
        oninput: e =>
          (page.commission = Math.round(Number(e.target.value) * 100)),
      })
    : null;
  const card = h('div', { class: 'card deposit-editor' });
  const error = h('div', { class: 'error', role: 'alert' });
  let busy = false;
  const text = (key, max, rows) =>
    h(rows ? 'textarea' : 'input', {
      value: page[key],
      maxlength: max,
      rows,
      required: key !== 'whatsapp',
      oninput: e => (page[key] = e.target.value),
    });
  // The same texts in Bangla and Hindi; empty shows the English text.
  page.translations ??= {};
  for (const lang of ['bn', 'hi']) page.translations[lang] ??= {};
  const translated = (lang, key, max, rows) =>
    h(rows ? 'textarea' : 'input', {
      value: page.translations[lang][key] ?? '',
      maxlength: max,
      rows,
      placeholder: 'Leave empty to show the English text',
      oninput: e => (page.translations[lang][key] = e.target.value),
    });
  // A logo preview with Upload and Remove buttons; set() stores the new address.
  const logoPicker = (url, label, set) => {
    const input = h('input', {
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
      hidden: true,
      onchange: async () => {
        const file = input.files[0];
        if (!file) return;
        error.textContent = '';
        upload.disabled = true;
        upload.textContent = 'Uploading…';
        try {
          const { url: next } = await call('/admin/deposit-page/upload', {
            image: await imageData(file),
          });
          set(next);
          draw();
        } catch (err) {
          error.textContent = err.message;
          upload.disabled = false;
          upload.textContent = url ? 'Change logo' : 'Upload logo';
        }
      },
    });
    const upload = h(
      'button',
      { type: 'button', onclick: () => input.click() },
      url ? 'Change logo' : 'Upload logo',
    );
    return h(
      'div',
      { class: 'logo-picker' },
      url
        ? h('img', { class: 'deposit-logo', src: url, alt: label })
        : h('span', { class: 'deposit-logo empty' }, label.slice(0, 2)),
      input,
      upload,
      url &&
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              set('');
              draw();
            },
          },
          'Remove',
        ),
    );
  };
  const move = (i, by) => {
    const [item] = page.methods.splice(i, 1);
    page.methods.splice(i + by, 0, item);
    draw();
  };
  const draw = () => {
    const methods = page.methods.map((method, i) =>
      h(
        'div',
        { class: 'method-row' },
        h('span', { class: 'muted method-no' }, String(i + 1)),
        logoPicker(
          method.logo,
          method.name || 'Logo',
          url => (method.logo = url),
        ),
        h('input', {
          value: method.name,
          maxlength: 40,
          required: true,
          'aria-label': `Payment method ${i + 1} name`,
          placeholder: 'Method name',
          oninput: e => (method.name = e.target.value),
        }),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              title: 'Move up',
              disabled: i === 0,
              onclick: () => move(i, -1),
            },
            '↑',
          ),
          h(
            'button',
            {
              type: 'button',
              title: 'Move down',
              disabled: i === page.methods.length - 1,
              onclick: () => move(i, 1),
            },
            '↓',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'danger',
              onclick: () => {
                page.methods.splice(i, 1);
                draw();
              },
            },
            'Delete',
          ),
        ),
      ),
    );
    const save = h(
      'button',
      { class: 'primary', disabled: busy },
      busy ? 'Saving…' : `Save ${name.toLowerCase()}`,
    );
    card.replaceChildren(
      h('h2', {}, name),
      h(
        'p',
        { class: 'muted small' },
        `Everything users see on the "${page.title}" page in the app. Write the texts in English, and again in Bangla and Hindi below: the app shows the user's language, or English when that box is empty. Changes show in the app after Save.`,
      ),
      h(
        'form',
        {
          onsubmit: async event => {
            event.preventDefault();
            busy = true;
            error.textContent = '';
            draw();
            try {
              await call('/admin/deposit-page', { kind, page });
              await reload();
              toast(`${name} saved`);
              render();
            } catch (err) {
              busy = false;
              draw();
              error.textContent = err.message;
            }
          },
        },
        h('h3', {}, 'English (main text)'),
        field('Page title', text('title', 60)),
        field(
          `How to ${kind} (steps shown in the first box)`,
          text('steps', 2000, 6),
        ),
        withdraw &&
          field(
            'Commission (%), taken automatically from every withdrawal. The app shows it under the amount.',
            commission,
          ),
        field(
          'WhatsApp number (the WhatsApp icon opens a chat with this number; leave empty to hide the icon)',
          text('whatsapp', 20),
        ),
        h('h3', {}, `Payment method logos (${page.methods.length} of 10)`),
        h('div', { class: 'method-list' }, methods),
        page.methods.length < 10 &&
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                page.methods.push({ name: '', logo: '' });
                draw();
              },
            },
            '+ Add payment method',
          ),
        h('h3', {}, 'Binance box'),
        field('Title', text('binanceTitle', 60)),
        field(
          withdraw
            ? 'How users get money by Binance'
            : 'How to send money by Binance',
          text('binanceText', 2000, 5),
        ),
        h(
          'div',
          { class: 'field' },
          'Binance logo (shown on the right of the box)',
          logoPicker(
            page.binanceLogo,
            'Binance',
            url => (page.binanceLogo = url),
          ),
        ),
        [
          ['bn', 'বাংলা (Bangla)'],
          ['hi', 'हिन्दी (Hindi)'],
        ].map(([lang, label]) =>
          h(
            'details',
            {
              class: 'field',
              open: Object.values(page.translations[lang]).some(v => v),
            },
            h('summary', {}, h('strong', {}, `${label} texts`)),
            field('Page title', translated(lang, 'title', 60)),
            field(`How to ${kind} (steps)`, translated(lang, 'steps', 2000, 6)),
            field('Binance box title', translated(lang, 'binanceTitle', 60)),
            field('Binance box text', translated(lang, 'binanceText', 2000, 5)),
          ),
        ),
        error,
        save,
      ),
    );
  };
  draw();
  return card;
}

// The app's sign-in page: the logo in the round badge, the line under it and
// the "Forgot password?" message, per language. Empty texts use the app's own.
function loginPageSettings() {
  const page = structuredClone(data.loginPage);
  const card = h('div', { class: 'card deposit-editor' });
  const error = h('div', { class: 'error', role: 'alert' });
  const languages = [
    ['en', 'English'],
    ['bn', 'বাংলা (Bangla)'],
    ['hi', 'हिन्दी (Hindi)'],
  ];
  const defaults = {
    en: {
      welcome: 'Sign in to your account',
      recoverTitle: 'Password recovery',
      recoverBody:
        'Contact the account admin with your mobile number. They can verify who you are and reset your password.',
    },
  };
  let busy = false;
  let uploading = '';
  const text = (lang, key, max, rows) =>
    h(rows ? 'textarea' : 'input', {
      value: page.texts[lang][key],
      maxlength: max,
      rows,
      placeholder: defaults[lang]?.[key] ?? 'Leave empty to use the app text',
      oninput: e => (page.texts[lang][key] = e.target.value),
    });
  // A logo preview with Upload and Remove buttons. id names the logo while it
  // uploads; set() stores the new address ('' brings back the app's icon).
  const logoPicker = (id, url, empty, round, set) => {
    const file = h('input', {
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
      hidden: true,
      onchange: async () => {
        const chosen = file.files[0];
        if (!chosen) return;
        error.textContent = '';
        uploading = id;
        draw();
        try {
          const { url: next } = await call('/admin/login-page/upload', {
            image: await imageData(chosen),
          });
          set(next);
          toast('Logo uploaded. Save the login page to show it in the app.');
        } catch (err) {
          error.textContent = err.message;
        }
        uploading = '';
        draw();
      },
    });
    const style = round ? 'login-logo' : 'deposit-logo';
    return h(
      'div',
      { class: 'logo-picker' },
      url
        ? h('img', { class: style, src: url, alt: id })
        : h('span', { class: `${style} empty` }, empty),
      file,
      h(
        'button',
        {
          type: 'button',
          disabled: !!uploading,
          onclick: () => file.click(),
        },
        uploading === id ? 'Uploading…' : url ? 'Change logo' : 'Upload logo',
      ),
      url &&
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              set('');
              draw();
            },
          },
          'Use default icon',
        ),
    );
  };
  const draw = () => {
    const save = h(
      'button',
      { class: 'primary', disabled: busy || !!uploading },
      busy ? 'Saving…' : 'Save login page',
    );
    card.replaceChildren(
      h('h2', {}, 'Login page'),
      h(
        'p',
        { class: 'muted small' },
        'The logo and texts on the app sign-in page. Leave a text empty to use the built-in text for that language. Changes show in the app after Save (reopen the sign-in page).',
      ),
      h(
        'form',
        {
          onsubmit: async event => {
            event.preventDefault();
            busy = true;
            error.textContent = '';
            draw();
            try {
              await call('/admin/login-page', { page });
              await reload();
              toast('Login page saved');
              render();
            } catch (err) {
              busy = false;
              draw();
              error.textContent = err.message;
            }
          },
        },
        h(
          'div',
          { class: 'field' },
          'Logo (shown in the round badge; a square JPEG, PNG or WebP up to 2 MB)',
          logoPicker(
            'Logo',
            page.logo,
            'Default',
            true,
            url => (page.logo = url),
          ),
        ),
        h('h3', {}, '"Or sign in with" button logos'),
        Object.keys(page.socialLogos).map(name =>
          h(
            'div',
            { class: 'field' },
            name,
            logoPicker(
              name,
              page.socialLogos[name],
              name.slice(0, 2),
              false,
              url => (page.socialLogos[name] = url),
            ),
          ),
        ),
        languages.map(([lang, label]) => [
          h('h3', {}, label),
          field('Text under the logo', text(lang, 'welcome', 60)),
          field('"Forgot password?" title', text(lang, 'recoverTitle', 60)),
          field(
            '"Forgot password?" message',
            text(lang, 'recoverBody', 500, 3),
          ),
        ]),
        error,
        save,
      ),
    );
  };
  draw();
  return card;
}

// The LEARN section: five cards, each with a picture, title, short
// description and the text of the page it opens. Cards without a title are
// hidden in the app.
function learnSettings() {
  const learn = structuredClone(data.learn);
  const form = h('div');
  const error = h('div', { class: 'error', role: 'alert' });
  let busy = false;
  let uploading = -1;
  const input = (card, key, max, rows, placeholder) =>
    h(rows ? 'textarea' : 'input', {
      value: card[key],
      maxlength: max,
      rows,
      placeholder,
      oninput: e => (card[key] = e.target.value),
    });
  const picture = (card, i) => {
    const file = h('input', {
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
      hidden: true,
      onchange: async () => {
        const chosen = file.files[0];
        if (!chosen) return;
        error.textContent = '';
        uploading = i;
        draw();
        try {
          const { url } = await call('/admin/learn/upload', {
            image: await imageData(chosen),
          });
          card.image = url;
          toast('Picture uploaded. Save to show it in the app.');
        } catch (err) {
          error.textContent = `Card ${i + 1}: ${err.message}`;
        }
        uploading = -1;
        draw();
      },
    });
    return h(
      'div',
      { class: 'learn-picture' },
      card.image
        ? h('img', { src: card.image, alt: `Card ${i + 1} picture` })
        : h('span', { class: 'learn-picture-empty' }, 'No picture'),
      file,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            type: 'button',
            disabled: uploading !== -1,
            onclick: () => file.click(),
          },
          uploading === i
            ? 'Uploading…'
            : card.image
            ? 'Change picture'
            : 'Upload picture',
        ),
        card.image &&
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                card.image = '';
                draw();
              },
            },
            'Remove',
          ),
      ),
    );
  };
  const draw = () => {
    const cards = learn.cards.map((card, i) =>
      h(
        'div',
        { class: 'card learn-card' },
        h(
          'div',
          { class: 'learn-card-head' },
          h('h2', {}, `Card ${i + 1}`),
          h(
            'span',
            { class: 'muted small' },
            card.title.trim() ? 'Shown in the app' : 'Hidden (no title)',
          ),
          (card.title || card.summary || card.body || card.image) &&
            h(
              'button',
              {
                type: 'button',
                class: 'danger',
                onclick: () => {
                  if (!confirm(`Clear card ${i + 1}? Save to apply.`)) return;
                  learn.cards[i] = {
                    title: '',
                    summary: '',
                    body: '',
                    image: '',
                  };
                  draw();
                },
              },
              'Clear card',
            ),
        ),
        h(
          'div',
          { class: 'learn-card-body' },
          picture(card, i),
          h(
            'div',
            { class: 'learn-fields' },
            field('Title', input(card, 'title', 80)),
            field(
              'Short description (shown on the card)',
              input(card, 'summary', 200, 2),
            ),
          ),
        ),
        field(
          'Page text (shown when the user taps the card; Enter starts a new line)',
          input(card, 'body', 5000, 8),
        ),
      ),
    );
    form.replaceChildren(
      h(
        'form',
        {
          onsubmit: async event => {
            event.preventDefault();
            busy = true;
            error.textContent = '';
            draw();
            try {
              await call('/admin/learn', { learn });
              await reload();
              toast('Learn section saved');
              render();
            } catch (err) {
              busy = false;
              draw();
              error.textContent = err.message;
            }
          },
        },
        h(
          'div',
          { class: 'card' },
          field(
            'Section name (shown above the cards)',
            input(learn, 'heading', 40),
          ),
        ),
        cards,
        h(
          'div',
          { class: 'learn-save' },
          error,
          h(
            'button',
            { class: 'primary', disabled: busy || uploading !== -1 },
            busy ? 'Saving…' : 'Save Learn section',
          ),
        ),
      ),
    );
  };
  draw();
  return form;
}

// Live chat: the open conversation, kept so polling can add new messages in place.
const chatState = { userId: null, lastId: 0, list: null, box: null };
const chatUnread = () =>
  (data?.chats ?? []).reduce((n, chat) => n + chat.unread, 0);
function chatUserFromHash() {
  const [page, id] = location.hash.slice(1).split('/');
  return page === 'support' && id !== undefined && id !== ''
    ? Number(id)
    : null;
}
const chatName = chat =>
  chat?.name || chat?.phone || `User #${chat?.userId ?? ''}`;
function chatListItems() {
  if (!data.chats.length)
    return [
      h(
        'div',
        { class: 'empty' },
        'No chats yet. When a user sends a message it appears here.',
      ),
    ];
  return data.chats.map(chat =>
    h(
      'a',
      {
        href: '#support/' + chat.userId,
        class: 'chat-item' + (chat.unread ? ' unread' : ''),
        'aria-current': chat.userId === chatState.userId ? 'true' : undefined,
      },
      avatar(chatName(chat)),
      h(
        'div',
        { class: 'chat-item-text' },
        h(
          'div',
          { class: 'chat-item-top' },
          h('b', {}, chatName(chat)),
          h('span', { class: 'muted small' }, when(chat.time)),
        ),
        chat.ended
          ? h(
              'div',
              { class: 'muted small chat-preview' },
              h('span', { class: 'chat-ended-tag' }, 'Chat ended'),
            )
          : h(
              'div',
              { class: 'muted small chat-preview' },
              (chat.lastSender === 'support' ? 'You: ' : '') + chat.last,
            ),
      ),
      chat.unread ? h('span', { class: 'count' }, chat.unread) : null,
    ),
  );
}
const bubble = message =>
  message.ended
    ? h(
        'div',
        { class: 'chat-ended' },
        h(
          'span',
          {},
          `Chat ended${message.author ? ' by ' + message.author : ''} · ${when(
            message.time,
          )}`,
        ),
      )
    : h(
        'div',
        { class: 'bubble ' + (message.sender === 'user' ? 'theirs' : 'mine') },
        message.author === 'Auto reply' &&
          h('div', { class: 'bubble-tag' }, 'Auto reply'),
        message.fileType === 'image' &&
          h(
            'a',
            { href: message.file, target: '_blank', rel: 'noopener' },
            h('img', {
              class: 'bubble-photo',
              src: message.file,
              alt: 'Photo',
            }),
          ),
        message.fileType === 'pdf' &&
          h(
            'a',
            {
              class: 'bubble-file',
              href: message.file,
              target: '_blank',
              rel: 'noopener',
            },
            icon('audit'),
            message.fileName || 'Document.pdf',
          ),
        message.text && h('div', { class: 'bubble-text' }, message.text),
        h('div', { class: 'bubble-time' }, when(message.time)),
      );
const chatEmojis =
  '😀 😁 😂 🤣 😊 😍 🥰 😘 😎 🤔 😅 😢 😭 😡 😱 🙄 😴 🤗 🙏 👍 👎 👌 ✌️ 👏 🙌 💪 🤝 👋 ❤️ 💔 🔥 ⭐ 🎉 ✅ ❌ ⚠️ 💰 💵 📈 📉'.split(
    ' ',
  );
const fileAsBase64 = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(Error('Could not read that file'));
    reader.readAsDataURL(file);
  });
function appendMessages(messages) {
  const box = chatState.box;
  if (!box) return;
  const fresh = messages.filter(m => m.id > chatState.lastId);
  if (!fresh.length) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.querySelector('.chat-empty')?.remove();
  box.append(...fresh.map(bubble));
  chatState.lastId = fresh[fresh.length - 1].id;
  if (atBottom || fresh.some(m => m.sender === 'support'))
    box.scrollTop = box.scrollHeight;
}
function setNavCount(page, n) {
  const link = app.querySelector(`nav a[href="#${page}"]`);
  if (!link) return;
  link.querySelector('.count')?.remove();
  if (n) link.append(h('span', { class: 'count' }, n));
}
async function chatPane(userId) {
  const result = await call(`/admin/chat?userId=${userId}`);
  const chat = data.chats.find(c => c.userId === userId);
  if (chat) chat.unread = 0;
  chatState.lastId = 0;
  chatState.box = h(
    'div',
    { class: 'chat-messages' },
    result.messages.length
      ? []
      : h('div', { class: 'chat-empty muted' }, 'No messages yet.'),
  );
  appendMessages(result.messages);
  let requestId = token();
  const input = h('textarea', {
    rows: 2,
    maxlength: 2000,
    placeholder: 'Type a reply… (Enter to send, Shift+Enter for a new line)',
    onkeydown: e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    },
  });
  const button = h(
    'button',
    { class: 'primary', 'aria-label': 'Send reply' },
    icon('send'),
    'Send',
  );
  const form = h(
    'form',
    {
      class: 'chat-compose',
      onsubmit: async e => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text || button.disabled) return;
        button.disabled = true;
        try {
          const reply = await call('/admin/chat', {
            userId,
            text,
            requestId,
            after: chatState.lastId,
          });
          appendMessages(reply.messages);
          input.value = '';
          requestId = token();
        } catch (err) {
          toast(err.message);
        }
        button.disabled = false;
        input.focus();
      },
    },
    h(
      'div',
      { class: 'chat-tools' },
      h(
        'button',
        {
          type: 'button',
          class: 'ghost',
          title: 'Emoji',
          'aria-label': 'Emoji',
          onclick: () => emojiPanel.toggleAttribute('hidden'),
        },
        '😊',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'ghost',
          title: 'Attach a photo or PDF (up to 2 MB)',
          'aria-label': 'Attach a photo or PDF',
          onclick: () => picker.click(),
        },
        '📎',
      ),
    ),
    input,
    button,
  );
  const emojiPanel = h(
    'div',
    { class: 'emoji-panel', hidden: true },
    chatEmojis.map(emoji =>
      h(
        'button',
        {
          type: 'button',
          class: 'plain',
          onclick: () => {
            const at = input.selectionStart ?? input.value.length;
            input.value =
              input.value.slice(0, at) + emoji + input.value.slice(at);
            input.focus();
            input.selectionStart = input.selectionEnd = at + emoji.length;
          },
        },
        emoji,
      ),
    ),
  );
  const picker = h('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp,application/pdf',
    hidden: true,
    onchange: async () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) return toast('Send a file up to 2 MB');
      button.disabled = true;
      try {
        const reply = await call('/admin/chat', {
          userId,
          text: '',
          file: { data: await fileAsBase64(file), name: file.name },
          requestId: token(),
          after: chatState.lastId,
        });
        appendMessages(reply.messages);
      } catch (err) {
        toast(err.message);
      }
      button.disabled = false;
    },
  });
  setTimeout(() => {
    chatState.box.scrollTop = chatState.box.scrollHeight;
    input.focus();
  });
  const endButton = h(
    'button',
    {
      type: 'button',
      class: 'danger chat-end',
      title: 'End this chat',
      onclick: () =>
        ask({
          title: 'End this chat?',
          text: `${chatName(
            chat ?? { userId },
          )} sees "Chat ended" in the app. If they write again, a new chat starts and the welcome auto reply goes out again.`,
          action: 'End chat',
          danger: true,
          submit: () => call('/admin/chat', { userId, end: true }),
        }),
    },
    'End chat',
  );
  return h(
    'div',
    { class: 'chat-pane' },
    h(
      'div',
      { class: 'chat-head' },
      avatar(chatName(chat ?? { userId })),
      h(
        'div',
        { class: 'chat-head-who' },
        h('b', {}, chatName(chat ?? { userId })),
        h(
          'div',
          { class: 'muted small' },
          [chat?.phone, chat?.email].filter(Boolean).join(' · ') ||
            `User #${userId}`,
        ),
      ),
      result.messages.length > 0 &&
        !result.messages[result.messages.length - 1].ended &&
        endButton,
    ),
    chatState.box,
    emojiPanel,
    picker,
    form,
  );
}
function editAutoReply() {
  const auto = data.chatAuto ?? { enabled: false, welcome: '', rules: '' };
  ask({
    title: 'Auto replies',
    text: 'Sent instantly when a user writes. The welcome message goes out on a first message, or after 6 hours of quiet. Keyword replies go out when a message contains a keyword.',
    action: 'Save',
    fields: [
      {
        name: 'enabled',
        label: 'Send auto replies',
        type: 'checkbox',
        value: auto.enabled,
      },
      {
        name: 'welcome',
        label: 'Welcome message (leave empty for none)',
        value: auto.welcome,
        multiline: true,
        max: 1000,
      },
      {
        name: 'rules',
        label:
          'Keyword replies, one per line: keyword, other keyword = reply. Example: deposit, ডিপোজিট = Open Wallet and tap Deposit.',
        value: auto.rules,
        multiline: true,
        max: 4000,
      },
    ],
    submit: values => call('/admin/chat/auto', values),
  });
}
const noticeRecipient = (id, name, email) =>
  [name, email || `User #${id}`].filter(Boolean).join(' · ');

function chooseNoticeRecipient() {
  const query = h('input', {
    type: 'search',
    required: true,
    minlength: 2,
    maxlength: 254,
    autofocus: true,
    oninput: () => {
      results.replaceChildren();
      status.textContent = '';
      error.textContent = '';
    },
  });
  const results = h('div', { class: 'notice-recipients' });
  const status = h('p', { class: 'muted', role: 'status' });
  const error = h('div', { class: 'error', role: 'alert' });
  const searchButton = h('button', { class: 'primary' }, 'Search');
  dialog.replaceChildren(
    h(
      'form',
      {
        onsubmit: async event => {
          event.preventDefault();
          searchButton.disabled = true;
          query.disabled = true;
          results.replaceChildren();
          status.textContent = 'Searching…';
          error.textContent = '';
          const term = query.value.trim();
          try {
            const { recipients } = await call(
              '/admin/notices?q=' + encodeURIComponent(term),
            );
            status.textContent = recipients.length ? '' : 'No matching users.';
            results.replaceChildren(
              ...recipients.map(user =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'ghost',
                    onclick: () => {
                      dialog.close();
                      sendNotice(user);
                    },
                  },
                  noticeRecipient(user.id, user.name, user.email),
                ),
              ),
            );
          } catch (err) {
            status.textContent = '';
            error.textContent = err.message;
          } finally {
            query.disabled = false;
            searchButton.disabled = false;
          }
        },
      },
      h('h2', {}, 'Choose a notification recipient'),
      field('Search by name, email or phone', query),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { type: 'button', class: 'ghost', onclick: () => dialog.close() },
          'Cancel',
        ),
        searchButton,
      ),
      status,
      error,
      results,
    ),
  );
  dialog.showModal();
}

function sendNotice(recipient) {
  ask({
    title: recipient
      ? 'Send a notification to one user'
      : 'Send a notification to all users',
    text: recipient
      ? `To ${noticeRecipient(recipient.id, recipient.name, recipient.email)}. This user will see it under the bell icon.`
      : 'Every user sees it in the app under the bell icon.',
    action: recipient ? 'Send to this user' : 'Send to all users',
    fields: [
      { name: 'title', label: 'Title', max: 120 },
      { name: 'body', label: 'Message', multiline: true, max: 1000 },
    ],
    submit: (values, requestId) =>
      call('/admin/notice', { ...values, requestId, recipientId: recipient?.id }),
  });
}
function deleteNotice(notice) {
  ask({
    title: 'Delete this notification?',
    text: `"${notice.title}" will no longer be shown to users.`,
    action: 'Delete',
    danger: true,
    submit: () => call('/admin/notice', { deleteId: notice.id }),
  });
}

// Referral commission: a fixed USDT amount for a referred user's approved
// deposit, and a daily percentage of team deposits for big referrers.
function referralSettingsForm() {
  const settings = data.referralSettings;
  const bonus = h('input', {
    value: plain(settings.depositBonus, 'USDT'),
    inputmode: 'decimal',
  });
  const mode = h(
    'select',
    {},
    h(
      'option',
      { value: 'first', selected: settings.depositMode === 'first' },
      'First approved deposit only',
    ),
    h(
      'option',
      { value: 'every', selected: settings.depositMode === 'every' },
      'Every approved deposit',
    ),
  );
  const min = h('input', {
    value: String(settings.dailyMin),
    inputmode: 'numeric',
  });
  const rate = h('input', {
    value: String(settings.dailyRate / 100),
    inputmode: 'decimal',
  });
  const error = h('div', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary' }, 'Save commission');
  return h(
    'form',
    {
      class: 'card',
      onsubmit: async e => {
        e.preventDefault();
        error.textContent = '';
        const depositBonus = parse(bonus.value, 'USDT');
        if (!(depositBonus >= 0))
          return (error.textContent =
            'Enter the deposit commission in USDT, such as 2 or 0.5.');
        const dailyMin = Number(min.value.trim());
        if (!/^\d+$/.test(min.value.trim()) || dailyMin < 1)
          return (error.textContent =
            'Enter how many referred users with a deposit are needed (1 or more).');
        const percent = rate.value.trim();
        if (!/^\d+(\.\d{1,2})?$/.test(percent))
          return (error.textContent =
            'Enter the daily commission in percent with up to two decimals, such as 1 or 0.25.');
        const referral = {
          depositBonus,
          depositMode: mode.value,
          dailyMin,
          dailyRate: Math.round(Number(percent) * 100),
        };
        button.disabled = true;
        try {
          await call('/admin/referral', { referral });
          toast('Referral commission saved');
          await reload();
          render();
        } catch (err) {
          button.disabled = false;
          error.textContent = err.message;
        }
      },
    },
    h('h2', {}, 'Referral commission'),
    h(
      'p',
      { class: 'muted' },
      "Commission is paid in USDT into the referrer's wallet as income. Enter 0 to turn a commission off.",
    ),
    h('h3', {}, 'Deposit commission'),
    field('Commission per approved deposit (USDT)', bonus),
    field('Pay commission on', mode),
    h('h3', {}, 'Daily commission'),
    field('Referred users with a deposit needed', min),
    field('Daily commission (% of their total deposits)', rate),
    h(
      'p',
      { class: 'muted small' },
      'Paid once a day (Dhaka time) to every referrer with at least this many referred users who have deposited. Example: 50 users with 5,000 USDT in deposits at 1% earn 50 USDT a day.',
    ),
    error,
    button,
  );
}

function referrerCell(r) {
  if (r.referrerId)
    return h(
      'div',
      { class: 'who' },
      avatar(r.referrerName || r.referrerPhone),
      h(
        'div',
        {},
        h('a', { href: `#user/${r.referrerId}` }, r.referrerName || 'User'),
        h(
          'div',
          { class: 'muted small' },
          `Refer code ${r.referrerCode || '–'} · ${r.referrerPhone || '–'}`,
        ),
      ),
    );
  return h(
    'div',
    {},
    /^\d+$/.test(r.code) ? 'Deleted account' : 'Promo code',
    h('div', { class: 'muted small' }, r.code),
  );
}

const views = {
  overview() {
    const sum = k => data.summary.wallets[currency][k];
    return [
      head('Overview', fxChips(), segment()),
      h(
        'div',
        { class: 'cards' },
        stat('Total demo balance', money(sum('balance')), true),
        stat('Simulated deposits', money(sum('deposit'))),
        stat('Trading P/L', money(sum('profit'), currency, true)),
        stat('Reserved', money(sum('reserved'))),
        stat('Withdrawn', money(sum('withdrawn'))),
      ),
      h(
        'div',
        { class: 'cards' },
        stat('Accounts', data.summary.accounts),
        stat('Blocked', data.summary.blocked),
        can('deposits') &&
          stat('Pending deposits', data.pendingDeposits.length),
        can('withdrawals') && stat('Pending withdrawals', data.pending.length),
        stat('Trade rate', rateText(data.rate)),
      ),
      can('deposits') &&
        h(
          'div',
          { class: 'card' },
          h('h2', {}, 'Pending deposits'),
          reviewTable(data.pendingDeposits.slice(0, 5), 'Deposits'),
        ),
      can('withdrawals') &&
        h(
          'div',
          { class: 'card' },
          h('h2', {}, 'Pending withdrawals'),
          reviewTable(data.pending.slice(0, 5), 'Withdrawals'),
        ),
      can('audit') &&
        h(
          'div',
          { class: 'card' },
          h('h2', {}, 'Recent admin changes'),
          auditTable(data.audit.slice(0, 5)),
        ),
    ];
  },
  referrals() {
    const list = data.referrals ?? [];
    const byReferrer = new Map();
    for (const r of list) {
      if (!r.referrerId) continue;
      const entry = byReferrer.get(r.referrerId) ?? { ...r, count: 0, last: 0 };
      entry.count++;
      entry.last = Math.max(entry.last, r.time);
      byReferrer.set(r.referrerId, entry);
    }
    const top = [...byReferrer.values()].sort(
      (a, b) => b.count - a.count || b.last - a.last,
    );
    const teams = new Map(
      (data.referralTeams ?? []).map(t => [t.referrerId, t]),
    );
    const payouts = data.referralPayouts ?? [];
    const settings = data.referralSettings;
    const paidTotal = payouts.reduce((sum, p) => sum + p.amount, 0);
    return [
      head(
        'Referrals',
        h(
          'button',
          {
            onclick: () =>
              csv('referrals.csv', [
                [
                  'new user id',
                  'name',
                  'phone',
                  'joined',
                  'code',
                  'referrer id',
                  'referrer name',
                ],
                ...list.map(r => [
                  r.id,
                  r.name,
                  r.phone,
                  new Date(r.time).toISOString(),
                  r.code,
                  r.referrerId ?? '',
                  r.referrerName ?? '',
                ]),
              ]),
          },
          icon('download'),
          'Export CSV',
        ),
      ),
      h(
        'div',
        { class: 'cards' },
        stat('Referred accounts', String(list.length), true),
        stat('Users who referred', String(top.length)),
        stat(
          'Promo code sign-ups',
          String(list.filter(r => !/^\d+$/.test(r.code)).length),
        ),
        stat('Commission paid', money(paidTotal, 'USDT')),
      ),
      can('settings') && settings && referralSettingsForm(),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Top referrers'),
        table(
          [
            ['Referrer'],
            ['Phone'],
            ['Referred', 1],
            ['Deposited', 1],
            ['Team deposits', 1],
            ['Commission earned', 1],
            ['Last referral'],
          ],
          top.map(r => {
            const team = teams.get(r.referrerId);
            const daily =
              settings?.dailyRate > 0 &&
              (team?.active ?? 0) >= settings.dailyMin;
            return h(
              'tr',
              {
                class: 'link',
                onclick: () => (location.hash = `user/${r.referrerId}`),
              },
              td(referrerCell(r)),
              td(r.referrerPhone || '–'),
              td(String(r.count), 1),
              td(
                `${team?.active ?? 0}${
                  settings ? ` / ${settings.dailyMin}` : ''
                }${daily ? ' · daily' : ''}`,
                1,
              ),
              td(money(team?.deposit ?? 0, 'USDT'), 1),
              td(money(team?.earned ?? 0, 'USDT'), 1),
              td(when(r.last)),
            );
          }),
          'No one has referred a user yet.',
        ),
      ),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'All referred accounts'),
        table(
          [['New user'], ['Phone'], ['Joined'], ['Referred by']],
          list.map(r =>
            h(
              'tr',
              {},
              td(
                h(
                  'div',
                  { class: 'who' },
                  avatar(r.name || r.phone),
                  h(
                    'div',
                    {},
                    h('a', { href: `#user/${r.id}` }, r.name || 'User'),
                    h(
                      'div',
                      { class: 'muted small' },
                      `Refer code ${r.referCode || '–'}`,
                    ),
                  ),
                ),
              ),
              td(r.phone || '–'),
              td(when(r.time)),
              td(referrerCell(r)),
            ),
          ),
          'No accounts were opened with a referral code yet.',
        ),
      ),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Commission payouts'),
        table(
          [['Paid'], ['Referrer'], ['For'], ['Amount', 1]],
          payouts.map(p =>
            h(
              'tr',
              {},
              td(when(p.time)),
              td(
                h(
                  'a',
                  { href: `#user/${p.referrerId}` },
                  p.referrerName || `User #${p.referrerId}`,
                ),
              ),
              td(
                p.kind === 'deposit'
                  ? `Deposit by ${
                      p.referredName || `User #${p.referredId}`
                    } · ${money(p.base, 'USDT')}`
                  : `Daily · ${p.count} users · ${money(
                      p.base,
                      'USDT',
                    )} team deposits`,
              ),
              td(money(p.amount, 'USDT'), 1),
            ),
          ),
          'No referral commission has been paid yet.',
        ),
      ),
    ];
  },
  users() {
    const box = h('div');
    const filter = () => {
      const q = search.toLowerCase();
      const list = data.users.filter(u =>
        [u.name, u.email, u.phone, u.referCode, '#' + u.id].some(v =>
          (v || '').toLowerCase().includes(q),
        ),
      );
      box.replaceChildren(
        table(
          [
            ['User'],
            ['Phone'],
            ['Joined'],
            ['Status'],
            ['P/L', 1],
            ['Balance', 1],
          ],
          list.map(u => {
            const w = u.wallets[currency];
            return h(
              'tr',
              {
                class: 'link',
                onclick: () => (location.hash = `user/${u.id}`),
              },
              td(
                h(
                  'div',
                  { class: 'who' },
                  avatar(u.name || u.email),
                  h(
                    'div',
                    {},
                    h('a', { href: `#user/${u.id}` }, u.name || u.email),
                    h(
                      'div',
                      { class: 'muted small' },
                      u.id
                        ? [u.referCode && 'Code ' + u.referCode, u.email]
                            .filter(Boolean)
                            .join(' · ')
                        : 'Sample data',
                    ),
                  ),
                ),
              ),
              td(u.phone || '–'),
              td(u.time ? when(u.time) : '–'),
              td(
                pill(u.deleted ? 'deleted' : u.blocked ? 'blocked' : 'active'),
              ),
              td(
                money(w.netProfit, currency, true),
                1,
                w.netProfit < 0 ? 'neg' : 'pos',
              ),
              td(money(w.balance), 1),
            );
          }),
          'No matching users.',
        ),
      );
    };
    filter();
    return [
      head(
        'Users',
        segment(),
        h(
          'button',
          {
            onclick: () =>
              csv('users.csv', [
                [
                  'id',
                  'name',
                  'email',
                  'phone',
                  'status',
                  ...currencies.map(c => c + ' balance'),
                ],
                ...data.users.map(u => [
                  u.id,
                  u.name,
                  u.email,
                  u.phone,
                  u.deleted ? 'deleted' : u.blocked ? 'blocked' : 'active',
                  ...currencies.map(c =>
                    Number(plain(u.wallets[c].balance, c)),
                  ),
                ]),
              ]),
          },
          icon('download', 16),
          'Export CSV',
        ),
      ),
      h('input', {
        class: 'search input-search',
        type: 'search',
        placeholder: 'Search name, email or phone',
        'aria-label': 'Search users',
        value: search,
        oninput: e => {
          search = e.target.value;
          filter();
        },
      }),
      h('div', { class: 'card' }, box),
    ];
  },
  deposits: () => reviewPage('Deposits', data.pendingDeposits),
  withdrawals: () => reviewPage('Withdrawals', data.pending),
  async support() {
    chatState.userId = chatUserFromHash();
    chatState.box = null;
    chatState.list = h('div', { class: 'chat-list' }, chatListItems());
    const pane =
      chatState.userId === null
        ? h(
            'div',
            { class: 'chat-pane chat-pick muted' },
            data.chats.length
              ? 'Choose a chat on the left to read and reply.'
              : 'Messages from users will appear here.',
          )
        : await chatPane(chatState.userId);
    // Opening a chat marks it read, so refresh the list's counts.
    chatState.list.replaceChildren(...chatListItems());
    return [
      head(
        'Live chat',
        h(
          'span',
          { class: 'pill ' + (data.chatAuto?.enabled ? 'active' : 'pending') },
          data.chatAuto?.enabled ? 'Auto reply on' : 'Auto reply off',
        ),
        h('button', { onclick: editAutoReply }, 'Auto replies'),
      ),
      h('div', { class: 'card chat' }, chatState.list, pane),
    ];
  },
  learn: () => [
    head('Learn'),
    h(
      'p',
      { class: 'muted' },
      'The LEARN section on the app dashboard: five cards with a picture, a title and a short description. Tapping a card opens a page with the picture, the title and the page text.',
    ),
    learnSettings(),
  ],
  notifications() {
    const canSendDirect = can('users');
    return [
      head(
        'Notifications',
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            { class: canSendDirect ? 'ghost' : 'primary', onclick: () => sendNotice() },
            'Send to all users',
          ),
          canSendDirect &&
            h(
              'button',
              { class: 'primary', onclick: chooseNoticeRecipient },
              icon('plus'),
              'Send to one user',
            ),
        ),
      ),
      h(
        'div',
        { class: 'card' },
        table(
          [['Title'], ['Message'], ['Recipient'], ['Sent'], ['By'], ['']],
          data.notices.map(notice =>
            h(
              'tr',
              {},
              td(h('b', {}, notice.title)),
              td(h('div', { class: 'message' }, notice.body)),
              td(
                notice.recipientId == null
                  ? 'All users'
                  : noticeRecipient(
                      notice.recipientId,
                      notice.recipientName,
                      notice.recipientEmail,
                    ),
              ),
              td(when(notice.time)),
              td(notice.author),
              td(
                h(
                  'button',
                  { class: 'ghost', onclick: () => deleteNotice(notice) },
                  'Delete',
                ),
              ),
            ),
          ),
          'No notifications sent yet.',
        ),
      ),
    ];
  },
  managers() {
    return [
      head(
        'Managers and permissions',
        h(
          'button',
          { class: 'primary', onclick: () => editManager() },
          icon('plus', 16),
          'Create manager',
        ),
      ),
      h(
        'div',
        { class: 'card' },
        table(
          [['Email'], ['Role'], ['Permissions'], ['Status'], ['']],
          data.managers.map(manager =>
            h(
              'tr',
              {},
              td(manager.email),
              td('Manager'),
              td(
                manager.permissions.map(p => permissionLabels[p]).join(', ') ||
                  'No permissions',
              ),
              td(pill(manager.active ? 'active' : 'blocked')),
              td(h('button', { onclick: () => editManager(manager) }, 'Edit')),
            ),
          ),
          'No managers yet.',
        ),
      ),
    ];
  },
  trading() {
    const input = h('input', {
      value: String(data.rate / 100),
      inputmode: 'decimal',
      disabled: data.rateChangedToday,
    });
    const error = h('div', { class: 'error', role: 'alert' });
    const apply = h('input', {
      type: 'checkbox',
      checked: true,
      disabled: data.rateChangedToday,
    });
    return [
      head('Trade rate'),
      h(
        'div',
        { class: 'cols' },
        h(
          'div',
          { class: 'card stat dark' },
          h('span', { class: 'muted' }, 'Current simulation rate'),
          h('span', { class: 'rate' }, rateText(data.rate)),
          h(
            'p',
            { class: 'muted' },
            'Applies equally to every user. Users see it before they confirm a demo trade.',
          ),
        ),
        h(
          'form',
          {
            class: 'card',
            onsubmit: async e => {
              e.preventDefault();
              error.textContent = '';
              if (!/^[+-]?\d+(\.\d{1,2})?$/.test(input.value.trim()))
                return (error.textContent =
                  'Enter a rate with up to two decimals.');
              try {
                const saved = await call('/admin/rate', {
                  rate: Math.round(Number(input.value) * 100),
                  apply: apply.checked,
                  requestId: token(),
                });
                const r = saved.autoTrade;
                toast(
                  r
                    ? `Rate updated · auto trade: ${r.users} wallets, ${money(
                        r.total,
                        'BDT',
                        true,
                      )}`
                    : 'Rate updated',
                );
                await reload();
                render();
              } catch (err) {
                error.textContent = err.message;
              }
            },
          },
          h('h2', {}, 'Change rate'),
          h(
            'p',
            { class: 'muted' },
            data.rateChangedToday
              ? 'Today’s rate is locked. You can change it after midnight in Dhaka.'
              : 'The rate can change once per calendar day in Dhaka.',
          ),
          field('Percent, −100 to 100', input),
          h(
            'label',
            { class: 'check' },
            apply,
            ' Apply to all users now (auto trade at the new rate)',
          ),
          error,
          h(
            'button',
            { class: 'primary', disabled: data.rateChangedToday },
            'Save rate',
          ),
        ),
        exchangeForm(),
      ),
      h(
        'div',
        { class: 'cols trade-details' },
        rateHistoryTable(data.rateHistory),
        autoTradeCard(),
      ),
    ];
  },
  settings() {
    const s = data.settings;
    const name = h('input', { value: s.name, maxlength: 40 });
    const chartTitle = h('input', {
      value: s.chartTitle ?? '',
      maxlength: 40,
      placeholder: 'Our Performance',
    });
    const traderVisible = h('input', {
      type: 'checkbox',
      checked: s.traderVisible,
    });
    const traderStatsVisible = h('input', {
      type: 'checkbox',
      checked: s.traderStatsVisible !== false,
    });
    // Empty keeps the user's own numbers in the app.
    const winRate = h('input', {
      value: s.traderStats?.winRate ?? '',
      inputmode: 'numeric',
      placeholder: 'Automatic',
    });
    const tradeCount = h('input', {
      value: s.traderStats?.trades ?? '',
      inputmode: 'numeric',
      placeholder: 'Automatic',
    });
    const whole = (input, max) => {
      const text = input.value.trim();
      if (!text) return null;
      if (!/^\d+$/.test(text) || Number(text) > max) return NaN;
      return Number(text);
    };
    const depositNote = h('textarea', {
      rows: 4,
      maxlength: 1000,
      value: s.instructions.deposit,
    });
    const withdrawalNote = h('textarea', {
      rows: 4,
      maxlength: 1000,
      value: s.instructions.withdraw,
    });
    const code = h(
      'select',
      {},
      currencies.map(c => h('option', { value: c }, c)),
    );
    code.value = s.currency;
    const toggles = Object.fromEntries(
      Object.keys(s.features).map(f => [
        f,
        h('input', { type: 'checkbox', checked: s.features[f] }),
      ]),
    );
    const presets = Object.fromEntries(
      currencies.map(c => [
        c,
        h('input', { value: s.presets[c].map(v => plain(v, c)).join(', ') }),
      ]),
    );
    const error = h('div', { class: 'error', role: 'alert' });
    return [
      head('App settings'),
      h(
        'form',
        {
          class: 'card',
          onsubmit: async e => {
            e.preventDefault();
            error.textContent = '';
            const traderStats = {
              winRate: whole(winRate, 100),
              trades: whole(tradeCount, 1000000),
            };
            if (Number.isNaN(traderStats.winRate))
              return (error.textContent =
                'Enter a win rate from 0 to 100, or leave it empty.');
            if (Number.isNaN(traderStats.trades))
              return (error.textContent =
                'Enter a whole number of trades, or leave it empty.');
            try {
              await call('/admin/settings', {
                previousSettings: s,
                requestId: token(),
                settings: {
                  name: name.value,
                  currency: code.value,
                  traderVisible: traderVisible.checked,
                  traderStatsVisible: traderStatsVisible.checked,
                  traderStats,
                  chartTitle: chartTitle.value,
                  instructions: {
                    deposit: depositNote.value,
                    withdraw: withdrawalNote.value,
                  },
                  features: Object.fromEntries(
                    Object.entries(toggles).map(([k, t]) => [k, t.checked]),
                  ),
                  presets: Object.fromEntries(
                    currencies.map(c => [
                      c,
                      presets[c].value.split(',').map(v => parse(v, c)),
                    ]),
                  ),
                },
              });
              toast('Settings saved');
              await reload();
              render();
            } catch (err) {
              error.textContent = err.message;
            }
          },
        },
        h(
          'div',
          { class: 'cols' },
          h(
            'div',
            { class: 'form' },
            h('h2', {}, 'General'),
            field('App name', name),
            field(
              'Trading desk chart title (default: "Our Performance"). The "Simulated" badge always appears.',
              chartTitle,
            ),
            field('Default currency', code),
            Object.entries(toggles).map(([f, t]) =>
              h(
                'label',
                { class: 'check' },
                {
                  deposit: 'Deposits',
                  withdraw: 'Withdrawals',
                  trade: 'Trading',
                }[f] + ' enabled',
                t,
              ),
            ),
          ),
          h(
            'div',
            { class: 'form' },
            h('h2', {}, 'Deposit presets'),
            h(
              'p',
              { class: 'muted small' },
              'Up to 8 different amounts per currency, separated by commas, such as 500, 1000, 2000, 3000, 10000, 20000.',
            ),
            currencies.map(c => field(c, presets[c])),
          ),
        ),
        h('h2', {}, 'Payment instructions'),
        field('Withdrawal instructions shown in the app', withdrawalNote),
        h(
          'label',
          { class: 'check' },
          traderVisible,
          ' Show trader card on dashboard',
        ),
        h(
          'label',
          { class: 'check' },
          traderStatsVisible,
          ' Show "Win rate · trades" on the trader card',
        ),
        h(
          'div',
          { class: 'cols' },
          field(
            "Win rate shown (%). Empty: counted from the user's own trades",
            winRate,
          ),
          field("Trades shown. Empty: counted from the user's own trades", tradeCount),
        ),
        error,
        h('button', { class: 'primary' }, 'Save settings'),
      ),
      paymentPageSettings('deposit'),
      paymentPageSettings('withdraw'),
      data.loginPage && loginPageSettings(),
      traderSettings(),
    ];
  },
  audit: () => [
    head(
      'Audit log',
      h(
        'button',
        {
          onclick: () =>
            csv('audit.csv', [
              ['time', 'action', 'currency', 'detail'],
              ...data.audit.map(a => [
                new Date(a.time).toISOString(),
                a.action,
                a.currency,
                a.detail,
              ]),
            ]),
        },
        'Export CSV',
      ),
    ),
    h('div', { class: 'card' }, auditTable(data.audit)),
  ],
};
const auditTable = list =>
  table(
    [['Time'], ['Action'], ['Detail']],
    list.map(a =>
      h('tr', {}, td(when(a.time)), td(a.action), td(a.detail, 0, 'muted')),
    ),
    'No admin changes yet.',
  );

async function userView(id) {
  const user = data.users.find(u => u.id === id);
  if (!user)
    return [
      head('User not found'),
      h('a', { href: '#users' }, 'Back to users'),
    ];
  const w = await call(`/admin/audit?userId=${id}&currency=${currency}`);
  const reversed = new Set(w.events.map(e => e.reverses));
  const manage = (action, extra = {}) =>
    call('/admin/user', { userId: id, action, ...extra });
  // Each total can be set directly; the others are recalculated from it.
  const effects = {
    balance: 'Recorded as an adjustment.',
    deposit: 'Balance changes by the same amount.',
    profit: 'Recorded as a trade; balance changes by the same amount.',
    income: 'Balance changes by the same amount.',
    expense: 'Balance changes by the opposite amount.',
    adjustment: 'Balance changes by the same amount.',
    withdrawn: 'Balance changes by the opposite amount.',
  };
  const editTotal = (field, label) =>
    ask({
      title: `Edit ${label} (${currency})`,
      text: `Current: ${money(w[field])}. ${
        effects[field]
      } The change appears in the transaction list.`,
      action: 'Save',
      fields: [
        {
          name: 'value',
          label: `New ${label.toLowerCase()} (${currency})`,
          value: plain(w[field], currency),
          mode: 'decimal',
        },
        {
          name: 'note',
          label: 'Reason (optional, the user does not see it)',
          max: 200,
        },
      ],
      submit: (v, requestId) => {
        const value = parse(v.value, currency);
        if (!Number.isSafeInteger(value))
          throw Error('Enter an amount, for example 1500 or 1500.50');
        return call('/admin/balance', {
          userId: id,
          currency,
          field,
          value,
          note: v.note,
          requestId,
        });
      },
    });
  const editable = !user.deleted && !(user.admin && data.identity);
  const editStat = (field, label, value, dark) =>
    editable
      ? h(
          'button',
          {
            type: 'button',
            class: 'card stat editable' + (dark ? ' dark' : ''),
            title: `Edit ${label}`,
            onclick: () => editTotal(field, label),
          },
          h(
            'span',
            { class: 'muted small' },
            label,
            h('span', { class: 'edit-hint' }, 'Edit'),
          ),
          h('b', {}, value),
        )
      : stat(label, value, dark);
  const buttons =
    !id || user.deleted || (user.admin && data.identity)
      ? []
      : [
          h(
            'button',
            {
              onclick: () =>
                ask({
                  title: 'Edit details',
                  action: 'Save',
                  fields: [
                    { name: 'name', label: 'Name', value: user.name, max: 80 },
                    {
                      name: 'email',
                      label: 'Email',
                      value: user.email,
                      max: 254,
                    },
                    { name: 'phone', label: 'Phone', value: user.phone },
                  ],
                  submit: v => manage('update', v),
                }),
            },
            'Edit details',
          ),
          h(
            'button',
            {
              class: 'primary',
              onclick: () => editTotal('balance', 'Balance'),
            },
            'Edit balance',
          ),
          h(
            'button',
            {
              onclick: () =>
                ask({
                  title: 'Edit refer code',
                  text: 'Users share this 4-digit code so friends can enter it when they register. It must not be used by another account.',
                  action: 'Save',
                  fields: [
                    {
                      name: 'code',
                      label: 'Refer code (4 digits)',
                      value: user.referCode ?? '',
                      max: 4,
                      mode: 'numeric',
                    },
                  ],
                  submit: v => manage('refer-code', v),
                }),
            },
            'Edit refer code',
          ),
          h(
            'button',
            {
              onclick: () =>
                ask({
                  title: 'Set a new password',
                  text: 'This signs the user out everywhere. Give them the new password privately.',
                  action: 'Set password',
                  fields: [
                    {
                      name: 'password',
                      label: 'New password (8–128 characters)',
                      type: 'password',
                      max: 128,
                    },
                  ],
                  submit: v => manage('password', v),
                }),
            },
            'Reset password',
          ),
          h(
            'button',
            {
              onclick: () =>
                ask({
                  title: 'Sign out everywhere',
                  text: 'The user must sign in again on every device.',
                  action: 'Sign out',
                  submit: () => manage('signout'),
                }),
            },
            'Sign out devices',
          ),
          !data.identity &&
            h(
              'button',
              {
                onclick: () =>
                  ask(
                    user.admin
                      ? {
                          title: 'Remove admin access',
                          text: 'The Admin menu is hidden from this user in the app.',
                          action: 'Remove admin',
                          danger: true,
                          submit: () => manage('revoke-admin'),
                        }
                      : {
                          title: 'Make admin',
                          text: 'The user sees the Admin menu in the app. They still need the admin key to unlock it.',
                          action: 'Make admin',
                          submit: () => manage('grant-admin'),
                        },
                  ),
              },
              user.admin ? 'Remove admin' : 'Make admin',
            ),
          h(
            'button',
            {
              class: user.blocked ? '' : 'danger',
              onclick: () =>
                ask(
                  user.blocked
                    ? {
                        title: 'Unblock user',
                        text: 'The user can sign in again.',
                        action: 'Unblock',
                        submit: () => manage('unblock'),
                      }
                    : {
                        title: 'Block user',
                        text: 'The user is signed out and cannot sign in until unblocked.',
                        action: 'Block',
                        danger: true,
                        submit: () => manage('block'),
                      },
                ),
            },
            user.blocked ? 'Unblock' : 'Block',
          ),
          h(
            'button',
            {
              class: 'danger',
              onclick: () =>
                ask({
                  title: 'Delete account',
                  text: 'Permanently removes the name, email, phone and password. The anonymous ledger is kept. This cannot be undone.',
                  action: 'Delete account',
                  danger: true,
                  fields: [
                    { name: 'confirm', label: 'Type DELETE to confirm' },
                  ],
                  submit: async v => {
                    if (v.confirm !== 'DELETE')
                      throw Error('Type DELETE to confirm');
                    await manage('delete');
                  },
                }),
            },
            'Delete',
          ),
        ];
  return [
    h('a', { href: '#users' }, '← Users'),
    head(user.name || user.email, segment()),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'row' },
        pill(user.deleted ? 'deleted' : user.blocked ? 'blocked' : 'active'),
        user.admin && !user.deleted ? pill('admin') : null,
        h(
          'span',
          { class: 'muted' },
          [
            user.email,
            user.phone,
            user.referCode && 'Refer code ' + user.referCode,
            user.time && 'Joined ' + when(user.time),
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      buttons.length ? h('div', { class: 'row' }, buttons) : null,
    ),
    h(
      'div',
      { class: 'cards' },
      editStat('balance', 'Balance', money(w.balance), true),
      stat('Available to spend', money(w.available)),
      editStat('deposit', 'Deposits', money(w.deposit)),
      editStat('profit', 'Trading P/L', money(w.profit, currency, true)),
      editStat('income', 'Other income', money(w.income)),
      editStat('expense', 'Expenses', money(w.expense)),
      editStat('adjustment', 'Adjustments', money(w.adjustment)),
      stat('Reserved', money(w.reserved)),
      editStat('withdrawn', 'Withdrawn', money(w.withdrawn)),
    ),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'head' },
        h('h2', {}, 'Transactions'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              onclick: () =>
                csv(`user-${id}-${currency}.csv`, [
                  [
                    'id',
                    'time',
                    'type',
                    'amount',
                    'status',
                    'note',
                    'reverses',
                  ],
                  ...w.events.map(e => [
                    e.id,
                    new Date(e.time).toISOString(),
                    e.kind,
                    Number(plain(e.amount, currency)),
                    e.status,
                    e.note,
                    e.reverses,
                  ]),
                ]),
            },
            'Export CSV',
          ),
          h(
            'button',
            {
              class: 'primary',
              onclick: () =>
                ask({
                  title: `Record entry in ${currency}`,
                  text: 'Adds a simulated accounting entry to this wallet.',
                  action: 'Record entry',
                  fields: [
                    {
                      name: 'kind',
                      label: 'Type',
                      options: [
                        ['deposit', 'Deposit'],
                        ['income', 'Income'],
                        ['expense', 'Expense'],
                        ['adjustment', 'Adjustment (may be negative)'],
                      ],
                    },
                    { name: 'amount', label: 'Amount', mode: 'decimal' },
                    { name: 'note', label: 'Reason', max: 200 },
                  ],
                  submit: (v, requestId) =>
                    call('/admin/entry', {
                      userId: id,
                      currency,
                      kind: v.kind,
                      amount: parse(v.amount, currency),
                      note: v.note,
                      requestId,
                    }),
                }),
            },
            'Record entry',
          ),
        ),
      ),
      table(
        [['Type'], ['Time'], ['Status'], ['Amount', 1], ['', 1]],
        w.events.map(e => {
          const value =
            e.kind === 'withdraw' || e.kind === 'expense'
              ? -e.amount
              : e.amount;
          const pending =
            e.status === 'pending' &&
            ((e.kind === 'withdraw' && can('withdrawals')) ||
              (e.kind === 'deposit' && can('deposits')));
          const canReverse =
            ['completed', 'approved'].includes(e.status) &&
            !e.reverses &&
            !reversed.has(e.id);
          return h(
            'tr',
            {},
            td(
              h(
                'div',
                {},
                titles[e.kind] +
                  (e.reverses ? ` (reverses #${e.reverses})` : ''),
                h(
                  'div',
                  { class: 'muted small' },
                  [
                    `#${e.id}`,
                    e.kind === 'trade' && e.stake
                      ? `${money(e.stake)} at ${rateText(e.rate)}`
                      : '',
                    e.note,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
              ),
            ),
            td(when(e.time)),
            td(pill(reversed.has(e.id) ? 'reversed' : e.status)),
            td(money(value, currency, true), 1, value < 0 ? 'neg' : 'pos'),
            td(
              pending
                ? reviewActions({ ...e, user_id: id, name: user.name })
                : canReverse
                ? h(
                    'button',
                    {
                      class: 'plain',
                      onclick: () =>
                        ask({
                          title: `Reverse #${e.id}`,
                          text: 'Adds an offsetting entry. The original stays in the ledger.',
                          action: 'Reverse',
                          danger: true,
                          fields: [{ name: 'note', label: 'Reason', max: 200 }],
                          submit: (v, requestId) =>
                            call('/admin/reverse', {
                              userId: id,
                              currency,
                              id: e.id,
                              note: v.note,
                              requestId,
                            }),
                        }),
                    },
                    'Reverse',
                  )
                : '',
              1,
            ),
          );
        }),
        'No transactions in this currency.',
      ),
    ),
  ];
}

async function render() {
  if (!signedIn() || !data) return;
  const turn = ++draw;
  const [requested, id] = (location.hash.slice(1) || 'overview').split('/');
  const menu = Object.entries(pages).filter(([page]) => can(page));
  const requestedMenu = requested === 'user' ? 'users' : requested;
  const page =
    Object.hasOwn(pages, requestedMenu) && can(requestedMenu)
      ? requested
      : menu[0]?.[0];
  let content;
  try {
    content =
      page === 'user'
        ? await userView(Number(id))
        : page
        ? await views[page]()
        : [
            head('No menus assigned'),
            h(
              'p',
              { class: 'muted' },
              'Contact the administrator to request access.',
            ),
          ];
  } catch (err) {
    content = [
      head('Could not load'),
      h('div', { class: 'error' }, err.message),
    ];
  }
  if (turn !== draw || !signedIn()) return;
  const active = page === 'user' ? 'users' : page;
  const counts = {
    withdrawals: data.pending.length,
    deposits: data.pendingDeposits.length,
    support: chatUnread(),
  };
  app.replaceChildren(
    h(
      'div',
      { class: 'shell' },
      h(
        'aside',
        {},
        h(
          'div',
          { class: 'brand' },
          logo(),
          data.settings?.name ?? 'Cash',
          h('span', { class: 'badge' }, 'Demo'),
        ),
        h('div', { class: 'nav-label' }, 'Menu'),
        h(
          'nav',
          { 'aria-label': 'Admin' },
          menu.map(([p, label]) =>
            h(
              'a',
              {
                href: '#' + p,
                'aria-current': p === active ? 'page' : undefined,
              },
              icon(p),
              h('span', { class: 'nav-text' }, label),
              counts[p] ? h('span', { class: 'count' }, counts[p]) : null,
            ),
          ),
        ),
        h(
          'div',
          { class: 'side-foot' },
          h(
            'div',
            { class: 'who' },
            avatar(data.identity?.email ?? 'Admin'),
            h(
              'div',
              { class: 'manager-identity' },
              h('b', {}, data.identity ? 'Manager' : 'Administrator'),
              h(
                'span',
                { class: 'small' },
                data.identity?.email ?? 'Full access',
              ),
            ),
          ),
          h(
            'button',
            {
              class: 'icon-button',
              title: data.identity ? 'Sign out' : 'Lock console',
              'aria-label': data.identity ? 'Sign out' : 'Lock console',
              onclick: () => signOut(),
            },
            icon(data.identity ? 'logout' : 'lock'),
          ),
        ),
      ),
      h('main', {}, content),
    ),
  );
}
addEventListener('hashchange', async () => {
  if (!signedIn() || !data) return;
  if (dialog.open) dialog.close();
  await reload().catch(err => toast(err.message));
  render();
});
// Refresh queues in the background without replacing open forms.
setInterval(async () => {
  const page = location.hash.slice(1) || 'overview';
  if (!signedIn() || !data || document.hidden || dialog.open) return;
  try {
    const previous = data?.identity?.permissions.join();
    await reload();
    if (
      !dialog.open &&
      (location.hash.slice(1) || 'overview') === page &&
      (['overview', 'deposits', 'withdrawals'].includes(page) ||
        previous !== data?.identity?.permissions.join())
    )
      render();
    else setNavCount('support', chatUnread());
  } catch {}
}, 10000);
// Live chat updates every few seconds without redrawing the page, so a reply being typed is kept.
setInterval(async () => {
  if (!signedIn() || !data || document.hidden || !can('support')) return;
  if (!chatState.list?.isConnected) return;
  try {
    if (chatState.userId !== null && chatState.box?.isConnected) {
      const result = await call(
        `/admin/chat?userId=${chatState.userId}&after=${chatState.lastId}`,
      );
      appendMessages(result.messages);
    }
    const { chats } = await call('/admin/chats');
    if (!chatState.list?.isConnected) return;
    data.chats = chats;
    chatState.list.replaceChildren(...chatListItems());
    setNavCount('support', chatUnread());
  } catch {}
}, 2500);

async function restoreSession() {
  app.replaceChildren(
    h('div', { class: 'login', role: 'status' }, 'Opening console…'),
  );
  try {
    await reload();
    render();
  } catch {
    // An expired session is cleared by call(). A network error can be retried.
    if (!signedIn()) return;
    app.replaceChildren(
      h(
        'div',
        { class: 'login' },
        h(
          'div',
          { class: 'card' },
          h('p', { role: 'alert' }, 'Could not reconnect to the console.'),
          h('button', { class: 'primary', onclick: restoreSession }, 'Retry'),
          h('button', { onclick: () => signOut() }, 'Sign out'),
        ),
      ),
    );
  }
}

try {
  const stored = sessionStorage.getItem(sessionKey) ?? '';
  if (/^(?:admin|manager)_[a-f0-9]{64}$/.test(stored)) consoleSession = stored;
} catch {
  // Continue with a new in-memory session.
}
if (signedIn()) restoreSession();
else login();
