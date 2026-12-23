#!/usr/bin/env bash
set -euo pipefail
: "${PG_CONTAINER:?Temporary postgres service required}"
psql_fixture(){ docker exec -i "$PG_CONTAINER" psql -X -U fixture_admin -d fixture -v ON_ERROR_STOP=1 -Atq "$@"; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
DIR=$(cd "$(dirname "$0")" && pwd)
psql_fixture < "$DIR/fixture.sql"
psql_fixture < "$DIR/migration.sql"
psql_fixture -c 'select version()'
A=$(printf 'a%.0s' {1..64}); B=$(printf 'b%.0s' {1..64}); C=$(printf 'c%.0s' {1..64})
admin='8728511614' # Existing application role; all review/profile records are synthetic.
id1='11111111-1111-4111-8111-111111111111'
id2='22222222-2222-4222-8222-222222222222'
id3='33333333-3333-4333-8333-333333333333'
begin(){ psql_fixture -c "select dating_review_transition('$1','begin',jsonb_build_object('id','$2','challenge_hash','$C','photo_hash','$A','photo_cipher','fixture','birth_date','2000-01-01','consent_version','manual-review-v1'))"; }
submit_sql(){ printf "select dating_review_transition('%s','submit',jsonb_build_object('id','%s','challenge_hash','%s','selfie_hash','%s','selfie_cipher','fixture'));" "$1" "$2" "$C" "$B"; }
decide_sql(){ printf "select dating_review_transition('%s','admin_decide',jsonb_build_object('id','%s','decision','approved','reason','manual_face_match'));" "$admin" "$1"; }
cancel_sql(){ printf "select dating_review_transition('%s','cancel',jsonb_build_object('id','%s'));" "$1" "$2"; }
admin_read(){ psql_fixture -c "select dating_review_transition('$admin','admin_read',jsonb_build_object('id','$1')) ->> 'owner'"; }
# Two separate psql connections. First keeps its transaction open so second
# encounters the genuine PostgreSQL row/advisory lock before the first commits.
race(){
  local name="$1" first="$2" second="$3"
  printf 'BEGIN;\n%s\nSELECT pg_sleep(1);\nCOMMIT;\n' "$first" | psql_fixture > "$tmp/$name-a" &
  local p1=$!
  sleep .15
  printf 'SET statement_timeout = 8000;\n%s\n' "$second" | psql_fixture > "$tmp/$name-b" &
  local p2=$!
  wait "$p1"; wait "$p2"
}
expect_pair(){
 python3 - "$tmp/$1-a" "$tmp/$1-b" "$2" "$3" <<'PY'
import json,sys
vals=[]
for fname in sys.argv[1:3]:
 with open(fname) as f:
  vals.extend(json.loads(x) for x in f if x.strip().startswith('{'))
assert len(vals)==2, vals
got=sorted(x.get('error',x.get('status')) for x in vals)
assert got==sorted(sys.argv[3:5]),(got,vals)
print("PASS",sys.argv[1].split('/')[-1].replace('-a',''),got)
PY
}
begin 'fixture-submit' "$id1"
race submit "$(submit_sql fixture-submit "$id1")" "$(submit_sql fixture-submit "$id1")"
expect_pair submit pending REPLAY
begin 'fixture-decision' "$id2"
psql_fixture -c "$(submit_sql fixture-decision "$id2")"
admin_read "$id2"
race decide_cancel "$(decide_sql "$id2")" "$(cancel_sql fixture-decision "$id2")"
# Cancel is allowed after approved until commit, so it may cancel an approved review;
# valid states: both sequentially approved→cancelled, OR cancel wins and decision REPLAY.
python3 - "$tmp/decide_cancel-a" "$tmp/decide_cancel-b" <<'PY'
import sys,json
a=[]
for p in sys.argv[1:]:
 a.extend(json.loads(line) for line in open(p) if line.strip().startswith('{'))
assert len(a)==2,a
assert sorted(x.get('error',x.get('status')) for x in a) in [sorted(['approved','cancelled']),sorted(['cancelled','REPLAY'])],a
print('PASS decide_cancel',a)
PY
test "$(psql_fixture -c "select status||':'||(photo_cipher is null)::text||':'||(selfie_cipher is null)::text from dating_manual_reviews where id='$id2'")" = 'cancelled:true:true'
begin 'fixture-profile' "$id3"
psql_fixture -c "$(submit_sql fixture-profile "$id3")"
admin_read "$id3"
psql_fixture -c "$(decide_sql "$id3")"
commit="select dating_review_transition('fixture-profile','profile_commit',jsonb_build_object('record',jsonb_build_object('telegram_id','fixture-profile','age',extract(year from age((now() at time zone 'UTC')::date,date '2000-01-01'))::int,'gender','male','birth_date','2000-01-01','profile_for','self','owner_consent',true,'photo_url','fixturePhoto'),'id','$id3','expected_existing',false,'expected_old_photo','','photo_changed',true,'photo_hash','$A'));"
race profile_commit "$commit" "$commit"
expect_pair profile_commit manual_approved PHOTO_CHANGED
test "$(psql_fixture -c "select count(*) from dating_profiles where telegram_id='fixture-profile'")" = 1
test "$(psql_fixture -c "select status||':'||(photo_cipher is null)::text||':'||(selfie_cipher is null)::text from dating_manual_reviews where id='$id3'")" = 'committed:true:true'
# Independent expiry cleanup job function, not a production cron scheduler.
id4='44444444-4444-4444-8444-444444444444'
begin 'fixture-expiry' "$id4"
psql_fixture -c "update dating_manual_reviews set expires_at=now()-interval '1 second' where id='$id4'; select dating_review_purge();"
test "$(psql_fixture -c "select status||':'||(photo_cipher is null)::text||':'||(challenge_hash is null)::text from dating_manual_reviews where id='$id4'")" = 'expired:true:true'
echo 'PASS independent TTL purge'
echo 'PASS ALL 4 CHECKS — synthetic isolated PostgreSQL, no live VibeGo data'
