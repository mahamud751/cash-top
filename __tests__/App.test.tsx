import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, Text } from 'react-native';
import App from '../App';
import { defaultSettings } from '../src/Wallet';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
}));

jest.mock('../src/Visuals', () => ({
  Chart: () => null,
  Icon: () => null,
  Mark: () => null,
  Orbit: () => null,
}));

test('shows the wallet totals and opens the preset deposit form', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      balance: 1245000,
      profit: 45000,
      deposit: 1200000,
      rate: 625,
      events: [],
    }),
  });
  let app!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      app = Renderer.create(<App />);
    });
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
      'bKash deposit',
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
    json: async () => {
      const currency = new URL(url).searchParams.get('currency');
      const bdt = currency === 'BDT';
      return {
        currency,
        settings: { ...settings },
        rate: 625,
        events: [],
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
    expect(labels()).toContain('৳12,450.00');
    settings.name = 'Cash Ledger';
    tradeProfit = 50000;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(4000);
    });
    expect(labels()).toContain('Cash Ledger');
    expect(labels()).toContain('৳12,500.00');
    let button = app.root
      .findAllByType(Text)
      .find(node => node.props.children === 'USDT')!.parent;
    while (button && !button.props.onPress) button = button.parent;
    await act(async () => {
      button!.props.onPress();
    });
    expect(labels()).toContain('USDT 1.054321');
    expect(labels()).not.toContain('৳12,500.00');
  } finally {
    await act(async () => {
      app?.unmount();
    });
    jest.useRealTimers();
    AppState.currentState = originalState;
    globalThis.fetch = original;
  }
});
