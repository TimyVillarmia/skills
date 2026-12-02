# Contributing to .NET Engineering Agent Skills

Thanks for your interest in contributing! This repository provides Agent Skills for .NET 10 backend engineering, FastEndpoints REPR APIs, and project/vertical-slice scaffolding.

## Ways to contribute

- **Report issues or inaccuracies:** Open an issue using the [issue chooser](https://github.com/TimyVillarmia/skills/issues/new/choose) (bug report, feature request, or blank issue).
- **Improve existing skills:** Clarify guidance, update APIs for .NET 10 LTS, fix broken links, or add missing edge cases in `skills/`.
- **Improve `dotnet-scaffold`:** Fix or extend `skills/dotnet-scaffold/scripts/scaffold.cs` and templates under `skills/dotnet-scaffold/assets/`.
- **Propose a new skill:** Open an issue first to discuss scope and fit before building a large new skill.

## Repository layout

- `skills/` — Skill directories (`dotnet`, `fastendpoints`, `dotnet-scaffold`), each with a `SKILL.md` entry point and optional `references/`, `scripts/`, or `assets/`.
- `scripts/validate_skills.py` — Validates all skills against the Agent Skills specification and progressive-disclosure rules.
- `.github/workflows/validate.yml` — Runs `validate_skills.py` automatically on pull requests touching `skills/**`.
- `.antigravity-plugin/plugin.json` — Plugin manifest for Antigravity.
- `docs/` — Static site for the live showcase and benchmark.

## Skill authoring guidelines

When adding or editing files under `skills/`:

1. **Follow the Agent Skills format:** Each skill directory must contain a `SKILL.md` with valid YAML frontmatter (`name` matching the directory name in lowercase kebab-case, and a clear `description` explaining when to trigger the skill).
2. **Keep `SKILL.md` concise:** Use progressive disclosure—keep `SKILL.md` focused on routing and core rules (under 500 lines and 20,000 characters), and place deep-dive guidance in `references/*.md`.
3. **Keep links and Markdown valid:** Ensure all relative links resolve to existing files/anchors and all fenced code blocks are properly closed.

## Local validation

Before opening a pull request, run the skill validator (requires Python 3.12+):

```bash
python3 scripts/validate_skills.py
```

If you modify `skills/dotnet-scaffold/`, verify the scaffold runner and generated solution build cleanly with the .NET 10 SDK (see `mise.toml` for the pinned version).

## Pull request checklist

- [ ] Changes are focused and scoped to a clear fix or improvement.
- [ ] `python3 scripts/validate_skills.py` passes with 0 errors.
- [ ] `README.md` is updated if you added or renamed a skill or reference file.
- [ ] You agree that your contributions will be licensed under the [MIT License](LICENSE).
