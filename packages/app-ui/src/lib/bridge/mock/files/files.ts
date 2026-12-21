import { SITE_ICON_METHOD } from '../../../appServer/api/siteIcon';
import { mockSiteIcon } from './siteIcon';
import type {
  AppServerFuzzyFileSearchParams,
  AppServerFuzzyFileSearchResponse,
} from '@ririv/codex-api';
import { mockRpcRoutes, mockStringParam } from '../rpc';
import { mockSkillMetadataDemo } from '../fixtures/skillMetadataDemo';
import { mockWorkspaceDemoPlugin } from '../fixtures/workspaceDemoPlugin';
import { chatRenderingSkill, deviceSkill } from '../fixtures/bundledSkills';
import {
  mockPreviewFiles,
  openMockPreview,
  openMockLocalPreview,
} from './filePreview';
import { SLOW_OFFICE_FIXTURE_PATH } from './downloadFixture';
import { MOCK_REMOTE_WORKSPACE } from '../fixtures/remoteWorkspace';

export const MOCK_CODEX_HOME = '/sdcard/Folders/.codex';
export const MOCK_DICTIONARY_FOLDER = '/sdcard/Folders/Dictionaries';

const MOCK_AGENTS_MD_PATH = `${MOCK_CODEX_HOME}/AGENTS.md`;

const MOCK_AGENTS_OVERRIDE_MD_PATH = `${MOCK_CODEX_HOME}/AGENTS.override.md`;

export /**
 * 每个执行环境一棵独立目录树，用来验证「切换环境后看到的是另一台机器的目录」。
 * 键是 environmentId，`null` 键（即空串）代表本机。
 */
const MOCK_DIRECTORY_TREES: Record<string, Record<string, string[]>> = {
  // 本机
  '': {
    '/': ['sdcard'],
    '/sdcard': ['Folders'],
    '/sdcard/Folders': ['Projects', 'Downloads', 'workspace', 'ExternalFolder', 'Dictionaries', 'notes.md'],
    [MOCK_DICTIONARY_FOLDER]: ['AI Terms Demo.mdx', 'Technical Glossary Demo.mdx'],
    '/sdcard/Folders/ExternalFolder': [],
    '/sdcard/Folders/workspace': [],
    '/sdcard/Folders/Projects': ['infinity', 'playground'],
    '/sdcard/Folders/Projects/infinity': ['web-ui', 'agent-core', 'README.md'],
    '/sdcard/Folders/Projects/infinity/web-ui': ['package.json', 'LICENSE'],
    '/sdcard/Folders/Projects/infinity/agent-core': [],
    '/sdcard/Folders/Projects/playground': ['.config'],
    '/sdcard/Folders/Projects/playground/.config': [],
    '/sdcard/Folders/Downloads': ['archive.zip'],
  },
  'local:termux': {
    '/': ['data'],
    '/data': ['data'],
    '/data/data': ['com.termux'],
    '/data/data/com.termux': ['files'],
    '/data/data/com.termux/files': ['home'],
    '/data/data/com.termux/files/home': ['storage', 'src', '.bashrc'],
    '/data/data/com.termux/files/home/src': ['scripts', 'main.py'],
    '/data/data/com.termux/files/home/src/scripts': [],
    '/data/data/com.termux/files/home/storage': ['shared'],
    '/data/data/com.termux/files/home/storage/shared': [],
  },
};

export /** SSH 环境在 mock 里共用一棵树，因为它们的 environmentId 由用户配置决定。 */
const MOCK_SSH_DIRECTORY_TREE: Record<string, string[]> = {
  '/': ['Users'],
  '/Users': ['demo'],
  '/Users/demo': ['Proj', 'Documents', MOCK_REMOTE_WORKSPACE.name, '.zshrc'],
  '/Users/demo/Proj': ['infinity', 'sandbox'],
  '/Users/demo/Proj/infinity': ['agent-core', 'web-ui'],
  '/Users/demo/Proj/infinity/agent-core': [],
  '/Users/demo/Proj/infinity/web-ui': ['package.json'],
  '/Users/demo/Proj/sandbox': [],
  '/Users/demo/Documents': ['spec.pdf'],
  [MOCK_REMOTE_WORKSPACE.root]: ['preview.pdf', 'preview.docx'],
};

export const MOCK_DIRECTORY_DEFAULT_PATHS: Record<string, string> = {
  '': '/sdcard/Folders',
  'local:termux': '/data/data/com.termux/files/home',
};

export const MOCK_SSH_DEFAULT_PATH = '/Users/demo';

export const MOCK_STANDALONE_ROOT = '/data/user/0/com.ririv.infinity/files/chat-workspaces';

export function mockDirectoryListing(tree: Record<string, string[]>, path: string) {
  const names = tree[path];
  if (!names) throw new Error(`Mock 目录不存在：${path}`);
  return {
    path,
    parent: path === '/' ? null : path.slice(0, path.lastIndexOf('/')) || '/',
    entries: names.map((fileName) => {
      const childPath = path === '/' ? `/${fileName}` : `${path}/${fileName}`;
      const isDirectory = Object.hasOwn(tree, childPath);
      return { fileName, isDirectory, isFile: !isDirectory };
    }),
  };
}

