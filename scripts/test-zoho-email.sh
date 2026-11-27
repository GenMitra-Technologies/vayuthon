#!/usr/bin/env bash
set -euo pipefail

token=${ZOHO_SEND_MAIL_TOKEN:-}
token=${token#Zoho-enczapikey }
if [[ -z "$token" || "$token" == *$'\r'* || "$token" == *$'\n'* ]]; then
  echo 'Set ZOHO_SEND_MAIL_TOKEN to your Zoho send-mail token before running this script.' >&2
  exit 2
fi
unset ZOHO_SEND_MAIL_TOKEN

response_file=$(mktemp)
trap 'rm -f "$response_file"' EXIT

http_status=$(
  printf 'Authorization: Zoho-enczapikey %s\n' "$token" |
    curl --disable --silent --show-error --max-time 30 \
      --header @- \
      --header 'Accept: application/json' \
      --header 'Content-Type: application/json' \
      --output "$response_file" \
      --write-out '%{http_code}' \
      --data-binary '{
        "from": {"address": "vayuthon@genmitra.com"},
        "to": [{"email_address": {"address": "hello@genmitra.com", "name": "GenMitra Innovations LLP"}}],
        "subject": "Test Email",
        "htmlbody": "<div><b> Test email sent successfully. </b></div>"
      }' \
      'https://cpaas.zoho.in/v1.1/email'
)

printf 'HTTP %s\n' "$http_status"
cat "$response_file"
printf '\n'
if [[ "$http_status" != 2[0-9][0-9] ]]; then
  exit 1
fi
