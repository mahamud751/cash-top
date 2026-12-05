import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
async function withWallet(run) {
  const server = spawn(process.execPath, ['server/server.mjs'], {
    env: {
      ...process.env,
      PORT: '0',
      CASH_DB: ':memory:',
      CASH_ADMIN_PIN: 'demo-test',
    },
  });
  try {
    const banner = await new Promise((resolve, reject) => {
      server.stdout.once('data', chunk => resolve(chunk.toString()));
      server.once('exit', c => reject(Error('API exit ' + c)));
    });
    const port = banner.match(/port (\d+)/)[1];
    let token = '';
    async function call(route, body, key = '', as = token) {
      const r = await fetch('http://127.0.0.1:' + port + route, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': key,
          ...(as ? { Authorization: `Bearer ${as}` } : {}),
        },
        body: body && JSON.stringify(body),
      });
      return [r.status, await r.json()];
    }
    const [status, session] = await call('/auth/register', {
      name: 'First User',
      email: 'first@example.com',
      phone: '+880 1700-000000',
      password: 'correct horse',
    });
    assert.equal(status, 200);
    // Start from the original totals in this account's own wallet.
    const opening = [
      ['deposit', 1200000],
      ['income', 45000],
    ];
    for (const [kind, amount] of opening)
      await call(
        '/admin/entry',
        { userId: 1, kind, amount, note: 'Opening' },
        'demo-test',
      );
    token = session.token;
    await run(
      (route, body, key, as) =>
        call(
          key && !route.includes('?') && !body ? `${route}?userId=1` : route,
          key && body ? { userId: 1, ...body } : body,
          key,
          as,
        ),
      port,
    );
  } finally {
    server.kill();
  }
}

test('wallet operations maintain balances and enforce admin access', () =>
  withWallet(async call => {
    assert.equal((await call('/wallet'))[1].balance, 1245000);
    for (const amount of [50000, 100000, 200000, 300000])
      assert.equal((await call('/deposit', { amount }))[0], 200);
    assert.equal((await call('/admin/rate', { rate: -500 }))[0], 403);
    assert.equal(
      (await call('/trade', { amount: 100000, rate: 625 }))[1].events[0].amount,
      6250,
    );
    await call('/admin/rate', { rate: -500 }, 'demo-test');
    assert.equal((await call('/trade', { amount: 100000, rate: 625 }))[0], 400);
    assert.equal(
      (await call('/trade', { amount: 100000, rate: -500 }))[1].events[0]
        .amount,
      -5000,
    );
    for (const status of ['approved', 'declined']) {
      const before = (await call('/wallet'))[1].balance;
      const w = (await call('/withdraw', { amount: 50000 }))[1];
      assert.equal(w.balance, before - 50000);
      const decision = { id: w.events[0].id, status };
      assert.equal(
        (await call('/admin/review', decision, 'demo-test'))[1].balance,
        before - (status === 'approved' ? 50000 : 0),
      );
      assert.equal(
        (await call('/admin/review', decision, 'demo-test'))[0],
        400,
      );
    }
    assert.equal((await call('/withdraw', { amount: 999999999 }))[0], 400);
    const replay = { amount: 50000, requestId: 'sample-request-001' };
    const first = (await call('/deposit', replay))[1];
    assert.equal((await call('/deposit', replay))[1].balance, first.balance);
    assert.equal(
      (await call('/deposit', { ...replay, amount: 100000 }))[0],
      400,
    );
    assert.equal(
      (
        await call('/withdraw', { amount: -1, requestId: 'sample-invalid-001' })
      )[0],
      400,
    );
    assert.equal(
      (
        await call('/withdraw', { amount: 100, requestId: 'sample-valid-002' })
      )[0],
      200,
    );
  }));

