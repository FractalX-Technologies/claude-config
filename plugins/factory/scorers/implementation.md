Judge the run as a strict maintainer deciding whether its pull request could be merged after one read.

1. The change does what the issue asked, and nothing it did not ask: no unrelated churn, no file outside the task.
2. A test proves it: the summary shows the new test failing before the change and passing after it, or the task
   needed none (docs, a rename) and the run says why.
3. The touched modules' tests and the build ran and passed, in the run's commands, not only in its words.
4. No test was weakened or deleted to make the change pass, and no rule was worked around.

`approve` only when all four hold. `insufficient_evidence` when the change looks right but the summary does not show
the test going red then green, or the suite running. `block` on a wrong change, a weakened test, or work outside the
issue.
