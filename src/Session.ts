import * as Keychain from 'react-native-keychain';
import type { Session } from './Wallet';

// Development and release builds talk to different servers.
const service = __DEV__ ? 'cash.session.dev' : 'cash.session';

// Writes run in order, so a quick sign-out cannot be undone by a slower save.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

export async function loadSession(): Promise<Session | null> {
  try {
    const saved = await inOrder(() => Keychain.getGenericPassword({ service }));
    return saved && /^[a-f0-9]{64}$/.test(saved.password)
      ? { email: saved.username, token: saved.password }
      : null;
  } catch {
    return null;
  }
}

// Only the session token is stored, never the account password.
export const saveSession = ({ email, token }: Session) =>
  inOrder(async () => {
    const saved = await Keychain.setGenericPassword(email, token, {
      service,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });
    if (!saved) throw Error('Session was not saved');
  });

export const clearSession = () =>
  inOrder(() => Keychain.resetGenericPassword({ service }));