test('admin settings, accounting and reversals work in one wallet across currencies', () =>
  withWallet(async call => {
    const key = 'demo-test';
    const opening = (await call('/wallet'))[1];
    const admin = (route, body) => call(`/admin/${route}`, body, key);
    const wallet = async currency =>
      (await call(`/wallet?currency=${currency}`))[1];
    // 1 USDT = 100 BDT = 50 INR; the opening ৳12,450 is in BDT.
    await admin('fx', { fx: { BDT: 1000000, INR: 500000 } });
    assert.equal((await wallet('USDT')).balance, 124500000);
    assert.equal((await wallet('INR')).balance, 622500);
    assert.equal((await call('/wallet?currency=USD'))[0], 400);
    assert.equal((await call('/admin/audit'))[0], 403);

    const settings = {
      ...opening.settings,
      name: 'Cash Ledger',
      currency: 'USDT',
      features: { ...opening.settings.features, deposit: false },
      presets: {
        ...opening.settings.presets,
        USDT: [1100000, 2000000, 3000000, 4000000],
      },
    };
    assert.equal(
      (
        await admin('settings', {
          settings,
          previousSettings: opening.settings,
        })
      )[0],
      200,
    );
    assert.equal(
      (
        await admin('settings', {
          settings,
          previousSettings: opening.settings,
        })
      )[0],
      400,
    );
    assert.equal((await wallet('INR')).settings.name, 'Cash Ledger');
    assert.equal((await wallet('BDT')).settings.currency, 'USDT');
    assert.equal(
      (await call('/deposit', { currency: 'USDT', amount: 1100000 }))[0],
      400,
    );
    settings.features.deposit = true;
    assert.equal((await admin('settings', { settings }))[0], 200);
    assert.equal(
      (await call('/deposit', { currency: 'USDT', amount: 5000000 }))[0],
      400,
    );
    assert.equal(
      (await call('/deposit', { currency: 'USDT', amount: 1100000 }))[0],
      200,
    );
    assert.equal(
      (await call('/deposit', { currency: 'INR', amount: 50000 }))[0],
      200,
    );

    const income = {
      kind: 'income',
      amount: 300000,
      note: 'Other income',
      currency: 'USDT',
      requestId: 'accounting-income-001',
    };
    assert.equal((await call('/admin/entry', income))[0], 403);
    const [, withIncome] = await admin('entry', income);
    const incomeId = withIncome.events[0].id;
    // ৳450 opening income is $4.50, plus $0.30.
    assert.equal(withIncome.netProfit, 4800000);
    assert.equal(
      (await admin('entry', income))[1].events.length,
      withIncome.events.length,
    );
    assert.equal(
      (await admin('entry', { ...income, currency: 'INR' }))[0],
      400,
    );
    assert.equal(
      (await admin('entry', { ...income, note: 'Different reason' }))[0],
      400,
    );
    assert.equal(
      (
        await call('/trade', { currency: 'USDT', amount: 1000001, rate: 625 })
      )[1].profit,
      62500,
    );
    const [, expense] = await admin('entry', {
      currency: 'USDT',
      kind: 'expense',
      amount: 100000,
      note: 'Service fee',
    });
    assert.equal(expense.netProfit, 4762500);
    const [, adjusted] = await admin('entry', {
      currency: 'USDT',
      kind: 'adjustment',
      amount: -50000,
      note: 'Balance correction',
    });
    assert.equal(adjusted.netProfit, expense.netProfit);
    // ৳12,450 + $1.3125 in USDT entries + ₹500.
    assert.equal(adjusted.balance, 124500000 + 1312500 + 10000000);
    assert.equal(
      (
        await admin('entry', {
          currency: 'USDT',
          kind: 'expense',
          amount: 200000000,
          note: 'Over balance',
        })
      )[0],
      400,
    );
    // Reversing from the INR view offsets the entry in its own currency.
    const [, reversed] = await admin('reverse', {
      currency: 'INR',
      id: incomeId,
      note: 'Duplicate income',
    });
    assert.equal(reversed.events[0].reverses, incomeId);
    assert.deepEqual(reversed.events[0].original, {
      amount: -300000,
      currency: 'USDT',
    });
    assert.equal(reversed.events.find(e => e.id === incomeId).amount, 1500);
    assert.equal((await wallet('USDT')).netProfit, 4462500);
    assert.equal(
      (
        await admin('reverse', {
          currency: 'USDT',
          id: incomeId,
          note: 'Repeat',
        })
      )[0],
      400,
    );
    assert.equal((await wallet('BDT')).balance, 1355125);
    assert.equal((await wallet('INR')).balance, 677563);
    assert.equal((await wallet('USDT')).events[0].note, undefined);
    assert.equal(
      (await admin('audit'))[1].audit[0].action,
      'Transaction reversed',
    );
  }));

