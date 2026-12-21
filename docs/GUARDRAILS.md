# Guardrails: what is checked automatically

Every push and pull request runs `.github/workflows/ci.yml`. The two publishing workflows re-run the same gate first, so a failing check blocks deployment.

| Check | Where | What it stops |
|---|---|---|
| Licence registry | `scripts/check_compliance.py`, `config/geodata_registry.json` | An external layer with no licence, publisher, origin, attribution or an unknown tier; a share-alike layer not flagged as such |
| Built layers | same | A `wards.json` or `slums.json` whose licence is not in the registry |
| Provenance | `config/geodata_sources.json` | A layer used without a recorded download hash |
| Price table tiers | same | Restricted-licence rows in the public master table or public `rent.json`; unregistered `source_id` |
| Release policy | `config/release_policy.json` | Restricted rent files in the site while the policy forbids them (warning if the repo is public) |
| Files | same | New tracked files over 25 MB (historic ones are listed in `config/large_file_allowlist.txt`), tokens and private keys |
| Attribution | `scripts/build_attribution.py` | `ATTRIBUTION.md` out of date with the registries |
| Data contracts | `tests/test_geodata.py` | Too few wards, open rings, shapes outside the city, bad ward-rent roll-ups |
| Model | `tests/test_model_guardrails.py` | Honest (nested CV) R² below the per-city floor, weights not matching features, map showing a different model than the config, growth claims without the noise-null test |
| Web | `tests/test_web_static.py`, `tests/test_smoke_browser.py` | JavaScript that does not parse, wrong script order, a city that errors on load, a Rents tab that does not open |

## Rules for changes
- New external data: add it to `config/geodata_registry.json` first (licence, origin, share-alike, `terms_verified`), build it with a script that records the sha256, then run `python scripts/build_attribution.py`.
- Restricted data never goes in a public file. Before making the repo or site public set `allow_restricted_rent_in_site` and `allow_restricted_layers_in_site` to `false` in `config/release_policy.json` (both are true since 2026-12-20 by owner decision).
- Refitting a model (`price_model.py`, `price_model_final.py`, `price_model_checks.py`, then `price_model_sizes.py`, which the rent export needs) must keep the floors in `tests/test_model_guardrails.py`. Raise a floor when a model improves; never lower one to make a build pass.

## Still to do on GitHub (cannot be set from code)
Branch protection on `main`: require the `checks` job to pass and a pull request before merging.
