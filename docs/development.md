# Local tooling and recovery

Use the existing checkout. Application builds use Node 22. For GSD 1.25.0 use Node 24 or newer, npm 10 or newer and Codex CLI 0.130.0 or newer. Inspect any existing project or home configuration first. Generated Codex hooks and skills use local paths and stay outside Git. Preserve any existing files during upgrades.

From the project root on a fresh checkout run the official installer with `npx @opengsd/gsd-core@1.25.0 --codex --local`. Review trust settings before enabling hooks. Codex can discover local skills even when the project is untrusted. Run `node .codex/gsd-core/bin/gsd-tools.cjs init onboard --raw` to inspect the existing project, then use `$gsd-progress` to review unresolved work. Use .planning/STATE.md and the numbered verification records for handoff. Agent-authored documentation remains subject to repository review.

For an absent Unslop installation, use this Bash sequence to obtain the reviewed directory unchanged. Preserve the bundled CC BY 4.0 notice and author attribution to Damir Sokolovsky.

```bash
set -eo pipefail
test ! -e .agents/skills/unslop
source_dir=$(mktemp -d)
git clone --filter=blob:none --no-checkout https://github.com/heydamir/unslop.git "$source_dir"
mkdir -p .agents
git -C "$source_dir" archive 7b01aa91a3f0074dadc00d6d4b3d098ab12dcbfd skills/unslop | tar x -C .agents
test -f .agents/skills/unslop/SKILL.md
```

Reload Codex and check for the local gsd-onboard, gsd-map-codebase and unslop skills. Inspect the installed SKILL.md files before use. These tools are not runtime dependencies.

To resume application work, restore the approved Git revision, run npm ci, load environment settings separately using the README, then run the CI checks and the [Chromium journey](../e2e/README.md). Restart the API, SPA and worker as separate processes where needed. A Git revision does not contain ignored secrets, running processes or database state. Follow [migration recovery](migrations.md) for data restoration.