test('accounts isolate wallets and sessions can be ended', () =>
  withWallet(async call => {
    const credentials = {
      name: ' Second   User ',
      email: 'Second@Example.com',
      phone: '(01700) 000-001',
      password: 'another secret',
    };
    assert.equal((await call('/wallet', undefined, '', ''))[0], 401);
    assert.equal(
      (await call('/wallet', undefined, '', 'a'.repeat(64)))[0],
      401,
    );
    assert.equal((await call('/deposit', { amount: 50000 }, '', ''))[0], 401);
    const [, second] = await call('/auth/register', credentials);
    assert.equal(
      (
        await call('/auth/register', {
          ...credentials,
          email: 'SECOND@example.com',
        })
      )[0],
      409,
    );
    assert.equal(
      (
        await call('/auth/register', {
          ...credentials,
          email: 'third@example.com',
          password: 'short',
        })
      )[0],
      400,
    );
    for (const bad of [
      { name: ' ' },
      { name: 'x'.repeat(81) },
      { name: undefined },
      { email: 'not-an-email' },
      { phone: '123' },
      { phone: 'call me maybe' },
      { phone: undefined },
      { password: undefined },
    ])
      assert.equal(
        (
          await call('/auth/register', {
            ...credentials,
            email: 'bad@example.com',
            ...bad,
          })
        )[0],
        400,
        JSON.stringify(bad),
      );
    assert.equal(
      (await call('/wallet', undefined, '', second.token))[1].balance,
      0,
    );
    const deposit = { amount: 50000, requestId: 'shared-request-001' };
    assert.equal((await call('/deposit', deposit))[1].balance, 1295000);
    // A user cannot reach another wallet by naming it.
    assert.equal(
      (await call('/deposit', { ...deposit, userId: 1 }, '', second.token))[1]
        .balance,
      50000,
    );
    const [, peek] = await call(
      '/wallet?userId=1',
      undefined,
      '',
      second.token,
    );
    assert.equal(peek.balance, 50000);
    assert.equal(peek.users, undefined);
    const [, held] = await call('/withdraw', { amount: 100 }, '', second.token);
    const decision = { id: held.events[0].id, status: 'approved' };
    assert.equal((await call('/admin/review', decision, 'demo-test'))[0], 400);
    const [, reviewed] = await call(
      '/admin/review',
      { ...decision, userId: 2 },
      'demo-test',
    );
    assert.equal(reviewed.name, 'Second User');
    const listed = reviewed.users.find(u => u.id === 2);
    assert.equal(listed.email, 'second@example.com');
    assert.equal(listed.phone, '01700000001');
    assert.equal(listed.hash, undefined);
    assert.match(reviewed.audit[0].detail, /^User #2: /);
    assert.equal(
      (await call('/admin/audit?userId=99', undefined, 'demo-test'))[0],
      400,
    );
    const [, again] = await call('/auth/login', credentials);
    await call('/auth/logout', {}, '', again.token);
    assert.equal((await call('/wallet', undefined, '', again.token))[0], 401);
    assert.equal((await call('/wallet', undefined, '', second.token))[0], 200);
  }));

test('login and admin guesses are limited, including parallel ones', () =>
  withWallet(async call => {
    const login = password =>
      call('/auth/login', { email: 'FIRST@example.com', password }, '', '');
    assert.equal((await login('correct horse'))[0], 200);
    const guesses = await Promise.all(
      Array.from({ length: 15 }, () => login('wrong password')),
    );
    assert.equal(guesses.filter(([status]) => status === 401).length, 10);
    assert.equal(guesses.filter(([status]) => status === 429).length, 5);
    assert.equal((await login('correct horse'))[0], 429);
    for (let i = 0; i < 8; i++)
      assert.equal(
        (await call('/admin/audit', undefined, 'demo-test'))[0],
        200,
      );
    for (let i = 0; i < 5; i++)
      assert.equal((await call('/admin/unlock', {}, 'guess'))[0], 403);
    assert.equal((await call('/admin/unlock', {}, 'demo-test'))[0], 429);
    let limited = 0;
    for (let i = 0; i < 125; i++)
      if ((await call('/wallet'))[0] === 429) limited++;
    assert.equal(limited, 5);
  }));

test('the admin console is served and manages accounts', () =>
  withWallet(async (call, port) => {
    const page = await fetch(`http://127.0.0.1:${port}/console`);
    assert.equal(page.status, 200);
    assert.match(
      page.headers.get('content-security-policy'),
      /script-src 'self'/,
    );
    for (const file of ['app.js', 'style.css'])
      assert.equal(
        (await fetch(`http://127.0.0.1:${port}/console/${file}`)).status,
        200,
      );
    assert.notEqual(
      (await fetch(`http://127.0.0.1:${port}/console/..%2fserver.mjs`)).status,
      200,
    );
    const key = 'demo-test';
    const manage = (action, extra) =>
      call('/admin/user', { userId: 2, action, ...extra }, key);
    assert.equal((await call('/admin/overview'))[0], 403);
    assert.equal(
      (await call('/admin/user', { userId: 1, action: 'block' }))[0],
      403,
    );
    const account = {
      name: '<img src=x onerror=alert(1)>',
      email: 'two@example.com',
      phone: '01700000002',
      password: 'original secret',
    };
    const login = password =>
      call('/auth/login', { email: account.email, password }, '', '');
    let [, session] = await call('/auth/register', account);
    const status = async () =>
      (await call('/wallet', undefined, '', session.token))[0];
    await call('/deposit', { amount: 50000 }, '', session.token);
    await call('/withdraw', { amount: 10000 }, '', session.token);
    const view = async () =>
      (
        await fetch(`http://127.0.0.1:${port}/admin/overview`, {
          headers: { 'x-admin-pin': key },
        })
      ).json();
    let overview = await view();
    assert.equal(overview.pending[0].user_id, 2);
    const listed = overview.users.find(u => u.id === 2);
    assert.equal(listed.wallets.BDT.balance, 40000);
    assert.equal(listed.hash ?? listed.salt, undefined);
    assert.equal((await manage('block'))[0], 200);
    assert.equal(await status(), 401);
    assert.equal((await login(account.password))[0], 403);
    assert.equal((await manage('unblock'))[0], 200);
    [, session] = await login(account.password);
    assert.equal(await status(), 200);
    assert.equal((await manage('signout'))[0], 200);
    assert.equal(await status(), 401);
    assert.equal((await manage('password', { password: 'short' }))[0], 400);
    assert.equal(
      (await manage('password', { password: 'replaced secret' }))[0],
      200,
    );
    assert.equal((await login(account.password))[0], 401);
    [, session] = await login('replaced secret');
    assert.equal(
      (await manage('update', { ...account, email: 'first@example.com' }))[0],
      409,
    );
    assert.equal(
      (await manage('update', { ...account, name: 'Renamed' }))[0],
      200,
    );
    assert.equal((await manage('nonsense'))[0], 400);
    assert.equal(
      (await call('/admin/user', { userId: 0, action: 'block' }, key))[0],
      400,
    );
    assert.equal((await manage('delete'))[0], 200);
    assert.equal(await status(), 401);
    assert.equal((await login('replaced secret'))[0], 401);
    assert.equal((await manage('unblock'))[0], 400);
    overview = await view();
    assert.ok(!JSON.stringify(overview).includes('two@example.com'));
    assert.ok(!JSON.stringify(overview).includes('Renamed'));
    assert.equal(
      overview.users.find(u => u.id === 2).wallets.BDT.balance,
      40000,
    );
    assert.equal(overview.audit[0].action, 'User deleted');
    assert.ok(!JSON.stringify(overview.audit).includes('secret'));
  }));

test('dashboard photos follow the account and trader profiles follow the currency', () =>
  withWallet(async (call, port) => {
    const photo = 'https://example.test/member.jpg';
    assert.equal(
      (await call('/profile/photo', { photo, userId: 0 }))[1].photo,
      photo,
    );
    assert.equal((await call('/wallet?currency=INR'))[1].photo, photo);
    assert.equal((await call('/profile/photo', { photo: 'invalid' }))[0], 400);
    const trader = {
      name: 'Desk B',
      title: 'Analyst',
      market: 'USD/INR',
      photo: 'https://example.test/trader.jpg',
    };
    assert.equal(
      (await call('/admin/trader', { trader, currency: 'INR' }))[0],
      403,
    );
    assert.equal(
      (
        await call('/admin/trader', { trader, currency: 'INR' }, 'demo-test')
      )[0],
      200,
    );
    assert.deepEqual((await call('/wallet?currency=INR'))[1].trader, trader);
    const other = (await call('/wallet'))[1].trader;
    assert.notEqual(other.name, trader.name);
    assert.equal(
      (await fetch('http://127.0.0.1:' + port + other.photo)).headers.get(
        'content-type',
      ),
      'image/jpeg',
    );
    assert.equal((await call('/profile/photo', { photo: '' }))[1].photo, '');
  }));

test('admins upload a trader photo per currency', () =>
  withWallet(async (call, port) => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ).toString('base64');
    const upload = { image: png, currency: 'USDT' };
    assert.equal((await call('/admin/trader/upload', upload))[0], 403);
    const [status, wallet] = await call(
      '/admin/trader/upload',
      upload,
      'demo-test',
    );
    assert.equal(status, 200);
    const first = wallet.trader.photo;
    assert.match(first, /^\/media\/u\/[a-f0-9]{32}\.png$/);
    assert.equal((await call('/wallet?currency=USDT'))[1].trader.photo, first);
    assert.notEqual((await call('/wallet'))[1].trader.photo, first);
    const served = await fetch('http://127.0.0.1:' + port + first);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(
      (
        await call(
          '/admin/trader/upload',
          { image: Buffer.from('<svg/>').toString('base64'), currency: 'USDT' },
          'demo-test',
        )
      )[0],
      400,
    );
    // A new upload replaces the old one, and the old file is gone.
    const second = (await call('/admin/trader/upload', upload, 'demo-test'))[1]
      .trader.photo;
    assert.notEqual(second, first);
    assert.equal((await fetch('http://127.0.0.1:' + port + first)).status, 404);
    // Switching back to the bundled photo removes the upload too.
    const trader = { ...wallet.trader, photo: '/media/trader.jpg' };
    await call('/admin/trader', { trader, currency: 'USDT' }, 'demo-test');
    assert.equal(
      (await fetch('http://127.0.0.1:' + port + second)).status,
      404,
    );
  }));

