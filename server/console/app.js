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
  withdrawals: 'Withdrawals',
  trading: 'Trade rate',
  settings: 'App settings',
  audit: 'Audit log',
};
let key = '';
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
const token = () =>
  Date.now().toString(36) +
  '-' +
  crypto.getRandomValues(new Uint32Array(3)).join('-');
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
async function call(route, body) {
  const res = await fetch(route, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-admin-pin': key },
    body: body && JSON.stringify(body),
  });
  const result = await res.json();
  if (res.status === 403) signOut(result.error);
  if (!res.ok) throw Error(result.error || 'Request failed');
  return result;
}
async function reload() {
  const next = await call('/admin/overview');
  if (key) data = next;
}
function signOut(message = '') {
  key = '';
  data = null;
  if (dialog.open) dialog.close();
  login(message);
}

function login(message = '') {
  const input = h('input', {
    type: 'password',
    autocomplete: 'off',
    required: true,
  });
  const error = h('div', { class: 'error', role: 'alert' }, message);
  const button = h('button', { class: 'primary' }, 'Open console');
  app.replaceChildren(
    h(
      'div',
      { class: 'login' },
      h(
        'form',
        {
          class: 'card',
          onsubmit: async e => {
            e.preventDefault();
            key = input.value;
            button.disabled = true;
            error.textContent = '';
            try {
              await reload();
              if (key) render();
            } catch (err) {
              key = '';
              if (button.isConnected) error.textContent = err.message;
            }
            button.disabled = false;
          },
        },
        h(
          'div',
          { class: 'brand' },
          'Cash admin',
          h('span', { class: 'badge' }, 'Demo'),
        ),
        h(
          'p',
          { class: 'muted' },
          'Simulated funds only. The key stays in this tab and is forgotten on reload.',
        ),
        field('Admin key', input),
        error,
        button,
      ),
    ),
  );
  input.focus();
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
              Object.entries(inputs).map(([k, i]) => [k, i.value]),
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
        inputs[f.name] = f.options
          ? h(
              'select',
              {},
              f.options.map(([v, l]) => h('option', { value: v }, l)),
            )
          : h('input', {
              type: f.type || 'text',
              value: f.value ?? '',
              maxlength: f.max,
              autocomplete: f.type === 'password' ? 'new-password' : 'off',
              inputmode: f.mode,
            });
        return field(f.label, inputs[f.name]);
      }),
      error,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { type: 'button', onclick: () => dialog.close() },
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

function review(item, status) {
  ask({
    title: status === 'approved' ? 'Approve withdrawal' : 'Decline withdrawal',
    text:
      `${nameOf(item.user_id)}: ${money(item.amount, item.currency)}. ` +
      (status === 'approved'
        ? 'This finalizes the simulated withdrawal.'
        : 'The reserved demo funds return to the user.'),
    action: status === 'approved' ? 'Approve' : 'Decline',
    danger: status !== 'approved',
    submit: (_, requestId) =>
      call('/admin/review', {
        id: item.id,
        status,
        currency: item.currency,
        userId: item.user_id,
        requestId,
      }),
  });
}
const withdrawals = list =>
  table(
    [['User'], ['Requested'], ['Amount', 1], ['', 1]],
    list.map(w =>
      h(
        'tr',
        {},
        td(h('a', { href: `#user/${w.user_id}` }, nameOf(w.user_id))),
        td(when(w.time)),
        td(money(w.amount, w.currency), 1),
        td(
          h(
            'span',
            {},
            h(
              'button',
              { class: 'primary', onclick: () => review(w, 'approved') },
              'Approve',
            ),
            ' ',
            h(
              'button',
              { class: 'danger', onclick: () => review(w, 'declined') },
              'Decline',
            ),
          ),
          1,
        ),
      ),
    ),
    'No withdrawals waiting for review.',
  );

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

