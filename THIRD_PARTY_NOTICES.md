# Third-party notices

DSH Center is distributed under the MIT License. The full license text is included in LICENSE.

## dsh-mcp-management

- Source: https://github.com/benzBrake/dsh-mcp-management
- Baseline: 1.1.0, available locally at the start of DSH Center development.
- License: MIT, as declared by the upstream package manifest. The local upstream checkout did not contain a separate LICENSE file; no upstream copyright notice was removed.
- Reused and adapted: MCP host implementation and regression tests, MCP Web settings, workspace dialog, conversation tab, import/export and command picker.
- DSH Center changes include a shared connection endpoint, separate rules management, workspace resolution, draft protection, DSH theme tokens, runtime synchronization and compatibility fixes.

## dsh-agents-md (feature reference)

- Source: https://github.com/Ytibu/dsh-agents-md
- Reference: 1.0.0 by Ytibu, licensed under MIT.
- Acknowledgment: DSH Center's rules management was inspired by its global/project AGENTS.md editing workflow. The host and client implementations were independently developed for DSH Center.

## dsh-git-branch-switcher

- Source: https://github.com/milestone-17/dsh-git-branch-switcher
- Reference: 0.9.1, Copyright (c) 2026 luochbiao.
- License: MIT. The original plugin is used as a behavior reference; DSH Center's Git module is an independent implementation and contains no copied plugin source.
- Preserved repository convention: newly created branches may carry `branch.<name>.dsh-base` for merge-target discovery.

## dsh-skills-manager (feature reference)

- Source: https://github.com/MichengAI/dsh-skills-manager
- Reference: @michengai/dsh-skills-manager 1.5.8, licensed under Apache-2.0.
- DSH Center's global/project skill management and online discovery use its published feature documentation and catalog endpoint behavior as references. The implementation is independently developed for DSH Center, using DSH Center's existing theme and controls.
- Online discovery connects to ClawHub and skills.sh; repository resources are downloaded from public GitHub repositories. Downloaded skills retain their own licenses.

## Runtime dependencies

@modelcontextprotocol/sdk, js-yaml and smol-toml are npm runtime dependencies. Their own licenses and notices are distributed in their respective installed npm packages. DSH itself is a separately installed host, not redistributed in this bundle.

## Artwork

icon.svg is original geometry created for DSH Center and covered by the package MIT License. No external artwork or fonts are embedded.