test('members manage their own profile, photo upload and password', () =>
  withWallet(async (call, port) => {
    const [, first] = await call('/wallet');
    assert.equal(first.email, 'first@example.com');
    assert.equal(first.phone, '+8801700000000');
    const [, renamed] = await call('/profile', {
      name: '  New   Name ',
      phone: '+880 1800-000000',
    });
    assert.equal(renamed.name, 'New Name');
    assert.equal(renamed.phone, '+8801800000000');
    assert.equal((await call('/wallet'))[1].name, 'New Name');
    assert.equal(
      (await call('/profile', { name: '', phone: '1234567' }))[0],
      400,
    );

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const [status, uploaded] = await call('/profile/upload', {
      image: png.toString('base64'),
    });
    assert.equal(status, 200);
    assert.match(uploaded.photo, /^\/media\/u\/[a-f0-9]{32}\.png$/);
    const served = await fetch('http://127.0.0.1:' + port + uploaded.photo);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);
    assert.equal(
      (
        await call('/profile/upload', {
          image: Buffer.from('<svg/>').toString('base64'),
        })
      )[0],
      400,
    );
    // Oversized uploads are refused, with 400 or a closed connection.
    const huge = await call('/profile/upload', {
      image: 'A'.repeat(4 * 1024 * 1024),
    }).catch(() => [400]);
    assert.equal(huge[0], 400);
    await call('/profile/photo', { photo: '' });
    assert.equal(
      (await fetch('http://127.0.0.1:' + port + uploaded.photo)).status,
      404,
    );

    assert.equal(
      (
        await call('/profile/password', {
          current: 'wrong pass',
          password: 'new password',
        })
      )[0],
      400,
    );
    const [, other] = await call('/auth/login', {
      email: 'first@example.com',
      password: 'correct horse',
    });
    assert.equal(
      (
        await call('/profile/password', {
          current: 'correct horse',
          password: 'new password',
        })
      )[0],
      200,
    );
    assert.equal((await call('/wallet'))[0], 200);
    assert.equal((await call('/wallet', undefined, '', other.token))[0], 401);
    assert.equal(
      (
        await call('/auth/login', {
          email: 'first@example.com',
          password: 'new password',
        })
      )[0],
      200,
    );
  }));

