-- Application data only; no auth/session credentials or ephemeral telemetry.
-- Explicit server role check AND revoked public execution prevent browser access.
create or replace function public.vibe_backup_snapshot() returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare t text; v jsonb; out_data jsonb := '{}'::jsonb;
begin
 if current_user <> 'service_role' then raise exception 'server only' using errcode='42501'; end if;
 foreach t in array array['dating_likes','dating_matches','dating_messages','dating_profiles','mafia_games','referral_rewards','referrals','users','vibe_bot_users','vibe_calls','vibe_conversations','vibe_members','vibe_messages','vibe_users','viewpay_earnings','viewpay_stories','viewpay_story_comments','viewpay_story_likes','viewpay_story_views','viewpay_video_tasks','viewpay_withdrawals','withdrawal_requests','youtube_subscribers'] loop
   if pg_total_relation_size(to_regclass(format('public.%I',t))) > 12582912 then raise exception 'backup size limit'; end if;
   execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into v;
   out_data := out_data || jsonb_build_object(t,v);
   if octet_length(out_data::text)>6291456 then raise exception 'backup data limit'; end if;
 end loop;
 return out_data;
end; $$;
revoke execute on function public.vibe_backup_snapshot() from public,anon,authenticated;
grant execute on function public.vibe_backup_snapshot() to service_role;
