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
    async function call(route, body, key = '') {
      const r = await fetch('http://127.0.0.1:' + port + route, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'x-admin-pin': key },
        body: body && JSON.stringify(body),
      });
      return [r.status, await r.json()];
    }
    await run(call);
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

test('admin settings, accounting and reversals work across independent currency ledgers', () =>
  withWallet(async call => {
    const key = 'demo-test';
    const opening = (await call('/wallet'))[1];
    const admin = (route, body) => call(`/admin/${route}`, body, key);
    const wallet = async currency =>
      (await call(`/wallet?currency=${currency}`))[1];
    assert.equal((await wallet('USDT')).balance, 0);
    assert.equal((await wallet('INR')).balance, 0);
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
    assert.equal(withIncome.netProfit, 300000);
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
    assert.equal(expense.netProfit, 262500);
    const [, adjusted] = await admin('entry', {
      currency: 'USDT',
      kind: 'adjustment',
      amount: -50000,
      note: 'Balance correction',
    });
    assert.equal(adjusted.netProfit, expense.netProfit);
    assert.equal(adjusted.balance, 1312500);
    assert.equal(
      (
        await admin('entry', {
          currency: 'USDT',
          kind: 'expense',
          amount: 2000000,
          note: 'Over balance',
        })
      )[0],
      400,
    );
    assert.equal(
      (
        await admin('reverse', {
          currency: 'INR',
          id: incomeId,
          note: 'Different wallet',
        })
      )[0],
      400,
    );
    const [, reversed] = await admin('reverse', {
      currency: 'USDT',
      id: incomeId,
      note: 'Duplicate income',
    });
    assert.equal(reversed.netProfit, -37500);
    assert.equal(reversed.events[0].reverses, incomeId);
    assert.equal(reversed.events.find(e => e.id === incomeId).amount, 300000);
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
    assert.equal((await wallet('BDT')).balance, opening.balance);
    assert.equal((await wallet('INR')).balance, 50000);
    assert.equal((await wallet('USDT')).events[0].note, undefined);
    assert.equal(
      (await admin('audit'))[1].audit[0].action,
      'Transaction reversed',
    );
  }));
