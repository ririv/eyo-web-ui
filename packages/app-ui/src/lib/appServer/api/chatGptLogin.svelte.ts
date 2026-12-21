export type ChatGptLoginFlow =
  | { type: 'idle' }
  | { type: 'browser'; loginId: string; authUrl: string }
  | { type: 'deviceCode'; loginId: string; verificationUrl: string; userCode: string };

type ActiveLogin = Exclude<ChatGptLoginFlow, { type: 'idle' }>;

export class DeviceCodeRequestTimeout extends Error {}

/** Bounds the initial request without reusing a late device code. */
export function requestDeviceCodeWithDeadline<T>(
  request: Promise<T>, timeoutMs: number, onLateResponse: (response: T) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let pending: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      pending = null;
      reject(new DeviceCodeRequestTimeout());
    }, timeoutMs);
    void request.then((response) => {
      if (pending === null) {
        onLateResponse(response);
        return;
      }
      clearTimeout(pending);
      resolve(response);
    }, (error) => {
      if (pending === null) return;
      clearTimeout(pending);
      reject(error);
    });
  });
}

function createChatGptLogin() {
  let flow = $state.raw<ChatGptLoginFlow>({ type: 'idle' });
  let starting: { completedIds: Set<string> } | null = null;
  const cancelling = new Set<string>();

  function finish(loginId: string) {
    starting?.completedIds.add(loginId);
    if (flow.type === 'idle' || flow.loginId !== loginId) return false;
    flow = { type: 'idle' };
    return !cancelling.has(loginId);
  }

  return {
    get flow() {
      return flow;
    },
    async start<T>(request: () => Promise<T>, getFlow: (response: T) => ActiveLogin | null) {
      const attempt = { completedIds: new Set<string>() };
      starting = attempt;
      try {
        const response = await request();
        const next = getFlow(response);
        // 通知可能早于 RPC 响应抵达；已结束的登录不能重新进入等待。
        if (starting === attempt && next && !attempt.completedIds.has(next.loginId)) flow = next;
        return response;
      } finally {
        if (starting === attempt) starting = null;
      }
    },
    finish,
    async cancel<T>(loginId: string, request: () => Promise<T>) {
      cancelling.add(loginId);
      try {
        const response = await request();
        finish(loginId);
        return response;
      } finally {
        cancelling.delete(loginId);
      }
    },
  };
}

const logins = new WeakMap<object, ReturnType<typeof createChatGptLogin>>();

export function chatGptLoginFor(bridge: object) {
  let login = logins.get(bridge);
  if (!login) {
    login = createChatGptLogin();
    logins.set(bridge, login);
  }
  return login;
}
