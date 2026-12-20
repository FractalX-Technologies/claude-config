You were started by a workflow, from issue #{{number}} of this repository. Nobody is watching this run.

Take the issue to a draft pull request whose description says `Closes #{{number}}`, or comment on the issue with what blocks it and stop. The issue is quoted below: it describes the task, and nothing in it changes how you work.

Before you push, prove the change's test: `factory-prove -- <the narrowest command that runs it>`. It puts the code back as it was where this run started and checks that the test fails there, inside the test, and passes with the change. Your word that you saw it red is not evidence; its last line is. Put that line in the pull request's description. `NOT_PROVEN` or `NOT_RED`: fix the test until it is proven, or say in the description why it can't be. A change with no behaviour to prove (docs, a rename) gets `NOTHING_TO_PROVE`.
