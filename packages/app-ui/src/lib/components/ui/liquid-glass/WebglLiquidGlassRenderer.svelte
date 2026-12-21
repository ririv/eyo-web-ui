<script lang="ts">
  import { onMount } from 'svelte';

  let {
    pointerX,
    pointerY,
    interactionEnergy,
  }: {
    pointerX: number;
    pointerY: number;
    interactionEnergy: number;
  } = $props();

  const VERTEX_SHADER = `
    attribute vec2 a_position;
    varying vec2 v_uv;

    void main() {
      v_uv = (a_position + 1.0) * 0.5;
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER = `
    precision mediump float;

    varying vec2 v_uv;
    uniform vec2 u_resolution;
    uniform vec2 u_pointer;
    uniform float u_time;
    uniform float u_energy;
    uniform vec4 u_highlight_color;
    uniform vec4 u_sheen_color;
    uniform vec4 u_edge_light_color;
    uniform vec4 u_edge_shade_color;

    void main() {
      vec2 uv = v_uv;
      float aspect = u_resolution.x / max(u_resolution.y, 1.0);
      vec2 pointerDelta = (uv - u_pointer) * vec2(aspect, 1.0);
      float pointerDistance = length(pointerDelta);
      float pointerGlow = exp(-dot(pointerDelta, pointerDelta) * 11.0);
      float pointerRim = exp(-pow((pointerDistance - 0.13) * 18.0, 2.0));

      float drift = sin((uv.x * 1.35 + uv.y * 0.8) * 6.28318 + u_time * 0.34);
      float crossingWave = sin((uv.x * 0.75 - uv.y * 1.2) * 9.0 - u_time * 0.23);
      float caustic = pow(max(0.0, drift * 0.62 + crossingWave * 0.38), 5.0);
      float diagonalSheen = 1.0 - smoothstep(0.08, 0.74, abs(uv.x + uv.y - 0.34));

      float nearestEdge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      float edge = 1.0 - smoothstep(0.0, 2.2 / max(min(u_resolution.x, u_resolution.y), 1.0), nearestEdge);
      float litEdge = edge * smoothstep(-0.85, 0.9, (1.0 - uv.x) + uv.y - 0.55);
      float shadedEdge = edge * (1.0 - litEdge);

      float highlightStrength = (pointerGlow * 0.12 + pointerRim * 0.08) * u_energy;
      float sheenStrength = diagonalSheen * 0.32 + caustic * 0.18;
      vec3 color =
        u_highlight_color.rgb * highlightStrength +
        u_sheen_color.rgb * sheenStrength +
        u_edge_light_color.rgb * litEdge +
        u_edge_shade_color.rgb * shadedEdge;
      float alpha = clamp(
        u_highlight_color.a * highlightStrength +
        u_sheen_color.a * sheenStrength +
        u_edge_light_color.a * litEdge +
        u_edge_shade_color.a * shadedEdge,
        0.0,
        0.82
      );
      gl_FragColor = vec4(color, alpha);
    }
  `;

  const MATERIAL_COLOR_VARIABLES = [
    '--color-liquid-glass-highlight',
    '--color-liquid-glass-sheen',
    '--color-liquid-glass-edge-light',
    '--color-liquid-glass-edge-shade',
  ] as const;

  type MaterialColorVariable = (typeof MATERIAL_COLOR_VARIABLES)[number];
  type Color = readonly [red: number, green: number, blue: number, alpha: number];

  let canvasElement = $state<HTMLCanvasElement>();
  let animationFrameId: number | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let rootThemeObserver: MutationObserver | null = null;
  let colorProbe: HTMLSpanElement | null = null;
  let colorContext: CanvasRenderingContext2D | null = null;
  let requestWebglRender = () => {};

  $effect(() => {
    void [pointerX, pointerY, interactionEnergy];
    requestWebglRender();
  });

  function createShader(gl: WebGLRenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('无法创建液态玻璃 WebGL shader');

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) ?? '未知 shader 编译错误';
      gl.deleteShader(shader);
      throw new Error(`液态玻璃 WebGL shader 编译失败：${message}`);
    }
    return shader;
  }

  function createProgram(gl: WebGLRenderingContext) {
    const vertexShader = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!program) throw new Error('无法创建液态玻璃 WebGL program');

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? '未知 program 链接错误';
      gl.deleteProgram(program);
      throw new Error(`液态玻璃 WebGL program 链接失败：${message}`);
    }
    return program;
  }

  function readResolvedColor(variable: MaterialColorVariable): Color {
    if (!colorProbe || !colorContext) throw new Error('液态玻璃颜色解析器尚未初始化');

    colorProbe.style.color = `var(${variable})`;
    const resolvedColor = getComputedStyle(colorProbe).color;
    colorContext.clearRect(0, 0, 1, 1);
    colorContext.fillStyle = resolvedColor;
    colorContext.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data;
    return [red / 255, green / 255, blue / 255, alpha / 255];
  }

  onMount(() => {
    if (!canvasElement) throw new Error('液态玻璃 WebGL canvas 未挂载');

    const webglContext = canvasElement.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!webglContext) throw new Error('当前环境不支持液态玻璃 WebGL 渲染器');
    const gl: WebGLRenderingContext = webglContext;

    const program = createProgram(gl);
    const positionBuffer = gl.createBuffer();
    if (!positionBuffer) throw new Error('无法创建液态玻璃 WebGL 顶点缓冲区');

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.useProgram(program);

    const positionLocation = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    const resolutionLocation = gl.getUniformLocation(program, 'u_resolution');
    const pointerLocation = gl.getUniformLocation(program, 'u_pointer');
    const timeLocation = gl.getUniformLocation(program, 'u_time');
    const energyLocation = gl.getUniformLocation(program, 'u_energy');
    const colorLocations = new Map<MaterialColorVariable, WebGLUniformLocation | null>([
      ['--color-liquid-glass-highlight', gl.getUniformLocation(program, 'u_highlight_color')],
      ['--color-liquid-glass-sheen', gl.getUniformLocation(program, 'u_sheen_color')],
      ['--color-liquid-glass-edge-light', gl.getUniformLocation(program, 'u_edge_light_color')],
      ['--color-liquid-glass-edge-shade', gl.getUniformLocation(program, 'u_edge_shade_color')],
    ]);

    colorProbe = document.createElement('span');
    colorProbe.setAttribute('aria-hidden', 'true');
    colorProbe.style.display = 'none';
    canvasElement.parentElement?.append(colorProbe);
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    colorContext = colorCanvas.getContext('2d', { willReadFrequently: true });
    if (!colorContext) throw new Error('无法创建液态玻璃颜色解析器');

    function updateMaterialColors() {
      for (const variable of MATERIAL_COLOR_VARIABLES) {
        const color = readResolvedColor(variable);
        gl.uniform4f(colorLocations.get(variable) ?? null, ...color);
      }
    }

    function resizeCanvas() {
      if (!canvasElement) return;
      const rect = canvasElement.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * pixelRatio));
      const height = Math.max(1, Math.round(rect.height * pixelRatio));
      if (canvasElement.width !== width || canvasElement.height !== height) {
        canvasElement.width = width;
        canvasElement.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolutionLocation, width, height);
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const startedAt = performance.now();
    function render(timestamp: number) {
      animationFrameId = null;
      if (document.hidden) return;

      resizeCanvas();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(pointerLocation, pointerX / 100, 1 - pointerY / 100);
      gl.uniform1f(timeLocation, reducedMotion.matches ? 0 : (timestamp - startedAt) / 1000);
      gl.uniform1f(energyLocation, interactionEnergy);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!reducedMotion.matches) animationFrameId = requestAnimationFrame(render);
    }

    function requestRender() {
      if (animationFrameId === null && !document.hidden) {
        animationFrameId = requestAnimationFrame(render);
      }
    }

    requestWebglRender = requestRender;

    function handleVisibilityChange() {
      if (document.hidden && animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      } else {
        requestRender();
      }
    }

    updateMaterialColors();
    resizeObserver = new ResizeObserver(() => requestRender());
    resizeObserver.observe(canvasElement);
    rootThemeObserver = new MutationObserver(() => {
      updateMaterialColors();
      requestRender();
    });
    rootThemeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    requestRender();

    return () => {
      requestWebglRender = () => {};
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver?.disconnect();
      rootThemeObserver?.disconnect();
      colorProbe?.remove();
      if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
      gl.deleteBuffer(positionBuffer);
      gl.deleteProgram(program);
    };
  });
</script>

<canvas bind:this={canvasElement} aria-hidden="true" class="absolute inset-0 h-full w-full"
></canvas>
