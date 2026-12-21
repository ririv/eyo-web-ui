export type TextInputKind = 'text' | 'password' | 'multiline' | 'url';

export type TextInputRequest = {
  title: string;
  message: string;
  value: string;
  placeholder: string;
  confirmText: string;
  cancelText: string;
  kind: TextInputKind;
  validation: 'allowEmpty' | 'nonBlank';
};

export type TextInputResult = { type: 'confirmed'; value: string } | { type: 'cancelled' };
export type SystemTextInput = (request: TextInputRequest) => Promise<TextInputResult>;

type AndroidTextInputPort = {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage(payload: string): void;
};

type TextInputSurface = { type: 'browser' } | { type: 'native'; request: SystemTextInput };

export function textInputSurface(): TextInputSurface {
  const ios = window.codexBridge?.requestTextInput;
  if (ios) return { type: 'native', request: ios };
  const android = (window as Window & { webUiTextInput?: AndroidTextInputPort }).webUiTextInput;
  if (android) {
    return {
      type: 'native',
      request: (request) => new Promise((resolve, reject) => {
        if (android.onmessage) {
          reject(new Error('Native text input already open'));
          return;
        }
        android.onmessage = ({ data }) => {
          android.onmessage = null;
          try {
            const reply: unknown = JSON.parse(data);
            if (typeof reply !== 'object' || !reply || !('type' in reply))
              throw new Error('Invalid native text input response');
            if (reply.type === 'cancelled') resolve({ type: 'cancelled' });
            else if (reply.type === 'confirmed' && 'value' in reply && typeof reply.value === 'string')
              resolve({ type: 'confirmed', value: reply.value });
            else throw new Error('Native text input unavailable');
          } catch (error) {
            reject(error);
          }
        };
        try {
          android.postMessage(JSON.stringify(request));
        } catch (error) {
          android.onmessage = null;
          reject(error);
        }
      }),
    };
  }
  if (window.codexBridge?.platform === 'ios' || window.location.origin === 'https://appassets.androidplatform.net') {
    return { type: 'native', request: async () => { throw new Error('Native text input unavailable'); } };
  }
  return { type: 'browser' };
}
