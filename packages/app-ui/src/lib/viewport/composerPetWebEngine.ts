type GodotWebOptions = {
  executable: string;
  mainPack: string;
  canvas: HTMLCanvasElement;
  canvasResizePolicy: 0;
  focusCanvas: false;
  onPrint: (line: string) => void;
  onExit: (code: number) => void;
};

type GodotWebInstance = {
  startGame(): Promise<void>;
  requestQuit(): void;
};

type GodotWebConstructor = new (config: GodotWebOptions) => GodotWebInstance;
const assetRoot = `${import.meta.env.BASE_URL}composer-pet/`;
let engineScript: Promise<GodotWebConstructor> | undefined;
let lastSession: Promise<void> = Promise.resolve();

function loadEngine(): Promise<GodotWebConstructor> {
  if (engineScript) return engineScript;
  engineScript = new Promise<GodotWebConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${assetRoot}godot.js`;
    script.onload = () => {
      const engine = (window as Window & { Engine?: GodotWebConstructor }).Engine;
      if (engine) resolve(engine);
      else reject(new Error('Godot 网页引擎未注册'));
    };
    script.onerror = () => reject(new Error('Godot 网页引擎加载失败'));
    document.head.append(script);
  });
  return engineScript;
}

/** 画布仅装饰输入栏；按顺序退出和启动，避免两个引擎实例争用页面事件。 */
export function mountComposerPetCanvas(canvas: HTMLCanvasElement): () => void {
  let stop = () => {};
  const cancelled = new Promise<void>((resolve) => { stop = resolve; });
  let disposed = false;
  const session = lastSession.then(async () => {
    if (disposed) return;
    const Engine = await loadEngine();
    if (disposed) return;
    let exit = () => {};
    const exited = new Promise<void>((resolve) => { exit = resolve; });
    let pageTitle = document.title;
    // Godot 的 Web 显示驱动还会在窗口初始化后异步设置网页标题。
    const titleObserver = new MutationObserver(() => {
      if (document.title !== '大肥鱼') pageTitle = document.title;
      else if (pageTitle !== document.title) document.title = pageTitle;
    });
    const title = document.head.querySelector('title');
    if (title) titleObserver.observe(title, { childList: true, characterData: true, subtree: true });
    const engine = new Engine({
      executable: `${assetRoot}godot`,
      mainPack: `${assetRoot}dafeiyu-perch.zip`,
      canvas,
      canvasResizePolicy: 0,
      focusCanvas: false,
      onPrint: (line) => {
        console.info(line);
        if (line.startsWith('Dafeiyu runtime assembled:')) {
          canvas.dataset.composerPetStarted = '';
        }
      },
      onExit: (code) => {
        if (code !== 0) console.error('桌宠网页引擎退出', code);
        exit();
      },
    });
    // Godot 启动时可能调整 tabIndex；装饰画布不应进入输入栏的键盘焦点顺序。
    try {
      await engine.startGame();
      canvas.tabIndex = -1;
      await Promise.race([cancelled, exited]);
      engine.requestQuit();
      await exited;
    } finally {
      titleObserver.disconnect();
    }
  });
  lastSession = session.catch((error: unknown) => {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`无法启动网页桌宠：${detail}`);
  });
  return () => {
    disposed = true;
    stop();
  };
}