function encodeBase64Text(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64Text(value: string): string {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export class MockFiles {
  private projectDirectoryPermissionDemo: { type: 'idle' | 'armed' } | { type: 'picked'; path: string } = { type: 'idle' };
  private userInstructionFiles = new Map<string, string>();
  private attachmentDirectories = new Set<string>();
  private attachmentBase64 = new Map<string, string>();

  constructor(private readonly hasFilesAccess: () => boolean) {}

  beginDirectoryPick() {
    if (this.projectDirectoryPermissionDemo.type === 'picked')
      this.projectDirectoryPermissionDemo = { type: 'armed' };
  }

  finishDirectoryPick(path: string | null) {
    if (path !== null && this.projectDirectoryPermissionDemo.type === 'armed')
      this.projectDirectoryPermissionDemo = { type: 'picked', path };
  }

  async fuzzyFileSearch(
    params: AppServerFuzzyFileSearchParams,
  ): Promise<AppServerFuzzyFileSearchResponse> {
    const root = params.roots[0] ?? '/sdcard/Folders/MyFolder';
    const files = [
      'README.md',
      'TODO.md',
      'docs/architecture.md',
      'docs/mobile-input.md',
      'docs/web-ui-polish.md',
      'src/main.ts',
      'src/components/chat/InputArea.svelte',
      'src/components/chat/ChatArea.svelte',
      'src/components/chat/InteractionArea.svelte',
      'src/components/chat/agent-events/FileChangeDiffViewer.svelte',
      'src/components/chat/agent-events/WebSearchEventView.svelte',
      'src/components/sidebar/Sidebar.svelte',
      'src/lib/bridge/mock.ts',
      'src/lib/services/bridge/api/config.ts',
      'src/lib/services/bridge/runtime/protocol-mapping.ts',
      'src/lib/markdown/index.ts',
      'src/lib/lexical_config.ts',
      'package.json',
      'packages/app-ui/messages/zh.json',
      'packages/app-ui/messages/en.json',
    ];
    const query = params.query.toLowerCase();
    return {
      files: files
        .filter((path) => path.toLowerCase().includes(query))
        .slice(0, 8)
        .map((path, index) => ({
          root,
          path,
          match_type: path.includes('.') ? 'file' : 'directory',
          file_name: path.split('/').at(-1) ?? path,
          score: 100 - index,
          indices: null,
        })),
    };
  }

  readonly rpc = mockRpcRoutes([
    [
      'i-platform/fsList',
      (params) => mockPreviewFiles.slice(0, typeof params?.maxEntries === 'number' ? params.maxEntries : mockPreviewFiles.length),
    ],
    [
      'i-platform/previewOpen',
      (params) => {
        const target = params?.target as { type?: string; relativePath?: unknown; path?: unknown } | undefined;
        if (target?.type === 'localFile' && typeof target.path === 'string') return openMockLocalPreview(target.path);
        if (target?.type !== 'workspaceFile' || typeof target.relativePath !== 'string') return null;
        return openMockPreview(target.relativePath);
      },
    ],
    [
      'ext/remoteFilePreview/open',
      (params) => {
        const environment = mockStringParam(params, 'environmentId');
        const path = mockStringParam(params, 'path');
        if (environment !== MOCK_REMOTE_WORKSPACE.environmentId || !path.startsWith(MOCK_REMOTE_WORKSPACE.root + '/'))
          throw new Error('Mock 远程文件不存在');
        const name = path.slice(MOCK_REMOTE_WORKSPACE.root.length + 1);
        const file = openMockPreview(name);
        if (!file) throw new Error('Mock 远程文件不存在');
        const url = import.meta.env.DEV && name === 'preview.docx' ? SLOW_OFFICE_FIXTURE_PATH : file.url;
        return { ...file, url, previewId: 'mock-remote-preview' };
      },
    ],
    ['ext/remoteFilePreview/close', () => null],
    [
      SITE_ICON_METHOD,
      (params) => {
        return mockSiteIcon(mockStringParam(params, 'origin'));
      },
    ],
    [
      'i-mock/userInstructions/set',
      (params) => {
        const source = mockStringParam(params, 'source');
        this.userInstructionFiles.clear();
        if (source === 'agentsMd') {
          this.userInstructionFiles.set(MOCK_AGENTS_MD_PATH, '回答请使用中文。\n');
        } else if (source === 'override') {
          this.userInstructionFiles.set(MOCK_AGENTS_MD_PATH, '常规用户指令。\n');
          this.userInstructionFiles.set(
            MOCK_AGENTS_OVERRIDE_MD_PATH,
            '当前由 AGENTS.override.md 提供的覆盖指令。\n',
          );
        } else if (source !== 'none') {
          throw new Error(`Unknown mock user instructions source: ${source}`);
        }
        return {};
      },
    ],
    ['i-mock/projectDirectory/requirePermission', () => { this.projectDirectoryPermissionDemo = { type: 'armed' }; }],
    [
      'ext/fs/readDirectory',
      (params) => {
        const environmentId =
          typeof params?.environmentId === 'string' ? params.environmentId : null;
        const isSsh = environmentId !== null && environmentId.startsWith('ssh:');
        const tree = isSsh ? MOCK_SSH_DIRECTORY_TREE : MOCK_DIRECTORY_TREES[environmentId ?? ''];
        if (!tree) throw new Error(`Mock 未知执行环境：${environmentId}`);
        const defaultPath = isSsh
          ? MOCK_SSH_DEFAULT_PATH
          : MOCK_DIRECTORY_DEFAULT_PATHS[environmentId ?? ''];
        const path = typeof params?.path === 'string' && params.path ? params.path : defaultPath;
        const demo = this.projectDirectoryPermissionDemo;
        if (environmentId === null && demo.type === 'picked' && demo.path === path && !this.hasFilesAccess())
          throw new Error('Mock: Android 文件访问尚未开启');
        return mockDirectoryListing(tree, path);
      },
    ],
    [
      'fs/readFile',
      async (params) => {
        const path = mockStringParam(params, 'path');
        const attachment = this.attachmentBase64.get(path);
        if (attachment !== undefined) return { dataBase64: attachment };
        if (path === chatRenderingSkill.path) {
          const response = await fetch(new URL(chatRenderingSkill.assetPath, document.baseURI));
          if (!response.ok) throw new Error(`读取聊天渲染技能失败：${response.status}`);
          return { dataBase64: encodeBase64Text(await response.text()) };
        }
        if (path === deviceSkill.path) return { dataBase64: encodeBase64Text(deviceSkill.document) };
        const userInstructionFile = this.userInstructionFiles.get(path);
        if (userInstructionFile !== undefined) {
          return { dataBase64: encodeBase64Text(userInstructionFile) };
        }
        if (path === mockSkillMetadataDemo.path) {
          return { dataBase64: encodeBase64Text(mockSkillMetadataDemo.document) };
        }
        const packageSkill = mockWorkspaceDemoPlugin.skills.find((skill) => skill.path === path);
        if (packageSkill) return { dataBase64: encodeBase64Text(packageSkill.document) };
        const match = /^\/mock\/skills\/([^/]+)\/SKILL\.md$/.exec(path);
        if (!match) throw new Error(`Mock file not found: ${path}`);
        const skillName = match[1];
        const content = `---\nname: ${skillName}\ndescription: Mock skill\n---\n\n## 使用方式\n\n当用户的任务与 **${skillName}** 相关时，使用这个技能提供明确、可执行的帮助。\n\n## 工作原则\n\n- 先理解当前项目和用户目标。\n- 给出可验证的结果。\n- 保持实现简单、清晰。\n`;
        return { dataBase64: encodeBase64Text(content) };
      },
    ],
    [
      'fs/readDirectory',
      (params) => {
        const path = mockStringParam(params, 'path');
        if (path !== MOCK_CODEX_HOME) throw new Error(`Mock directory not found: ${path}`);
        return {
          entries: [MOCK_AGENTS_MD_PATH, MOCK_AGENTS_OVERRIDE_MD_PATH]
            .filter((filePath) => this.userInstructionFiles.has(filePath))
            .map((filePath) => ({
              fileName: filePath.slice(MOCK_CODEX_HOME.length + 1),
              isDirectory: false,
              isFile: true,
            })),
        };
      },
    ],
    [
      'fs/createDirectory',
      (params) => {
        const path = mockStringParam(params, 'path');
        const prefix = MOCK_CODEX_HOME + '/composer-files/';
        if (!path.startsWith(prefix) || !/^[a-f0-9-]{36}$/.test(path.slice(prefix.length))) {
          throw new Error('Mock 不支持创建此目录：' + path);
        }
        this.attachmentDirectories.add(path);
        return {};
      },
    ],
    [
      'fs/writeFile',
      (params) => {
        const path = mockStringParam(params, 'path');
        if (this.attachmentDirectories.has(path.slice(0, path.lastIndexOf('/')))) {
          this.attachmentBase64.set(path, mockStringParam(params, 'dataBase64'));
          return {};
        }
        if (path !== MOCK_AGENTS_MD_PATH && path !== MOCK_AGENTS_OVERRIDE_MD_PATH) {
          throw new Error(`Mock file not writable: ${path}`);
        }
        this.userInstructionFiles.set(
          path,
          decodeBase64Text(mockStringParam(params, 'dataBase64')),
        );
        return {};
      },
    ],
    [
      'fuzzyFileSearch',
      async (params) => {
        return await this.fuzzyFileSearch(params as AppServerFuzzyFileSearchParams);
      },
    ],
  ]);
}
