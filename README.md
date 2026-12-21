**English** · [简体中文](README.zh-CN.md)

# Eyo Web UI

The shared Svelte interface for [Eyo](https://github.com/ririv/Eyo), an independent app built on the open-source Codex project. It includes chat, tool activity, Markdown and LaTeX rendering, diagrams and charts, file previews, and theming.

## Try it in your browser

Use Node.js 24 or later and npm. From the repository root:

```sh
npm ci
npm run dev:app
```

Open [the local Mock](http://localhost:5173/?mock#/chat). It uses sample conversations and simulated responses, so you can explore the interface without an API key or a native host. Live sessions require a compatible Eyo host.

## Build and check

```sh
npm run build -w @ririv/app-ui
npm run check -w @ririv/app-ui
npm test
```

Production files are written to `packages/app-ui/dist/`. For a self-contained Mock that can be served as static files, run `npm run build -w @ririv/app-ui -- --mode mock`.

## Where to start

- `packages/app-ui`: the application shell, chat, settings, and plugin screens.
- `packages/agent-ui`: conversation rendering, tool events, and rich messages.
- `packages/shared-kit-svelte`: reusable Svelte components.
- `packages/theme-runtime`: theme resolution and token layering. See the [theme guide](docs/themes.md).

## License

Source code is available under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) and [third-party attributions](THIRD_PARTY.md). The production build generates `THIRD_PARTY_NOTICES.txt` for bundled dependencies.
