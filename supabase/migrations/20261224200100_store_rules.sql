-- Rules added after the first schema:
--   * discount cap: someone without the "void" permission may give a discount up to settings.discountCapPct
--     (default 10%) if they have the "discount" permission (0% without it); above that, or for a piece with no
--     shop price, the sale needs a discount request that a manager approved, for exactly that cart.
--   * returns: only against an original, not-cancelled invoice, never more pieces than are left on it.
--   * every sale's total must add up from its lines.

create or replace function public.check_sale(sale_id text, d jsonb, me text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  it jsonb; list numeric; qty numeric; price numeric; list_total numeric := 0; items_total numeric := 0;
  total numeric; disc numeric; pct numeric; cap numeric; no_price boolean := false; ap jsonb; ap_id text; cart text;
begin
  if jsonb_typeof(d->'items') <> 'array' or jsonb_array_length(d->'items') = 0 then raise exception 'bad_sale' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(d->'items') loop
    qty := (it->>'qty')::numeric; price := (it->>'price')::numeric;
    if qty is null or qty <= 0 or qty <> trunc(qty) or price is null or price < 0 then raise exception 'bad_sale' using errcode = '22023'; end if;
    select (p.data->>'price')::numeric into list from public.products p where p.id = it->>'productId';
    if list is null or list <= 0 then no_price := true; else list_total := list_total + qty * list; end if;
    items_total := items_total + qty * price;
  end loop;
  disc := coalesce((d->>'discount')::numeric, 0); total := (d->>'total')::numeric;
  if total is null or total < 0 or disc < 0 or abs(total - (items_total - disc)) > 0.02 then raise exception 'bad_total' using errcode = '22023'; end if;

  if public.has_perm('void') then return; end if;
  cap := case when public.has_perm('discount')
    then least(100, greatest(0, coalesce((select (c.data->>'discountCapPct')::numeric from public.config c where c.id = 'settings'), 10)))
    else 0 end;
  pct := case when list_total > 0 then (list_total - total) / list_total * 100 else 0 end;
  if not no_price and pct <= cap + 0.01 then return; end if;

  -- above the cap: an approved, unused request of mine for this exact cart, at this total or more
  ap_id := d->>'approvalId';
  if ap_id is null then raise exception 'denied: discount above cap' using errcode = '42501'; end if;
  select a.data into ap from public.approvals a where a.id = ap_id for update;
  select string_agg((i->>'barcode') || 'x' || (i->>'qty'), ',' order by (i->>'barcode') || 'x' || (i->>'qty') collate "C")
    into cart from jsonb_array_elements(d->'items') i;
  if ap is null or ap->>'kind' <> 'discount' or ap->>'status' <> 'approved' or lower(ap->>'createdBy') <> me
     or ap ? 'usedBy' or ap->>'cartKey' is distinct from cart or total < coalesce((ap->>'total')::numeric, 0) - 0.01 then
    raise exception 'denied: discount above cap' using errcode = '42501';
  end if;
  update public.approvals a set data = a.data || jsonb_build_object('usedBy', sale_id), updated_at = now() where a.id = ap_id;
end $$;
revoke all on function public.check_sale(text, jsonb, text) from public, anon, authenticated;

create or replace function public.check_return(d jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare orig jsonb; l jsonb; i int; q numeric; left_qty numeric;
begin
  select s.data into orig from public.sales s where s.id = d->>'refSaleId';
  if orig is null or coalesce(orig->>'type', 'sale') <> 'sale' or coalesce((orig->>'voided')::boolean, false) then
    raise exception 'denied: return needs an original invoice' using errcode = '42501';
  end if;
  if jsonb_typeof(d->'lines') <> 'array' or jsonb_array_length(d->'lines') = 0 then raise exception 'bad_return' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(d->'lines') loop
    i := (l->>'i')::int; q := (l->>'qty')::numeric;
    if i is null or q is null or q <= 0 or i < 0 or i >= jsonb_array_length(orig->'items') then raise exception 'bad_return' using errcode = '22023'; end if;
    left_qty := (orig->'items'->i->>'qty')::numeric - coalesce((orig->'returnedQty'->>i::text)::numeric, 0);
    if q > left_qty then raise exception 'denied: more than was sold' using errcode = '42501'; end if;
  end loop;
end $$;
revoke all on function public.check_return(jsonb) from public, anon, authenticated;

create or replace function public.commit_ops(ops jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb; op text; col text; doc_id text; d jsonb; me text := public.auth_email();
  tbl text; existing jsonb; exists_row boolean; f jsonb; path text[]; step numeric; kind text;
  allowed boolean; n int := 0;
begin
  if me is null or not public.is_member() then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 2000 then
    raise exception 'bad_ops' using errcode = '22023';
  end if;

  for o in select * from jsonb_array_elements(ops) loop
    n := n + 1;
    op := o->>'op'; col := o->>'col'; doc_id := o->>'id'; d := o->'data';
    if op not in ('set','merge','del','inc') then raise exception 'bad_op %', n using errcode = '22023'; end if;
    if d is not null and jsonb_typeof(d) <> 'object' then raise exception 'bad_data %', n using errcode = '22023'; end if;

    -- single documents
    if col in ('settings','rates') then
      if op not in ('set','merge') then raise exception 'bad_op %', n using errcode = '22023'; end if;
      allowed := case col
        when 'rates' then public.has_perm('rates')
        else public.has_perm('settings')
          or (public.keys_within(d, array['variableCostRules']) and public.has_perm('expenses'))
          or (public.keys_within(d, array['sizes','colors','categories']) and public.has_perm('editProducts'))
      end;
      if not allowed then raise exception 'denied % %', col, op using errcode = '42501'; end if;
      if op = 'set' then update public.config set data = d, updated_at = now() where config.id = col;
      else update public.config set data = public.jsonb_deep_merge(data, d), updated_at = now() where config.id = col; end if;
      continue;
    end if;

    if doc_id is null or length(doc_id) = 0 or length(doc_id) > 80 then raise exception 'bad_id %', n using errcode = '22023'; end if;

    if col = 'members' then
      if not public.is_owner() then raise exception 'denied members' using errcode = '42501'; end if;
      doc_id := lower(doc_id);
      if op = 'del' then delete from public.members m where m.id = doc_id;
      elsif op = 'set' then insert into public.members as m (id, data) values (doc_id, d)
        on conflict (id) do update set data = excluded.data, updated_at = now();
      elsif op = 'merge' then update public.members m set data = public.jsonb_deep_merge(m.data, d), updated_at = now() where m.id = doc_id;
      else raise exception 'bad_op %', n using errcode = '22023'; end if;
      continue;
    end if;

    tbl := case col when 'products' then 'products' when 'productCosts' then 'product_costs' when 'sales' then 'sales'
      when 'stockMoves' then 'stock_moves' when 'expenses' then 'expenses' when 'rateHistory' then 'rate_history'
      when 'activity' then 'activity' when 'approvals' then 'approvals' else null end;
    if tbl is null then raise exception 'bad_col %', col using errcode = '22023'; end if;

    execute format('select data from public.%I where id = $1', tbl) into existing using doc_id;
    exists_row := existing is not null;

    -- permission per collection and kind of change
    allowed := false;
    if tbl = 'products' then
      if op = 'inc' then
        -- stock counters only: variants.<barcode>.qty / .sold. Someone who can only sell may only take
        -- pieces out (qty down, sold up); adding stock back needs receive/stocktake/returns/void/edit rights.
        allowed := true;
        for f in select * from jsonb_array_elements(coalesce(o->'f', '[]'::jsonb)) loop
          select array_agg(x) into path from jsonb_array_elements_text(f->0) x;
          if array_length(path, 1) <> 3 or path[1] <> 'variants' or path[3] not in ('qty','sold')
             or existing is null or existing #> path[1:2] is null then
            allowed := false;
          end if;
          if not (public.has_perm('receive') or public.has_perm('stocktake') or public.has_perm('returns')
                  or public.has_perm('void') or public.has_perm('editProducts')) then
            if (path[3] = 'qty' and (f->>1)::numeric > 0) or (path[3] = 'sold' and (f->>1)::numeric < 0) then allowed := false; end if;
          end if;
        end loop;
      elsif op = 'del' then allowed := public.has_perm('deleteProducts');
      elsif op = 'set' then allowed := public.has_perm('editProducts');
      else  -- merge
        allowed := public.has_perm('editProducts')
          or (public.keys_within(d, array['price','labelsPrinted','updatedAt']) and public.has_perm('prices'))
          or (public.keys_within(d, array['labelsPrinted']) and public.has_perm('labels'))
          or (public.has_perm('receive') and public.keys_within(d, array['updatedAt','labelsPrinted']));
      end if;
    elsif tbl = 'product_costs' then allowed := public.has_perm('costs');
    elsif tbl = 'expenses' then allowed := public.has_perm('expenses');
    elsif tbl = 'rate_history' then allowed := op = 'set' and not exists_row and public.has_perm('rates');
    elsif tbl = 'activity' then allowed := op = 'set' and not exists_row;
    elsif tbl = 'approvals' then
      if op = 'set' and not exists_row then
        -- anyone may ask; the request always starts pending and belongs to whoever sent it
        allowed := (d->>'kind' in ('void','return') and exists (select 1 from public.sales s where s.id = d->>'saleId'))
                   or d->>'kind' = 'discount';
        d := d || jsonb_build_object('status', 'pending', 'createdBy', me, 'requestedAt', (extract(epoch from now()) * 1000)::bigint)
               - 'decidedBy' - 'decidedAt' - 'usedBy';
      elsif op = 'merge' and exists_row and existing->>'status' = 'pending' then
        if public.keys_within(d, array['status','decidedByName']) and d->>'status' in ('approved','rejected') then
          -- the manager decides; approving also means they carry out the change themselves, under their own permissions
          allowed := case existing->>'kind' when 'void' then public.has_perm('void') when 'return' then public.has_perm('returns')
                                            when 'discount' then public.has_perm('void') else public.is_owner() end;
          d := d || jsonb_build_object('decidedBy', me, 'decidedAt', (extract(epoch from now()) * 1000)::bigint);
        elsif public.keys_within(d, array['status']) and d->>'status' = 'cancelled' then
          allowed := lower(existing->>'createdBy') = me;
        end if;
      end if;
    elsif tbl = 'stock_moves' then
      kind := d->>'type';
      allowed := op = 'set' and not exists_row and case kind
        when 'stocktake' then public.has_perm('stocktake')
        when 'receive' then public.has_perm('receive')
        else public.has_perm('editProducts') end;
    elsif tbl = 'sales' then
      if op = 'set' and not exists_row then
        allowed := coalesce(d->>'type', 'sale') = 'sale' or (d->>'type' = 'return' and public.has_perm('returns'));
        if allowed then
          if coalesce(d->>'type', 'sale') = 'sale' then perform public.check_sale(doc_id, d, me);
          else perform public.check_return(d); end if;
        end if;
      elsif op = 'merge' and exists_row then
        if public.keys_within(d, array['voided','voidedBy','voidedAt']) then
          -- a finished invoice is locked: only someone with the "void" permission (the manager) can cancel it
          allowed := public.has_perm('void');
        elsif public.keys_within(d, array['returnedQty']) then
          allowed := public.has_perm('returns');
        end if;
      else
        allowed := public.is_owner();   -- replacing or deleting an invoice (restore from backup)
      end if;
    end if;
    if not allowed then raise exception 'denied % %', col, op using errcode = '42501'; end if;

    -- who wrote it is always the signed-in person, never what the phone says (restore by the owner keeps it)
    if op = 'set' and d ? 'createdBy' and not public.is_owner() then d := d || jsonb_build_object('createdBy', me); end if;
    if op = 'set' and tbl in ('sales','stock_moves','activity','rate_history') and not (d ? 'createdBy') then
      d := d || jsonb_build_object('createdBy', me);
    end if;

    if op = 'del' then
      execute format('delete from public.%I where id = $1', tbl) using doc_id;
    elsif op = 'set' then
      execute format('insert into public.%I as t (id, data) values ($1, $2)
        on conflict (id) do update set data = excluded.data, updated_at = now()', tbl) using doc_id, d;
    elsif op = 'merge' then
      if not exists_row then
        execute format('insert into public.%I (id, data) values ($1, $2)', tbl) using doc_id, d;
      else
        execute format('update public.%I set data = public.jsonb_deep_merge(data, $2), updated_at = now() where id = $1', tbl) using doc_id, d;
      end if;
    else -- inc
      for f in select * from jsonb_array_elements(coalesce(o->'f', '[]'::jsonb)) loop
        select array_agg(x) into path from jsonb_array_elements_text(f->0) x;
        step := (f->>1)::numeric;
        if step is null or abs(step) > 100000 then raise exception 'bad_inc %', n using errcode = '22023'; end if;
        execute format('update public.%I set data = jsonb_set(data, $2, to_jsonb(coalesce((data #>> $2)::numeric, 0) + $3), true),
          updated_at = now() where id = $1', tbl) using doc_id, path, step;
      end loop;
    end if;

    -- approval requests always leave a line in the activity log, written here so the phone can't skip it
    if tbl = 'approvals' then
      insert into public.activity (id, data) values (gen_random_uuid()::text, jsonb_build_object(
        'date', to_char(now() at time zone 'Asia/Damascus', 'YYYY-MM-DD'),
        'createdAt', (extract(epoch from now()) * 1000)::bigint, 'createdBy', me,
        'by', coalesce(public.member_data()->>'name', case when public.is_owner() then 'المدير' else me end),
        'action', 'approval', 'ref', doc_id,
        'text', case when op = 'set' then 'طلب موافقة: ' || coalesce(d->>'summary', '')
                     else case d->>'status' when 'approved' then 'وافق على الطلب: ' when 'rejected' then 'رفض الطلب: ' else 'لغى الطلب: ' end
                          || coalesce(existing->>'summary', '') || ' (طلب ' || coalesce(existing->>'requestedByName', existing->>'createdBy', '') || ')' end));
    end if;
  end loop;
end $$;

revoke all on function public.commit_ops(jsonb) from public, anon;
grant execute on function public.commit_ops(jsonb) to authenticated;
