import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const [, , action, platform] = process.argv;
if (!['--check', '--write'].includes(action) || !['ios', 'android'].includes(platform)) {
  throw new Error('用法：node mobilePlatformRpc.mjs --check|--write ios|android');
}

const contractFile = new URL('../src/lib/bridge/mobilePlatformRpc.ts', import.meta.url);
const ast = ts.createSourceFile(fileURLToPath(contractFile), readFileSync(contractFile, 'utf8'), ts.ScriptTarget.Latest);
const contracts = ast.statements.filter(node => ts.isInterfaceDeclaration(node) && node.name.text === 'MobilePlatformRpc');
if (contracts.length !== 1 || contracts[0].heritageClauses?.length) {
  throw new Error('必须且只能定义一个不继承其它接口的 MobilePlatformRpc');
}
const names = contracts[0].members.map(member => {
  if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name) || member.questionToken ||
    !/^[a-z][a-zA-Z0-9]*$/.test(member.name.text)) {
    throw new Error('移动宿主方法必须是具名的必需成员，不能声明为可选接口');
  }
  return member.name.text;
});
if (!names.length || new Set(names).size !== names.length) throw new Error('移动宿主接口为空或有重名');
const entries = names.map(name => [name, `i-platform/${name}`]);

const appsRoot = new URL('../../../../apps/', import.meta.url);
const header = '// 由 web-ui 的 MobilePlatformRpc 接口生成，请勿手改。\n';
const nameForKotlin = (name) => name[0].toUpperCase() + name.slice(1);
const isIOS = platform === 'ios';
const file = new URL(isIOS
  ? 'apple-app/apple-app/WebUiHost/SharedMobilePlatformRpc.swift'
  : 'android-app/app/src/main/java/com/ririv/infinity/webui/SharedMobilePlatformRpc.kt', appsRoot);
const source = isIOS
  ? `${header}enum SharedMobilePlatformRpc: String {
${entries.map(([name, method]) => `    case ${name} = "${method}"`).join('\n')}
}
`
  : `${header}package com.ririv.infinity.webui

internal enum class SharedMobilePlatformRpc(val wireName: String) {
${entries.map(([name, method]) => `    ${nameForKotlin(name)}("${method}")`).join(',\n')};

    companion object {
        private val byWireName = entries.associateBy { it.wireName }
        fun fromWireName(method: String): SharedMobilePlatformRpc? = byWireName[method]
    }
}
`;

const webFile = new URL('../src/lib/bridge/mobilePlatformMethods.generated.ts', import.meta.url);
const webSource = `${header}import type { MobilePlatformRpc } from './mobilePlatformRpc';

const methods = {
${entries.map(([name, method]) => `  ${name}: '${method}',`).join('\n')}
} as const satisfies { [Key in keyof MobilePlatformRpc]: \`i-platform/\${Key}\` };

export default methods;
`;
for (const [target, expected] of [[file, source], [webFile, webSource]]) {
  if (action === '--write') {
    writeFileSync(target, expected);
  } else if (readFileSync(target, 'utf8') !== expected) {
    throw new Error(`移动宿主契约与 ${fileURLToPath(target)} 不一致。请重新生成代码并补齐原生分发。`);
  }
}
