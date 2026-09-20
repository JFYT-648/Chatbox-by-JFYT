# Install chatbox dependencies with the repo-pinned toolchain.
# Repo requires Node >=22.13 <23 and pnpm >=10.17 (packageManager pnpm@10.33.0),
# while the system Node is v24, so a portable Node 22 lives in .tools\node22.
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$node22 = Join-Path $repo '.tools\node22'

$env:PATH = "$node22;" + $env:PATH
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
$env:npm_config_registry = 'https://registry.npmjs.org'
$env:CI = '1'

Write-Output '--- toolchain ---'
& (Join-Path $node22 'node.exe') --version
& (Join-Path $node22 'corepack.cmd') enable pnpm --install-directory $node22
& (Join-Path $node22 'pnpm.cmd') --version

Set-Location $repo
Write-Output '--- pnpm install ---'
& (Join-Path $node22 'pnpm.cmd') install --frozen-lockfile
Write-Output "--- install exit: $LASTEXITCODE ---"
