import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, Text, TextInput } from 'react-native';
import App from '../App';
import { simulatedCandles, timeframes } from '../src/Candles';
import { defaultSettings } from '../src/Wallet';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('../src/Visuals', () => ({
  CardGradient: () => null,
  ProviderIcon: () => null,
  CandleChart: () => null,
  Chart: () => null,
  Icon: () => null,
  Mark: () => null,
  Orbit: () => null,
}));

jest.setTimeout(60000);

const mockStore: { saved: { username: string; password: string } | false } = {
  saved: false,
};
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {},
  STORAGE_TYPE: {},
  getGenericPassword: jest.fn(async () => mockStore.saved),
  setGenericPassword: jest.fn(async (username: string, password: string) => {
    mockStore.saved = { username, password };
    return { service: '', storage: '' };
  }),
  resetGenericPassword: jest.fn(async () => {
    mockStore.saved = false;
    return true;
  }),
}));
beforeEach(() => {
  mockStore.saved = false;
});

async function signIn(app: Renderer.ReactTestRenderer) {
  const [email, password] = app.root.findAllByType(TextInput);
  await act(async () => {
    email.props.onChangeText('demo@example.com');
    password.props.onChangeText('long password');
  });
  let button = app.root
    .findAllByType(Text)
    .find(node => node.props.children === 'লগইন করুন')!.parent;
  while (button && !button.props.onPress) button = button.parent;
  await act(async () => {
    button!.props.onPress();
  });
}

async function chooseMenu(app: Renderer.ReactTestRenderer, label: string) {
  await act(async () => {
    app.root.findByProps({ accessibilityLabel: 'Open menu' }).props.onPress();
  });
  let item = app.root
    .findAllByType(Text)
    .find(n => n.props.children === label)!.parent;
  while (item && !item.props.onPress) item = item.parent;
  await act(async () => {
    item!.props.onPress();
  });
}

test('shows the wallet totals and opens the preset deposit form', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      token: 'session-token',
      email: 'demo@example.com',
      balance: 1245000,
      profit: 45000,
      deposit: 1200000,
      rate: 625,
      events: [],
      settings: {
        ...defaultSettings,
        instructions: {
          deposit: 'Deposit instructions from settings',
          withdraw: 'Withdrawal instructions from settings',
        },
      },
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    expect(
      app.root.findAllByType(Text).map(n => n.props.children),
    ).not.toContain('Deposit');
    await chooseMenu(app, 'Wallet');
    expect(app.root.findAllByType(Text).map(n => n.props.children)).toContain(
      '৳12,450.00',
    );
    const deposit = app.root
      .findAllByType(Text)
      .find(n => n.props.children === 'Deposit')!;
    let button = deposit.parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
    expect(app.root.findAllByType(Text).map(n => n.props.children)).toContain(
      'Demo bKash deposit',
    );
    expect(app.root.findAllByType(Text).map(n => n.props.children)).toContain(
      'Deposit instructions from settings',
    );
    await act(async () => {
      app.root
        .findAllByProps({ accessibilityLabel: 'Close' })[0]
        .props.onPress();
    });
    const withdraw = app.root
      .findAllByType(Text)
      .find(n => n.props.children === 'Withdraw')!;
    let withdrawButton = withdraw.parent;
    while (withdrawButton && !withdrawButton.props.onPress)
      withdrawButton = withdrawButton.parent;
    await act(async () => {
      withdrawButton!.props.onPress();
    });
    expect(app.root.findAllByType(Text).map(n => n.props.children)).toContain(
      'Withdrawal instructions from settings',
    );
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('refreshes shared settings in the foreground and switches currency ledgers', async () => {
  const original = globalThis.fetch;
  const originalState = AppState.currentState;
  AppState.currentState = 'active';
  const settings = { ...defaultSettings };
  let tradeProfit = 45000;
  globalThis.fetch = jest.fn().mockImplementation(async (url: string) => ({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => {
      if (url.endsWith('/auth/login'))
        return { token: 'session-token', email: 'demo@example.com' };
      const currency = new URL(url).searchParams.get('currency');
      const bdt = currency === 'BDT';
      return {
        currency,
        settings: { ...settings },
        rate: 625,
        events: [
          {
            id: 1,
            kind: 'income',
            time: Date.now(),
            status: 'completed',
            amount: bdt ? tradeProfit : 1054321,
          },
        ],
        trader: {
          name: settings.name,
          title: 'Analyst',
          market: 'EUR/USD',
          photo: '',
        },
        balance: bdt ? 1200000 + tradeProfit : 1054321,
        deposit: bdt ? 1200000 : 1054321,
        profit: bdt ? tradeProfit : 0,
      };
    },
  }));
  let app!: Renderer.ReactTestRenderer;
  const labels = () =>
    app.root.findAllByType(Text).map(node => node.props.children);
  jest.useFakeTimers();
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    expect(labels()).toContain('৳450');
    settings.name = 'Cash Ledger';
    tradeProfit = 50000;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(4000);
    });
    expect(labels().flat()).toContain('Cash Ledger');
    expect(labels()).toContain('৳500');
    await act(async () => {
      app.root
        .findByProps({ accessibilityLabel: 'Select currency' })
        .props.onPress();
    });
    let button = app.root
      .findAllByType(Text)
      .find(node => node.props.children === 'USDT')!.parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
    expect(labels()).toContain('$1.054321');
    expect(labels()).not.toContain('৳500');
    await act(async () => {
      app.root
        .findByProps({ accessibilityLabel: 'Select currency' })
        .props.onPress();
    });
    let inr = app.root
      .findAllByType(Text)
      .find(node => node.props.children === 'INR')!.parent;
    while (inr && !inr.props.onPress) inr = inr.parent;
    await act(async () => {
      inr!.props.onPress();
    });
    expect(labels()).toContain('₹10,543.21');
    await act(async () => {
      app.root
        .findByProps({ accessibilityLabel: 'Notifications' })
        .props.onPress();
    });
    expect(labels()).toContain('Other income');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    jest.useRealTimers();
    AppState.currentState = originalState;
    globalThis.fetch = original;
  }
});

