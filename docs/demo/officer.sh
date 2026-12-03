#!/usr/bin/env bash
# Demo helper (owner: Pratham): plays the officer and the bank for the newest complaint,
# so the citizen tracker updates live during the pitch. Run from the repo root:
#   bash docs/demo/officer.sh <command>
# Commands: who | ack | info | close | bank-received | bank-hold
# Needs the API on localhost:8000 (dev auth, X-Demo-User) and its SQLite DB.
set -euo pipefail
API=${API:-http://localhost:8000}
DB=${DB:-api/cyber_suraksha.db}
BANK_USER=${BANK_USER:-35}  # seed: "SBI Fraud Desk"

q() {  # first column of the first row (sqlite3 ships with macOS; python3 as a fallback)
  if command -v sqlite3 >/dev/null; then sqlite3 "$DB" "$1" | head -1 | cut -d'|' -f1
  else python3 -c "import sqlite3,sys; r=sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchone(); print(r[0] if r else '')" "$DB" "$1"; fi
}
ID=$(q "select id from complaints order by id desc limit 1")
[ -n "$ID" ] || { echo "No complaints yet. File one in the app first."; exit 1; }
ACK=$(q "select ack_no from complaints where id=$ID")
OWNER=$(q "select owner_id from complaints where id=$ID")
OWNER_NAME=$(q "select name from users where id=$OWNER")

act() {  # $1 action_code, $2 note
  curl -sS -o /dev/null -w "  $1 -> HTTP %{http_code}\n" -X POST "$API/officer/cases/$ID/actions" \
    -H "X-Demo-User: $OWNER" -H "Content-Type: application/json" \
    -d "{\"action_code\":\"$1\",\"note\":\"$2\"}"
}
bank() {  # $1 status, $2 note
  HOLD=$(q "select id from bank_hold_requests where complaint_id=$ID")
  [ -n "$HOLD" ] || { echo "No bank hold on $ACK (Golden Hour case with a bank chosen?)"; exit 1; }
  curl -sS -o /dev/null -w "  bank $1 -> HTTP %{http_code}\n" -X POST "$API/bank/requests/$HOLD/status" \
    -H "X-Demo-User: $BANK_USER" -H "Content-Type: application/json" \
    -d "{\"status\":\"$1\",\"note\":\"$2\"}"
}

echo "Complaint $ACK (id $ID), now with $OWNER_NAME (user $OWNER)"
case "${1:-who}" in
  who) ;;
  ack) act acknowledge "Case received. Contacting your bank now." ;;
  info) act info_requested "Please share the caller's number and a screenshot of the SMS you received." ;;
  close)
    act action_taken "Suspect account frozen; money held by the bank."
    act close "Case resolved. Refund process started with your bank." ;;
  bank-received) bank received "Hold request received by SBI fraud desk" ;;
  bank-hold) bank on_hold "Rs 40,000 frozen in the suspect account" ;;
  *) echo "Unknown command. Use: who | ack | info | close | bank-received | bank-hold"; exit 1 ;;
esac
