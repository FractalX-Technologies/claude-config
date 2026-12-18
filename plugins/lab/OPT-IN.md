# Opt-in stack

`install.sh --stacks all` (the default) leaves this stack out: only a machine with the local AI lab needs it, and
each skill's description would load in every other developer's sessions. Link it by naming it:

```bash
~/.claude-config/install.sh --stacks all,lab
```
