import { SSH_CONNECTION_ORDER_STORAGE_KEY } from '../storageKeys';
import type { SshConnectionProfile } from './sshConnectionProfile';

export type SshConnectionOrder = ReturnType<typeof createSshConnectionOrder>;

/** Keeps display order separate from host-owned connection profiles and credentials. */
export function createSshConnectionOrder(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  function apply(profiles: SshConnectionProfile[]): SshConnectionProfile[] {
    const raw = storage.getItem(SSH_CONNECTION_ORDER_STORAGE_KEY);
    if (raw === null) return profiles;
    const order: unknown = JSON.parse(raw);
    if (!Array.isArray(order) || !order.every((id) => typeof id === 'string' && id.length > 0) ||
      new Set(order).size !== order.length) {
      throw new Error('SSH 连接顺序格式无效');
    }
    const positions = new Map<string, number>(order.map((id: string, index) => [id, index]));
    return [...profiles].sort((a, b) =>
      (positions.get(a.id) ?? positions.size) - (positions.get(b.id) ?? positions.size),
    );
  }

  function save(ids: readonly string[], profiles: readonly SshConnectionProfile[]): SshConnectionProfile[] {
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    if (ids.length !== profiles.length || new Set(ids).size !== ids.length) {
      throw new Error('SSH 连接列表已变化');
    }
    const ordered = ids.map((id) => {
      const profile = byId.get(id);
      if (!profile) throw new Error('SSH 连接列表已变化');
      return profile;
    });
    storage.setItem(SSH_CONNECTION_ORDER_STORAGE_KEY, JSON.stringify(ids));
    return ordered;
  }

  return { apply, save };
}
