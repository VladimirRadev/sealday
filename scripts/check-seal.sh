#!/bin/sh
# Runs one check script against the running local stack, then deletes its test users.
#   sh scripts/check-seal.sh scripts/check-envelopes.mjs
set -u
log=$(mktemp)
AMPLIFY_BACKEND_URL="${AMPLIFY_BACKEND_URL:-http://localhost:3001}" \
AMPLIFY_BACKEND_PUBLISHABLE_KEY="${AMPLIFY_BACKEND_PUBLISHABLE_KEY:-hpk_v1.local}" \
CHECK_PASSWORD="$(openssl rand -base64 18)" node "$1" | tee "$log"
# tee hides node's exit code, so read the verdict from the log.
if grep -q '^FAIL' "$log" || ! grep -q 'checks passed' "$log"; then status=1; else status=0; fi
for email in $(sed -n 's/^test user: //p' "$log"); do
  aws amplifygen3 local backend user delete --email "$email" --yes >/dev/null && echo "deleted test user $email"
done
exit $status
