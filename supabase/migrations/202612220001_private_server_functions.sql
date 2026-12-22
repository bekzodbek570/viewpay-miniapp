-- Only the trusted backend may invoke these privileged functions.
-- No data is read, changed or deleted by this migration.
revoke execute on function public.create_dating_match(),
  public.register_viewpay_user(bigint,text,bigint),
  public.request_viewpay_withdrawal(bigint,bigint,text),
  public.rls_auto_enable()
from public, anon, authenticated;

grant execute on function public.create_dating_match(),
  public.register_viewpay_user(bigint,text,bigint),
  public.request_viewpay_withdrawal(bigint,bigint,text),
  public.rls_auto_enable()
to service_role;
