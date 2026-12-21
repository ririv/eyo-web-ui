export type MessageType = 'SUCCESS' | 'INFO' | 'WARNING' | 'ERROR';

export interface Message {
  id: number;
  text: string;
  type: MessageType;
  duration?: number;
}

class SharedMessageStore {
  list = $state<Message[]>([]);
  // 同一毫秒内可能连续发出多条通知，时间戳不能作为列表 key。
  #nextId = 0;

  add(text: string, type: MessageType = 'INFO', duration = 3000) {
    const id = ++this.#nextId;
    const msg: Message = { id, text, type, duration };
    this.list.push(msg);
    return id;
  }

  remove(id: number) {
    this.list = this.list.filter((m) => m.id !== id);
  }

  success(text: string) {
    return this.add(text, 'SUCCESS');
  }
  info(text: string) {
    return this.add(text, 'INFO');
  }
  warning(text: string) {
    return this.add(text, 'WARNING');
  }
  error(text: string) {
    return this.add(text, 'ERROR');
  }
}

export const sharedMessageStore = new SharedMessageStore();
