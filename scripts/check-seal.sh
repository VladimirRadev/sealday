#!/bin/sh
# Runs scripts/check-seal.mjs against the running local stack, then deletes its three test users.
set -u
log=$(mktemp)
AMPLIFY_BACKEND_URL="${AMPLIFY_BACKEND_URL:-http://localhost:3001}" \
AMPLIFY_BACKEND_PUBLISHABLE_KEY="${AMPLIFY_BACKEND_PUBLISHABLE_KEY:-hpk_v1.local}" \
CHECK_PASSWORD="$(openssl rand -base64 18)" node scripts/check-seal.mjs | tee "$log"
status=$?
for email in $(sed -n 's/^test user: //p' "$log"); do
  aws amplifygen3 local backend user delete --email "$email" --yes >/dev/null && echo "deleted test user $email"
done
exit $status