test.each(['sign out', 'expiry'])(
  'restores a saved session and removes it on %s',
  async ending => {
    const original = globalThis.fetch;
    const token = 'a'.repeat(64);
    mockStore.saved = { username: 'demo@example.com', password: token };
    const ok = ending === 'sign out';
    const fetchMock = jest.fn().mockImplementation(async () => ({
      ok,
      status: ok ? 200 : 401,
      text: async function (this: { json: () => Promise<unknown> }) {
        return JSON.stringify(await this.json());
      },
      json: async () =>
        ok
          ? { balance: 100, profit: 0, deposit: 100, rate: 0, events: [] }
          : { error: 'Please sign in' },
    }));
    globalThis.fetch = fetchMock;
    let app!: Renderer.ReactTestRenderer;
    try {
      await act(async () => {
        app = Renderer.create(<App />);
      });
      const find = (label: string) =>
        app.root.findAllByType(Text).find(n => n.props.children === label);
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
        `Bearer ${token}`,
      );
      if (ok) {
        await act(async () => {
          app.root
            .findByProps({ accessibilityLabel: 'Open menu' })
            .props.onPress();
        });
        let button = find('Sign out')!.parent;
        while (button && !button.props.onPress) button = button.parent;
        await act(async () => {
          button!.props.onPress();
        });
      }
      expect(find('লগইন করুন')).toBeTruthy();
      expect(mockStore.saved).toBe(false);
    } finally {
      await act(async () => {
        app?.unmount();
      });
      globalThis.fetch = original;
    }
  },
);

