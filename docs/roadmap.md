# Next experiments

[简体中文](zh/roadmap.md) · [Project home](../README.md)

The [holdout comparison](experiment-report.md) shows how an obsolete tag can rule out valid products several turns later. Start by tracing when the query first diverges from the request.

1. **Does explicit removal help?** Add an update step that distinguishes adding, replacing and dropping a constraint. Keep the model and catalog fixed. Check whether stale tags, false refusals and invalid recommendations fall together. Keep published cases for regression testing and reserve fresh conversations for confirmation.
2. **Do live models show the same trade-off?** Estimate cost on one development task. Pin model versions, tool settings and output limits, then rotate the four groups across paired tasks. Report provider errors, latency and cost separately for each language.
3. **Can a judge flag misleading explanations?** Calibrate reviewers on development examples. Draw equal samples from each group and double-review a subset independently. Report sample counts, confusion matrices and severe false accepts. Keep the judge advisory until agreement is adequate for the decision.
4. **Can the workflow support a team?** Before a shared deployment, add authentication, isolated records, request budgets, resumable jobs and a durable queue. Document consent and provenance for any real user conversations.

For the [scenario workflows](legacy.md), hold model choices fixed and vary context length and verification separately. Measure speed on live endpoints.