const views = {
  overview() {
    const sum = k => data.users.reduce((n, u) => n + u.wallets[currency][k], 0);
    return [
      head('Overview', segment()),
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
        stat('Accounts', data.users.filter(u => u.id && !u.deleted).length),
        stat('Blocked', data.users.filter(u => u.blocked && !u.deleted).length),
        stat('Pending withdrawals', data.pending.length),
        stat('Trade rate', rateText(data.rate)),
      ),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Waiting for review'),
        withdrawals(data.pending.slice(0, 5)),
      ),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Recent admin changes'),
        auditTable(data.audit.slice(0, 5)),
      ),
    ];
  },
  users() {
    const box = h('div');
    const filter = () => {
      const q = search.toLowerCase();
      const list = data.users.filter(u =>
        [u.name, u.email, u.phone, '#' + u.id].some(v =>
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
                  {},
                  h('a', { href: `#user/${u.id}` }, u.name || u.email),
                  h(
                    'div',
                    { class: 'muted small' },
                    u.id ? u.email : 'Sample data',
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
          'Export CSV',
        ),
      ),
      h('input', {
        class: 'search',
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
  withdrawals: () => [
    head('Withdrawals'),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, `${data.pending.length} waiting, all currencies`),
      withdrawals(data.pending),
    ),
  ],
  trading() {
    const input = h('input', {
      value: String(data.rate / 100),
      inputmode: 'decimal',
    });
    const error = h('div', { class: 'error', role: 'alert' });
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
                await call('/admin/rate', {
                  rate: Math.round(Number(input.value) * 100),
                  requestId: token(),
                });
                toast('Rate updated');
                await reload();
                render();
              } catch (err) {
                error.textContent = err.message;
              }
            },
          },
          h('h2', {}, 'Change rate'),
          field('Percent, −100 to 100', input),
          error,
          h('button', { class: 'primary' }, 'Save rate'),
        ),
        exchangeForm(),
      ),
    ];
  },
  settings() {
    const s = data.settings;
    const name = h('input', { value: s.name, maxlength: 40 });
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
            try {
              await call('/admin/settings', {
                previousSettings: s,
                requestId: token(),
                settings: {
                  name: name.value,
                  currency: code.value,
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
              'Four amounts per currency, separated by commas.',
            ),
            currencies.map(c => field(c, presets[c])),
          ),
        ),
        error,
        h('button', { class: 'primary' }, 'Save settings'),
      ),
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
  const buttons =
    !id || user.deleted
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
          [user.email, user.phone, user.time && 'Joined ' + when(user.time)]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      buttons.length ? h('div', { class: 'row' }, buttons) : null,
    ),
    h(
      'div',
      { class: 'cards' },
      stat('Available', money(w.balance), true),
      stat('Deposits', money(w.deposit)),
      stat('Trading P/L', money(w.profit, currency, true)),
      stat('Other income', money(w.income)),
      stat('Expenses', money(w.expense)),
      stat('Adjustments', money(w.adjustment)),
      stat('Reserved', money(w.reserved)),
      stat('Withdrawn', money(w.withdrawn)),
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
          const pending = e.kind === 'withdraw' && e.status === 'pending';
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
                ? h(
                    'span',
                    {},
                    h(
                      'button',
                      {
                        class: 'plain',
                        onclick: () =>
                          review({ ...e, user_id: id }, 'approved'),
                      },
                      'Approve',
                    ),
                    ' ',
                    h(
                      'button',
                      {
                        class: 'plain danger',
                        onclick: () =>
                          review({ ...e, user_id: id }, 'declined'),
                      },
                      'Decline',
                    ),
                  )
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
  if (!key || !data) return;
  const turn = ++draw;
  const [page, id] = (location.hash.slice(1) || 'overview').split('/');
  let content;
  try {
    content =
      page === 'user'
        ? await userView(Number(id))
        : (views[page] || views.overview)();
  } catch (err) {
    content = [
      head('Could not load'),
      h('div', { class: 'error' }, err.message),
    ];
  }
  if (turn !== draw || !key) return;
  const active = page === 'user' ? 'users' : views[page] ? page : 'overview';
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
          data.settings.name,
          h('span', { class: 'badge' }, 'Demo'),
        ),
        h(
          'nav',
          { 'aria-label': 'Admin' },
          Object.entries(pages).map(([p, label]) =>
            h(
              'a',
              {
                href: '#' + p,
                'aria-current': p === active ? 'page' : undefined,
              },
              label,
              p === 'withdrawals' && data.pending.length
                ? h('span', { class: 'count' }, data.pending.length)
                : null,
            ),
          ),
        ),
        h('button', { onclick: () => signOut() }, 'Lock console'),
      ),
      h('main', {}, content),
    ),
  );
}
addEventListener('hashchange', async () => {
  if (!key) return;
  if (dialog.open) dialog.close();
  await reload().catch(err => toast(err.message));
  render();
});
// Refresh lists in the background, but never redraw a page with a form on it.
setInterval(async () => {
  const page = location.hash.slice(1) || 'overview';
  if (
    !key ||
    document.hidden ||
    dialog.open ||
    !['overview', 'withdrawals'].includes(page)
  )
    return;
  try {
    await reload();
    if (!dialog.open && (location.hash.slice(1) || 'overview') === page)
      render();
  } catch {}
}, 10000);
login();