test('signing in saves the session token but not the password', async () => {
  const original = globalThis.fetch;
  const token = 'b'.repeat(64);
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      token,
      email: 'demo@example.com',
      balance: 0,
      profit: 0,
      deposit: 0,
      rate: 0,
      events: [],
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    expect(mockStore.saved).toEqual({
      username: 'demo@example.com',
      password: token,
    });
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('account creation sends name, email, phone and password', async () => {
  const original = globalThis.fetch;
  const fetchMock = jest.fn().mockResolvedValue({
    ok: false,
    status: 409,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({ error: 'Email is already registered' }),
  });
  globalThis.fetch = fetchMock;
  let app!: Renderer.ReactTestRenderer;
  const press = async (label: string) => {
    let button = app.root
      .findAllByType(Text)
      .reverse()
      .find(node => node.props.children === label)!.parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
  };
  const account = {
    'পূর্ণ নাম': 'Demo User',
    'মোবাইল নম্বর বা ইউজার আইডি': '01700000000',
    'ইমেইল (ঐচ্ছিক)': 'demo@example.com',
    পাসওয়ার্ড: 'long password',
    'পাসওয়ার্ড নিশ্চিত করুন': 'long password',
    'রেফারেল কোড': 'TVP-2026',
  };
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    const fields = () =>
      app.root
        .findAllByType(TextInput)
        .map(input => input.props.accessibilityLabel);
    expect(fields()).toEqual(['ইউজার আইডি বা মোবাইল নম্বর', 'পাসওয়ার্ড']);
    await press('নতুন অ্যাকাউন্ট খুলুন (রেজিস্ট্রেশন)');
    expect(fields()).toEqual(Object.keys(account));
    await act(async () => {
      for (const input of app.root.findAllByType(TextInput))
        input.props.onChangeText(
          account[input.props.accessibilityLabel as keyof typeof account],
        );
    });
    await press('নতুন অ্যাকাউন্ট খুলুন');
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/auth\/register$/);
    expect(JSON.parse(options.body)).toEqual({
      name: account['পূর্ণ নাম'],
      email: account['ইমেইল (ঐচ্ছিক)'],
      phone: account['মোবাইল নম্বর বা ইউজার আইডি'],
      referral: account['রেফারেল কোড'],
      password: account['পাসওয়ার্ড'],
    });
    expect(
      app.root.findAllByType(Text).map(node => node.props.children),
    ).toContain('এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট খোলা হয়েছে।');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('simulated candles are valid, continuous and the same for everyone', () => {
  const now = 1796200000000;
  for (const { step } of timeframes) {
    const candles = simulatedCandles(now, step);
    expect(candles).toHaveLength(32);
    expect(simulatedCandles(now, step)).toEqual(candles);
    candles.forEach((c, i) => {
      expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
      expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
      expect(c.low).toBeGreaterThan(0);
      if (i) expect(c.open).toBeCloseTo(candles[i - 1].close, 6);
    });
    // A finished candle never changes later.
    expect(simulatedCandles(now + step, step)[0]).toEqual(candles[1]);
  }
});

test('the simulated chart rises with a positive admin rate and falls with a negative one', () => {
  for (const { step } of timeframes) {
    for (let k = 0; k < 50; k++) {
      const now = 1796200000000 + k * 3700000;
      const average = (list: { close: number }[]) =>
        list.reduce((sum, c) => sum + c.close, 0) / list.length;
      for (const rate of [100, 625, -100, -625]) {
        const candles = simulatedCandles(now, step, 32, rate);
        const move = average(candles.slice(-4)) - average(candles.slice(0, 4));
        expect(Math.sign(move)).toBe(Math.sign(rate));
        candles.forEach(c => expect(c.low).toBeGreaterThan(0));
      }
    }
  }
});

test('the trade page labels its chart as simulated', async () => {
  const original = globalThis.fetch;
  mockStore.saved = { username: 'demo@example.com', password: 'c'.repeat(64) };
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      balance: 100,
      deposit: 100,
      profit: 0,
      rate: -500,
      events: [],
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await chooseMenu(app, 'Trading desk');
    const labels = app.root.findAllByType(Text).map(n => n.props.children);
    expect(labels).toContain('Simulated · not market data');
    // The rate card and trade button were removed from this page.
    expect(labels).not.toContain('Place demo trade');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('activity filters group other entries and total money in and out', async () => {
  const original = globalThis.fetch;
  mockStore.saved = { username: 'demo@example.com', password: 'd'.repeat(64) };
  const entry = (id: number, kind: string, amount: number, status: string) => ({
    id,
    kind,
    amount,
    status,
    stake: kind === 'trade' ? 100000 : 0,
    rate: kind === 'trade' ? -500 : 0,
    time: Date.now(),
  });
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      balance: 0,
      deposit: 0,
      profit: 0,
      rate: 625,
      events: [
        entry(5, 'withdraw', 90000, 'declined'),
        entry(4, 'expense', 1000, 'completed'),
        entry(3, 'income', 2000, 'completed'),
        entry(2, 'trade', -5000, 'completed'),
        entry(1, 'deposit', 300000, 'completed'),
      ],
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  const labels = () =>
    app.root.findAllByType(Text).map(node => node.props.children);
  const press = async (label: string, index = 0) => {
    let button = app.root
      .findAllByType(Text)
      .filter(node => node.props.children === label)[index].parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
  };
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await act(async () => {
      app.root.findByProps({ accessibilityLabel: 'Open menu' }).props.onPress();
    });
    await press('Activity');
    expect(labels()).toContain('Today');
    expect(labels()).toContain('৳3,020.00');
    expect(labels()).toContain('৳60.00');
    await press('Other');
    expect(labels()).toContain('৳20.00');
    expect(labels()).toContain('৳10.00');
    expect(labels()).not.toContain('Demo trade');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('the menu switches the whole app between English, Bangla and Hindi', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      token: 'session-token',
      email: 'demo@example.com',
      balance: 1245000,
      profit: 45000,
      deposit: 1200000,
      rate: 625,
      events: [],
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  const labels = () =>
    app.root.findAllByType(Text).map(node => node.props.children);
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    const pick = async (label: string) => {
      let item = app.root
        .findAllByType(Text)
        .find(node => node.props.children === label)!.parent;
      while (item && !item.props.onPress) item = item.parent;
      await act(async () => {
        item!.props.onPress();
      });
    };
    // The menu stays open, so all three choices can be tried in a row.
    await chooseMenu(app, 'বাংলা');
    expect(labels()).toContain('ড্যাশবোর্ড');
    expect(labels()).toContain('৳০');
    await pick('हिन्दी');
    expect(labels()).toContain('डैशबोर्ड');
    expect(labels()).toContain('कुल आय');
    await pick('English');
    expect(labels()).toContain('Dashboard');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});

test('only admins see the Admin menu', async () => {
  const original = globalThis.fetch;
  let isAdmin = false;
  globalThis.fetch = jest.fn().mockImplementation(async () => ({
    ok: true,
    text: async function (this: { json: () => Promise<unknown> }) {
      return JSON.stringify(await this.json());
    },
    json: async () => ({
      token: 'session-token',
      email: 'demo@example.com',
      balance: 0,
      profit: 0,
      deposit: 0,
      rate: 625,
      events: [],
      isAdmin,
    }),
  }));
  const originalState = AppState.currentState;
  AppState.currentState = 'active';
  jest.useFakeTimers();
  let app!: Renderer.ReactTestRenderer;
  const menu = async () => {
    await act(async () => {
      app.root.findByProps({ accessibilityLabel: 'Open menu' }).props.onPress();
    });
    return app.root.findAllByType(Text).map(node => node.props.children);
  };
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    expect(await menu()).not.toContain('Admin');
    expect(await menu()).toContain('Profile');
    // The next background refresh picks up the newly granted access.
    isAdmin = true;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(4000);
    });
    expect(await menu()).toContain('Admin');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
    AppState.currentState = originalState;
    jest.useRealTimers();
  }
});

test('the message button submits a support request and opens its status', async () => {
  const original = globalThis.fetch;
  const now = Date.now();
  const ticket = {
    email: 'demo@example.com',
    phone: '01700000002',
    note: 'Please check my deposit',
  };
  let support: object[] = [];
  const fetchMock = jest.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/support')) {
      const input = JSON.parse(String(options.body));
      support = [
        { ...input, id: 1, status: 'open', time: now, updated: now, reply: '' },
      ];
    }
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          token: 'session-token',
          balance: 0,
          deposit: 0,
          profit: 0,
          events: [],
          email: ticket.email,
          phone: ticket.phone,
          support,
        }),
    };
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  let app!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
    await signIn(app);
    await act(async () => {
      app.root
        .findByProps({ accessibilityLabel: 'Contact support' })
        .props.onPress();
    });
    const note = app.root
      .findAllByType(TextInput)
      .find(input => input.props.accessibilityLabel === 'Message');
    await act(async () => {
      note!.props.onChangeText(ticket.note);
    });
    const send = app.root
      .findAllByType(Text)
      .find(node => node.props.children === 'Send request')!;
    let button = send.parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
    const [url, request] = fetchMock.mock.calls.find(([url]) =>
      url.endsWith('/support'),
    )!;
    expect(JSON.parse(String(request.body))).toMatchObject(ticket);
    expect(url).toContain('/support');
    const text = app.root.findAllByType(Text).map(node => node.props.children);
    expect(text).toEqual(expect.arrayContaining([ticket.note, 'Open']));
  } finally {
    await act(async () => {
      app?.unmount();
    });
    globalThis.fetch = original;
  }
});
