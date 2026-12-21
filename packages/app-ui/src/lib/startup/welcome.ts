import { WELCOME_STORAGE_KEY } from '../storageKeys';

export type WelcomeStep = 'model' | 'phone';
export type WelcomeState = WelcomeStep | 'completed';
type WelcomeStartup = 'restoredConversation' | 'noRestoredConversation';

/** 首屏挂载前确认并保存引导状态，显式记录过的未完成步骤不受旧版迁移影响。 */
export function initializeWelcomeState(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  startup: WelcomeStartup,
): WelcomeState {
  const state = storage.getItem(WELCOME_STORAGE_KEY);
  switch (state) {
    case 'model':
    case 'completed':
    case 'phone':
      return state;
  }
  // 引导上线前已打开过会话的安装没有引导标记；只把成功恢复的页面会话作为迁移证据。
  const initial = state === null && startup === 'restoredConversation' ? 'completed' : 'model';
  writeWelcomeState(storage, initial);
  return initial;
}

export function writeWelcomeState(storage: Pick<Storage, 'setItem'>, state: WelcomeState) {
  storage.setItem(WELCOME_STORAGE_KEY, state);
}
