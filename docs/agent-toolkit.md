# AWS Agent Toolkit: how the aws-amplify skill was used

Installed on 19 Dec 2026 with the AWS CLI 2.44.4:

```
$ aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code --region us-east-1 --no-sign-request
  Installed aws-amplify (v3) to Claude Code — ~/.claude/skills.
$ aws agent-toolkit list-installed-skills
{ "skills": [ { "agent": "Claude Code", "name": "aws-amplify", "path": "~/.claude/skills/aws-amplify/SKILL.md" } ] }
```

The coding agent (Claude Code) loaded the skill at the start of the build and followed its references:

| Step | Skill reference | What it decided in this repo |
|---|---|---|
| Gen 3 or Gen 2 | `SKILL.md` "Decide First" | New project, no Amplify files: Gen 3 with database and sign-in |
| Local stack | `backend-local-setup.md`, `backend-local-run.md` | `aws amplifygen3 local init --type fullstack`, `local run` on Docker (colima) |
| Schema | `backend-migrations-create.md` | One file in `migrations/`, created with `local migration create`, never edited after `apply` |
| Access rules | `backend-auth-grants-rls.md`, `backend-auth-policies.md` | Grants + RLS + policies in the same migration, `(select auth.uid())`, no `USING (true)`, `search_path = ''` on the two definer functions |
| Client | `backend-sdk-client.md`, `backend-sdk-auth.md` | `createClient<Database>` with the publishable key only; email/password sign-up and sign-in |
| Pages | `backend-page-with-login.md` | Sign-in form and session check on load |
| Types and lint | `backend-migrations-seed-types.md` | `local gen-types --output-file src/lib/db.types.ts`, `local db lint` returns `[]` |
| Deploy | `deployment-deploy.md` | `aws amplifygen3 deploy` to `preview` first, production after the preview is checked |
