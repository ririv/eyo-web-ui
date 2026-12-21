import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { isMock } from './lib/bridge/mockMode';
import type { AppMock } from './lib/bridge/mock/startup';

function mountApp(mock: AppMock | null) {
  const target = document.getElementById('app');
  if (!target) throw new Error('缺少应用入口容器');
  mount(App, { target, props: { mock } });
}

// 正式构建移除整个 Mock 模块；开发模式和演示构建先安装传输再挂载应用。
if ((import.meta.env.DEV || import.meta.env.MODE === 'mock') && isMock) {
  void import('./lib/bridge/mock/startup').then(({ startMock }) => mountApp(startMock()));
} else {
  mountApp(null);
}
