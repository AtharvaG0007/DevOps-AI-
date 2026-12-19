# GitHub installation authorization

The previous callback stored an installation ID after validating only workspace state. The new callback requires a signed, expiring browser state, a one-time GitHub OAuth code, user access to that installation and proof of personal account ownership or active organization administration. It checks workspace administration again after provider verification. Read-only repository, branch and commit requests use short-lived installation tokens.

`node_modules/.bin/tsx --test apps/api/src/lib/github.test.ts` passed both state and foreign account rejection tests. A real restricted GitHub App installation, OAuth redirect, organization permissions and expired credentials still require staging verification.
