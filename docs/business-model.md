# DevOps AI business model

## Initial ideal customer profile

Start with small software agencies and SaaS teams that:
- deploy several customer-facing applications,
- use GitHub plus Vercel and/or Supabase,
- do not have a dedicated platform engineering team,
- lose developer time investigating deployment or production failures.

Avoid selling to every developer. Start with one workflow: investigate a failed deployment by correlating deployment events, recent commits and related platform logs.

## Value proposition

"Reduce the time spent gathering evidence across GitHub, hosting and database tools before a developer can decide what to fix."

Do not promise automatic root-cause certainty or autonomous production fixes. Measure:
- time from incident report to first useful evidence,
- time to verified diagnosis,
- number of tool switches avoided,
- repeat usage per workspace,
- repeat usage per workspace.

## Customer discovery

- BYOK means model-provider usage is paid directly by the customer, limiting platform AI costs.
- Validate product workflows and customer needs before deciding on packaging or monetisation.

## First 30 customer conversations

1. Interview 10 small software agencies.
2. Ask for a recent real deployment incident and observe their debugging workflow.
3. Measure how long evidence gathering takes.
4. Run a guided prototype investigation using customer-approved, non-sensitive logs.
5. Offer a paid pilot to teams with recurring incidents.
6. Continue only if customers use the product on real incidents and pay for repeated value.

## Go-to-market

- Founder-led outreach to local and remote software agencies.
- Technical teardown posts showing real failure investigation methodology.
- Open-source sample MCP tools to attract developers.
- Short demos focused on one deployment failure, not broad "AI DevOps" claims.
- Partner with small agencies that manage multiple client deployments.

## Core business risk

Production incidents may be infrequent for small customers. A single-use debugging assistant may have weak retention. Add recurring value only where customer evidence supports it: CI failure triage, release health summaries, recurring deployment reports or multi-project incident history.
