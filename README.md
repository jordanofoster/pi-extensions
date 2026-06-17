# pi-extensions

Personal set of Pi extensions and associated notes on harness engineering for Small Language Models (SLMs). Currently this is mostly a lift of [itayinbarr/little-coder](https://github.com/itayinbarr/little-coder) since it contains some useful starting points.

## Philosophy

Based on Anthropic's *[Scaling Managed Agents](https://www.anthropic.com/engineering/managed-agents)* there is a documented need for harnesses to not encode assumptions about the models they are in, since guardrails, RAG and other mechanisms that are useful for smaller models tend to inhibit models with stronger post-training or world knowledge that permits them to infer correct tasking that previous weak models may have struggled to recall.

However, little-coder's results on benchmarks note that model-harness fit have drastic effects on the results of evals. meaning that to some extent to get top results on benchmarks with the assumption of translation to real-world tasking. This repository is therefore an attempt at trying to help small models perform at their best without bloating the context window for stronger models.

Principles on which this foundation is built are as follows:

### Prefer reactive guardrails

Or put more specifically, don't assume model incompetence until it has been demonstrated.

In theory, a well-designed reactive guardrail prevents chains of action that would be inadvisable in the absolute majority of situations. A competent model never trips it and thus never incurs the context tax; an incompetent model does and gets steered accordingly (and the context overhead has been demonstrated as necessary).

This also scales with the amount of incompetence; if a model messes up once, gets steered and then never performs the same mistake again, it only incurs the overhead once. 

Such reactive guardrails may *seem* redundant for a frontier model until it hits a niche situation where it tries to reach the objective by any means necessary, including 'bad' ideas; see [Claude Fable is relentlessly proactive](https://simonwillison.net/2026/Jun/11/fable-is-relentlessly-proactive/) for an example of how even smart models can waste time/tokens on low-yield approaches.

### Lean on decoder-level interventions where possible

There is no greater way to restrict the agent from doing anything *but* what you want than at the decoder/API level. If the agent physically *cannot fulfill* a failure mode, then you save tokens spent at the harness level blocking and redirecting the agent.
