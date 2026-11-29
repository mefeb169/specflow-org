#!/usr/bin/env bash
. "$(dirname "$0")/../_shared/lib.sh"
make_repos
write_config
# One feature in the backlog; the request is research, so the PM should create a brief and dispatch the researcher, not search itself.
write_backlog defined null
