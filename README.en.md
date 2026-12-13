[简体中文](README.md) | **English**

# DSH Center

The **feature-completion center** for DeepSeek Harness (DSH): practical capabilities missing from the DSH core ship here as modules, one by one. Available today: MCP management, AGENTS.md rules, a Git branch workspace, and Skills management; scheduled task management remains on the roadmap. Install DSH Center and get a whole set of settings panels, workspace entries, and session features.

Every module keeps the native DSH file layout: data stays in the locations DSH already uses, so uninstalling or rolling back DSH Center leaves the files fully usable.

## Features

### MCP management

Manage MCP servers in the DSH web interface: add local commands or remote services, import configuration from JSON, and test connections or enable and disable project MCP servers from your session. See [MCP management](docs/MCP.md) for full steps and data locations.

![MCP management](docs/images/mcp.png)

### AGENTS.md rules

Edit the global and project `AGENTS.md` directly, with revision-checked, backed-up saves. See [AGENTS.md rules](docs/AGENTS_RULES.md) for full steps and data locations.

![AGENTS.md rules](docs/images/agents-md.png)

### Git branch workspace

View branch status, switch or create branches, fetch, commit or commit and push, merge, and manage stashes from the composer branch chip, the session tab, and the workspace menu; review workspace diffs and per-message snapshots. See [the Git guide](docs/GIT.md).

![Git branch workspace](docs/images/git-branch.png)

### Skills management

Search, read, create, edit, delete and toggle global and project skills; discover and install skills from ClawHub, skills.sh and public GitHub repositories, previewing instructions and resources before install. See [Skills management](docs/SKILLS.md) for full steps and data locations.

![Skills management](docs/images/skills.png)

## Installation guide

Requires DeepSeek Harness **0.2.2-rc.5 or later (before 0.4.0)**.

DSH Center installs from a local bundle:

1. In the DSH sidebar, open **Plugins → Add Plugin** and add this repository as a local directory, or run `npm pack` first and add the generated `dsh-center-1.0.2.tgz`.
2. Enable the bundle and restart DeepSeek Harness when the plugin manager prompts.
3. Open **Settings** and confirm the **MCP**, **AGENTS.md**, and **Skills** entries appear.

When switching from `dsh-mcp-management`, `dsh-agents-md`, or `@milestone-l/dsh-git-branch-switcher`, MCP, rules, and Git data keep their existing locations.

Development checks: `npm test` and `npm pack --dry-run`; Node 22+.

## FAQ

- **The test succeeds, but tools do not appear in the session:** Check that the server is enabled and the correct project directory is selected, then start the next request. If tools are still missing, check for mount errors in the panel and make sure there are no servers with the same name in the global and project scopes.
- **After updating, `/mcp` is missing or the project list is incomplete:** Restart DeepSeek Harness and refresh the browser. Before restarting, you can also enter the project's absolute path in the project directory card.
- **Changes made by editing the configuration file have not taken effect:** Wait briefly or click **Reload**. If the panel reports a YAML error, fix it and reload; the plugin retains the previous working mount.
- **You see `already in use`:** Check for a server with the same name in the global and project scopes. If the global page detects a legacy configuration, use **Migrate to mcp.yml** in the previous MCP plugin first. The original configuration is backed up before migration.
- **A rules save reports a conflict:** The file changed elsewhere. Copy the editor content, use **Load from file** to get the latest version, merge, and save again.
- **A page reload cleared my draft:** Drafts live in page memory by design; closing or switching the page shows a confirmation prompt first. Save important changes before reloading.

## License

[MIT](LICENSE). Third-party sources and licenses are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Thanks

- [DeepSeek Harness](https://github.com/deepseek-ai) — the host platform DSH Center extends.
- [dsh-mcp-management](https://github.com/benzBrake/dsh-mcp-management) — the MCP host implementation and web UI code is adapted from this project.
- [dsh-agents-md](https://github.com/Ytibu/dsh-agents-md) — reference for the global/project rules editing workflow; the implementation here is independently developed.
- [dsh-git-branch-switcher](https://github.com/milestone-17/dsh-git-branch-switcher) — reference for the Git branch workflow and the `branch.<name>.dsh-base` merge-baseline convention.
- [dsh-skills-manager](https://github.com/MichengAI/dsh-skills-manager) — reference for skill management and online discovery.

Full provenance and license details: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
