-- Apply after gym groups v14. Existing assignments have no recorded payment option.
begin;

alter table public.gym_membership_periods
 add column if not exists payment_type text check(payment_type in ('full','installment'));
alter table public.gym_income_entries
 add column if not exists walk_in_username text check(length(walk_in_username) between 1 and 80);

-- Extend the installed, gym-scoped implementations while preserving the RPC contract.
do $migration$
declare definition text;
begin
 definition:=pg_get_functiondef('public.gym_group_action_v4(text,jsonb)'::regprocedure);
 execute replace(definition,' No payment was processed.','');

 definition:=pg_get_functiondef('public.gym_group_action_v5(text,jsonb)'::regprocedure);
 if position('walk_in_username' in definition)=0 then
  definition:=replace(definition,'memo text;reason text;', 'memo text;walk_in text;reason text;');
  definition:=replace(definition,'''record_payment'',''record_refund''', '''record_payment'',''record_refund'',''record_walk_in''');
  definition:=replace(definition,$old$  source_id:=case$old$,$new$
  if action='record_walk_in' then
   walk_in:=btrim(coalesce(doc->>'walkInUsername',''), E' \t\n\r');
   if length(walk_in) not between 1 and 80 or walk_in ~ '[[:cntrl:]]' or doc->>'currency' is distinct from 'PHP' then
    raise exception 'Enter a walk-in username of 1 to 80 characters and use PHP';
   end if;
  end if;
  source_id:=case$new$);
  definition:=replace(definition,$old$case when action='record_payment' then 'payment' else 'refund' end$old$,
   $new$case when action='record_refund' then 'refund' else 'payment' end$new$);
  definition:=replace(definition,$old$or prior.notes<>memo or$old$,
   $new$or prior.notes<>memo or prior.walk_in_username is distinct from walk_in or$new$);
  definition:=replace(definition,$old$   else
    select * into original$old$,$new$   elsif action='record_walk_in' then
    insert into public.gym_income_entries(gym_id,request_id,walk_in_username,plan_name,kind,amount,currency,received_on,method,notes,recorded_by)
    values(gid,request_key,walk_in,'Walk-in','payment',amount_value,'PHP',paid_date,payment_method,memo,uid);
   else
    select * into original$new$);
  definition:=replace(definition,$old$coalesce(nullif(u.raw_user_meta_data->>'username',''),nullif(u.raw_user_meta_data->>'display_name',''),'Former member') as member_name,
   coalesce(nullif(a$old$,$new$coalesce(e.walk_in_username,(select original_payment.walk_in_username from public.gym_income_entries original_payment where original_payment.id=e.payment_id),nullif(u.raw_user_meta_data->>'username',''),nullif(u.raw_user_meta_data->>'display_name',''),'Former member') as member_name,
   coalesce(nullif(a$new$);
  execute definition;
 end if;

 definition:=pg_get_functiondef('public.gym_group_action_v10_impl(text,jsonb)'::regprocedure);
 if position('walk_in_username' in definition)=0 then
  definition:=replace(definition,'paid_date date;', 'paid_date date;payment_type text;');
  definition:=replace(definition,$old$  if object_id is null then
   perform public.gym_group_action_v5('assign_plan',jsonb_build_object('userId',target,'planId',plan.id,'startsOn',start_day,'endsOn',end_day));
  else$old$,$new$
  payment_type:=doc->>'paymentType';
  if payment_type is not null then
   if object_id is not null or payment_type not in ('full','installment') then
    raise exception 'Choose a payment option for the new assignment';
   end if;
   request_key:=(doc->>'requestId')::uuid;
   if request_key is null then raise exception 'Missing assignment request ID';end if;
   payload:=jsonb_build_object('assignment',doc-'gymId'-'requestId');
   select b.payload into prior from public.gym_payment_batches b where b.gym_id=g.id and b.request_id=request_key;
   if prior is not null then
    if prior<>payload then raise exception 'This assignment request was already used for different details';end if;
    return public.gym_group_action_v10('admin_data','{}');
   end if;
   if payment_type='installment' and coalesce(doc->>'amount','0') !~ '^\d{1,6}(\.\d{1,2})?$' then
    raise exception 'Enter a first payment with up to two decimal places';
   end if;
   amount_value:=case when payment_type='full' then plan.price else coalesce(doc->>'amount','0')::numeric end;
   if payment_type='installment' and amount_value>0 and amount_value>=plan.price then
    raise exception 'The first installment must be less than the plan fee. Choose Full payment to pay the entire fee';
   end if;
  end if;
  if object_id is null then
   perform public.gym_group_action_v5('assign_plan',jsonb_build_object('userId',target,'planId',plan.id,'startsOn',start_day,'endsOn',end_day));
   if payment_type is not null then
    update public.gym_membership_periods p set payment_type=doc->>'paymentType'
     where p.gym_id=g.id and p.user_id=target and p.starts_on=start_day and not p.cancelled returning p.* into period_row;
    if amount_value>0 then
     perform public.gym_group_action_v5('record_payment',jsonb_build_object(
      'periodId',period_row.id,'amount',amount_value::text,'receivedOn',today,
      'method',doc->>'method','requestId',gen_random_uuid()));
    end if;
    insert into public.gym_payment_batches values(g.id,request_key,payload);
   end if;
  else$new$);
  definition:=replace(definition,$old$ elsif action='pay_member' then$old$,$new$ elsif action='pay_member' then
  if doc ? 'walkInUsername' then
   if target is not null then raise exception 'Choose either a member or a walk-in';end if;
   perform public.gym_group_action_v5('record_walk_in',doc);
   return public.gym_group_action_v10('admin_data','{}');
  end if;$new$);
  definition:=replace(definition,$old$coalesce((select u.raw_user_meta_data->>'username' from auth.users u where u.id=e.member_id),'Former member')$old$,
   $new$coalesce(e.walk_in_username,(select original_payment.walk_in_username from public.gym_income_entries original_payment where original_payment.id=e.payment_id),(select u.raw_user_meta_data->>'username' from auth.users u where u.id=e.member_id),'Former member')$new$);
  definition:=replace(definition,$old$select e.*,coalesce(u.raw_user_meta_data->>'username','Former member')$old$,
   $new$select e.*,coalesce(e.walk_in_username,(select original_payment.walk_in_username from public.gym_income_entries original_payment where original_payment.id=e.payment_id),u.raw_user_meta_data->>'username','Former member')$new$);
  definition:=replace(definition,$old$lower(coalesce(u.raw_user_meta_data->>'username','Former member')||' '||e.plan_name)$old$,
   $new$lower(coalesce(e.walk_in_username,(select original_payment.walk_in_username from public.gym_income_entries original_payment where original_payment.id=e.payment_id),u.raw_user_meta_data->>'username','Former member')||' '||e.plan_name)$new$);
  execute definition;
 end if;
end$migration$;

notify pgrst,'reload schema';
commit;
