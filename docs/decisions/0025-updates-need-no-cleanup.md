# 0025: Updates never need cleaning up
- **Status:** accepted
- **Date:** 2026-12-15
- **Decided by:** the owner ("make sure if we update the core module or really the whole reviewist
  app in the future, we wont have to clean anything up", and "the template should be a package
  but we should have as much as possible centrally located to make it easier to update and
  remove")

Adds to [0024](0024-v1-1-feedback-and-agents.md); nothing is superseded.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| What's in an app | Either Reviewist's (replaced whole on update) or the developer's (never touched) | Shared files: an update must merge the developer's edits |
| The template | A package the developer configures and mounts in one place; its code stays central | Copying template code into the app: every update means merging by hand, and removing it means hunting for files |
| The developer's part | Store functions, `identify`, the mount and options, kept small and versioned as a public API | - |
| Saved notes and reports | Carry a format version; older versions are read and upgraded on the next write | Migrations run by hand |
| Files Reviewist writes | Marked as managed and replaced on update; left alone, with a message, if the developer edited them | Overwriting: loses the developer's work |
| Checking it | Steps that change what goes in an app test updating from the previous release and that nothing is left behind | - |
