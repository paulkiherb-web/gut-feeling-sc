# Architecture
- Keep prompt experiments in the dedicated prompt-lab page and test-scanner-prompt function; never mutate production scanner prompts or dispatch scan events from experiments, to preserve the existing scanning flow.
- Use the server-only AI Gateway SDK for the isolated prompt-lab model calls; the browser consumes authenticated SSE to avoid exposing workspace credentials.
- Keep the v3 scorer as a pure shared module under supabase/functions/_shared and invoke it through the authenticated laboratory endpoint; one reference implementation makes server results reproducible and testable without trusting AI minutes.
