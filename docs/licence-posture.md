# Licence posture (2026-12-14, Bino decision)

Licences do not block the sid-saas build or tests; distribution
paperwork is Bino's to file. See `docs/g1-g9-decision.md` for the
template merge decision this sits under.

This repo has no model route to decide: it is the read-only template
library slice (seed → CLI → bridge → UI). Mint/version/resolve remain
`sid` core surfaces (named unauthenticated-by-absence in
`docs/authz.md`, not invented here). If a future model-backed route
lands, it follows the established pattern: free/local default,
premium registry-selected override `enabled: false`, vault references
only, nothing hardcoded.