test('only accounts marked as admin are told to show the Admin menu', () =>
  withWallet(async call => {
    assert.equal((await call('/wallet'))[1].isAdmin, false);
    const grant = (action, key = 'demo-test') =>
      call('/admin/user', { userId: 1, action }, key);
    assert.equal((await grant('grant-admin', 'wrong'))[0], 403);
    assert.equal((await grant('grant-admin'))[0], 200);
    assert.equal((await call('/wallet'))[1].isAdmin, true);
    const overview = (await call('/admin/overview', undefined, 'demo-test'))[1];
    assert.equal(overview.users.find(u => u.id === 1).admin, 1);
    assert.equal((await grant('revoke-admin'))[0], 200);
    assert.equal((await call('/wallet'))[1].isAdmin, false);
  }));

test('ID registration, referral verification and demo credentials work without email', () =>
  withWallet(async call => {
    const account = {
      name: 'নতুন সদস্য',
      phone: 'id-95820',
      password: 'abc123',
      referral: 'gold100',
    };
    assert.equal((await call('/auth/referral', { code: 'wrong' }))[0], 400);
    assert.equal(
      (await call('/auth/referral', { code: 'gold100' }))[1].code,
      'GOLD100',
    );
    assert.equal(
      (await call('/auth/register', { ...account, referral: 'wrong' }))[0],
      400,
    );
    assert.equal((await call('/auth/register', account))[0], 200);
    assert.equal((await call('/auth/register', account))[0], 409);
    assert.equal(
      (
        await call('/auth/login', {
          identifier: 'ID-৯৫৮২০',
          password: account.password,
        })
      )[0],
      200,
    );
    const [, demo] = await call('/auth/demo', {});
    assert.equal((await call('/auth/login', demo))[0], 200);
    const [, draft] = await call('/auth/demo', { registration: true });
    assert.equal(
      (
        await call('/auth/register', {
          ...account,
          phone: draft.identifier,
          password: draft.password,
        })
      )[0],
      200,
    );
  }));

