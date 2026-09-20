/**
 * vitest.prompt-assembly.config.ts
 * ---------------------------------------------------------------------------
 * 给 .tools/tooling/dump-prompt-assembly.ts 用的最小 vitest 配置。
 *
 * 为什么需要单独一份:
 *   仓库根 vitest.config.ts 的 test.include 只覆盖 src/**、packages/**、test/integration/**,
 *   不含 .tools/。而 dump 脚本必须放在 .tools/(不污染 src/),所以要把 include 显式指过去。
 *
 * 用法(必须从仓库根启动,test.root 取 process.cwd()):
 *   & "$repo\.tools\node22\node.exe" node_modules\vitest\vitest.mjs run `
 *       --config .tools/tooling/vitest.prompt-assembly.config.ts
 *
 * 别名与 extensions 与根 vitest.config.ts 保持一致,这样被测代码的 import 解析路径不变。
 */
import path from 'node:path'
import { defineConfig } from 'vitest/config'

const repoRoot = process.cwd()

export default defineConfig({
  test: {
    root: repoRoot,
    globals: true,
    environment: 'node',
    include: ['.tools/tooling/dump-prompt-assembly.ts'],
    exclude: ['**/node_modules/**'],
    testTimeout: 120000,
    hookTimeout: 120000,
    // 必须关掉静默,脚本的控制台摘要才可见
    silent: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(repoRoot, 'src/renderer'),
      src: path.resolve(repoRoot, 'src'),
      '@shared': path.resolve(repoRoot, 'src/shared'),
    },
    extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json', '.cjs'],
  },
})