test('one wallet: money added in one currency can be spent in another', () =>
  withWallet(async call => {
    const fx = { fx: { BDT: 1000000, INR: 900000 } };
    assert.equal((await call('/admin/fx', fx))[0], 403);
    assert.equal(
      (await call('/admin/fx', { fx: { BDT: 0, INR: 1 } }, 'demo-test'))[0],
      400,
    );
    await call('/admin/fx', fx, 'demo-test');
    // ৳12,450 in BDT is $124.50 and ₹11,205 at 1 USDT = 100 BDT = 90 INR.
    const usdt = (await call('/wallet?currency=USDT'))[1];
    assert.equal(usdt.balance, 124500000);
    assert.equal(usdt.fx.BDT, 1000000);
    assert.equal((await call('/wallet?currency=INR'))[1].balance, 1120500);
    // Withdraw $100 of the BDT money, then the rest is ৳2,450.
    const w = (
      await call('/withdraw', { currency: 'USDT', amount: 100000000 })
    )[1];
    assert.equal(w.balance, 24500000);
    assert.deepEqual(w.events[0].original, {
      amount: 100000000,
      currency: 'USDT',
    });
    assert.equal((await call('/wallet'))[1].balance, 245000);
    // The admin approves it while looking at the BDT view.
    assert.equal(
      (
        await call(
          '/admin/review',
          { id: w.events[0].id, status: 'approved' },
          'demo-test',
        )
      )[0],
      200,
    );
    assert.equal(
      (await call('/withdraw', { currency: 'INR', amount: 220600 }))[0],
      400,
    );
    assert.equal(
      (await call('/withdraw', { currency: 'INR', amount: 220500 }))[0],
      200,
    );
    for (const code of ['BDT', 'USDT', 'INR'])
      assert.equal((await call(`/wallet?currency=${code}`))[1].balance, 0);
  }));
