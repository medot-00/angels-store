-- Role test for the store's database rules. Run the whole file as ONE query in the Supabase SQL editor.
-- It makes test users and data, runs about 60 checks as owner / manager / seller / anonymous, then ends with
-- an error on purpose: the error text is the list of results, and the error rolls everything back.
-- ===== test setup (all rolled back at the end) =====
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'owner@test.invalid', '', now(), now(), now());
insert into public.app_owner(email) values ('owner@test.invalid');

do $test$
declare
  steps jsonb := $j$[
   ["owner@test.invalid","O1 whoami","select public.whoami()->>'role'"],
   ["owner@test.invalid","O2 make sara","select public.create_staff_login('Sara','Testpass123')"],
   ["owner@test.invalid","O3 make mona","select public.create_staff_login('mona','Testpass456')"],
   ["owner@test.invalid","O4 sara again","select public.create_staff_login('sara','Testpass999')"],
   ["owner@test.invalid","O5 bad name","select public.create_staff_login('a b','Testpass999')"],
   ["owner@test.invalid","O5b short pass","select public.create_staff_login('rana','short')"],
   ["owner@test.invalid","O6 sara member","select public.commit_ops('[{\"op\":\"set\",\"col\":\"members\",\"id\":\"sara@staff.angels.invalid\",\"data\":{\"name\":\"Sara\",\"active\":true,\"perms\":{\"labels\":true,\"discount\":true}}}]')::text"],
   ["owner@test.invalid","O7 mona member","select public.commit_ops('[{\"op\":\"set\",\"col\":\"members\",\"id\":\"mona@staff.angels.invalid\",\"data\":{\"name\":\"Mona\",\"active\":true,\"perms\":{\"costs\":true,\"allSales\":true,\"reports\":true,\"expenses\":true,\"activity\":true,\"discount\":true,\"prices\":true,\"returns\":true,\"void\":true,\"receive\":true,\"editProducts\":true,\"deleteProducts\":true,\"stocktake\":true,\"labels\":true,\"rates\":true,\"settings\":true,\"export\":true}}}]')::text"],
   ["owner@test.invalid","O8 product+cost+cap","select public.commit_ops('[{\"op\":\"set\",\"col\":\"products\",\"id\":\"p1\",\"data\":{\"name\":\"test dress\",\"price\":50,\"variants\":{\"28420001\":{\"qty\":5,\"sold\":0}}}},{\"op\":\"set\",\"col\":\"productCosts\",\"id\":\"p1\",\"data\":{\"cost\":20}},{\"op\":\"merge\",\"col\":\"settings\",\"data\":{\"discountCapPct\":10}}]')::text"],
   ["postgres","P1 sara hash ok","select (encrypted_password = extensions.crypt('Testpass123', encrypted_password))::text || ' confirmed=' || (email_confirmed_at is not null)::text from auth.users where email='sara@staff.angels.invalid'"],
   ["postgres","P2 sara identity","select count(*)::text from auth.identities where email='sara@staff.angels.invalid' and provider='email'"],
   ["sara@staff.angels.invalid","S1 whoami","select (public.whoami()->>'role') || ' ' || (public.whoami()->>'name')"],
   ["sara@staff.angels.invalid","S2 sees costs rows","select count(*)::text from public.product_costs"],
   ["sara@staff.angels.invalid","S3 sees members rows","select count(*)::text from public.members"],
   ["sara@staff.angels.invalid","S4 make login","select public.create_staff_login('evil','Password123')"],
   ["sara@staff.angels.invalid","S5 change mona pass","select public.set_staff_password('mona','Password123')::text"],
   ["sara@staff.angels.invalid","S6 make self manager","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"members\",\"id\":\"sara@staff.angels.invalid\",\"data\":{\"perms\":{\"void\":true}}}]')::text"],
   ["sara@staff.angels.invalid","S7 sell 5% off","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s1\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":2.5,\"total\":47.5,\"createdBy\":\"mona@staff.angels.invalid\"}},{\"op\":\"inc\",\"col\":\"products\",\"id\":\"p1\",\"f\":[[[\"variants\",\"28420001\",\"qty\"],-1],[[\"variants\",\"28420001\",\"sold\"],1]]}]')::text"],
   ["postgres","P3 s1 createdBy forced","select data->>'createdBy' from public.sales where id='s1'"],
   ["sara@staff.angels.invalid","S8 sell 30% off","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s2\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":15,\"total\":35}}]')::text"],
   ["sara@staff.angels.invalid","S8b wrong total","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s2b\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":0,\"total\":10}}]')::text"],
   ["sara@staff.angels.invalid","S9 cancel own invoice","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"sales\",\"id\":\"s1\",\"data\":{\"voided\":true}}]')::text"],
   ["sara@staff.angels.invalid","S9b change invoice total","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"sales\",\"id\":\"s1\",\"data\":{\"total\":1}}]')::text"],
   ["sara@staff.angels.invalid","S9c overwrite invoice","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s1\",\"data\":{\"type\":\"sale\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":0,\"total\":50}}]')::text"],
   ["sara@staff.angels.invalid","S10 add stock","select public.commit_ops('[{\"op\":\"inc\",\"col\":\"products\",\"id\":\"p1\",\"f\":[[[\"variants\",\"28420001\",\"qty\"],1]]}]')::text"],
   ["sara@staff.angels.invalid","S10b change price","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"products\",\"id\":\"p1\",\"data\":{\"price\":1}}]')::text"],
   ["sara@staff.angels.invalid","S11 ask to cancel s1","select public.commit_ops('[{\"op\":\"set\",\"col\":\"approvals\",\"id\":\"a1\",\"data\":{\"kind\":\"void\",\"saleId\":\"s1\",\"summary\":\"cancel s1\",\"status\":\"approved\"}}]')::text"],
   ["postgres","P4 a1 status","select data->>'status' || ' by ' || (data->>'createdBy') from public.approvals where id='a1'"],
   ["sara@staff.angels.invalid","S11b approve own","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"approvals\",\"id\":\"a1\",\"data\":{\"status\":\"approved\"}}]')::text"],
   ["sara@staff.angels.invalid","S12 return","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"r0\",\"data\":{\"type\":\"return\",\"refSaleId\":\"s1\",\"lines\":[{\"i\":0,\"qty\":1}],\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":47.5}],\"total\":-47.5}}]')::text"],
   ["sara@staff.angels.invalid","S13 sees sales rows","select count(*)::text from public.sales"],
   ["sara@staff.angels.invalid","S14 write cost","select public.commit_ops('[{\"op\":\"set\",\"col\":\"productCosts\",\"id\":\"p1\",\"data\":{\"cost\":1}}]')::text"],
   ["sara@staff.angels.invalid","S14b read expenses/activity","select (select count(*) from public.expenses)::text || '/' || (select count(*) from public.activity)::text"],
   ["sara@staff.angels.invalid","S15 ask 30% discount","select public.commit_ops('[{\"op\":\"set\",\"col\":\"approvals\",\"id\":\"a2\",\"data\":{\"kind\":\"discount\",\"cartKey\":\"28420001x1\",\"total\":35,\"summary\":\"30%\"}}]')::text"],
   ["mona@staff.angels.invalid","M1 whoami","select public.whoami()->>'role'"],
   ["mona@staff.angels.invalid","M1b sees costs","select count(*)::text from public.product_costs"],
   ["mona@staff.angels.invalid","M2 approve a2","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"approvals\",\"id\":\"a2\",\"data\":{\"status\":\"approved\",\"decidedByName\":\"Mona\"}}]')::text"],
   ["sara@staff.angels.invalid","S16 sell 30% with ok","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s3\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"approvalId\":\"a2\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":15,\"total\":35}}]')::text"],
   ["sara@staff.angels.invalid","S17 reuse approval","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s5\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"approvalId\":\"a2\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":15,\"total\":35}}]')::text"],
   ["mona@staff.angels.invalid","M3 manager sells 30%","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s4\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-24\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":2,\"price\":50}],\"discount\":30,\"total\":70}}]')::text"],
   ["mona@staff.angels.invalid","M4 approve a1","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"approvals\",\"id\":\"a1\",\"data\":{\"status\":\"approved\",\"decidedByName\":\"Mona\"}}]')::text"],
   ["mona@staff.angels.invalid","M5 cancel s1","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"sales\",\"id\":\"s1\",\"data\":{\"voided\":true,\"voidedBy\":\"Mona\"}}]')::text"],
   ["mona@staff.angels.invalid","M6 return on cancelled s1","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"r1\",\"data\":{\"type\":\"return\",\"refSaleId\":\"s1\",\"lines\":[{\"i\":0,\"qty\":1}],\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":47.5}],\"total\":-47.5}}]')::text"],
   ["mona@staff.angels.invalid","M7 return with no invoice","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"r2\",\"data\":{\"type\":\"return\",\"lines\":[{\"i\":0,\"qty\":1}],\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"total\":-50}}]')::text"],
   ["mona@staff.angels.invalid","M8 return 1 of 2 on s4","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"r3\",\"data\":{\"type\":\"return\",\"refSaleId\":\"s4\",\"lines\":[{\"i\":0,\"qty\":1}],\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":35}],\"total\":-35}},{\"op\":\"merge\",\"col\":\"sales\",\"id\":\"s4\",\"data\":{\"returnedQty\":{\"0\":1}}}]')::text"],
   ["mona@staff.angels.invalid","M9 return 2 more on s4","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"r4\",\"data\":{\"type\":\"return\",\"refSaleId\":\"s4\",\"lines\":[{\"i\":0,\"qty\":2}],\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":2,\"price\":35}],\"total\":-70}}]')::text"],
   ["mona@staff.angels.invalid","M10 make login","select public.create_staff_login('evil','Password123')"],
   ["postgres","P5 approval log lines","select count(*)::text from public.activity where data->>'action'='approval'"],
   ["sara@staff.angels.invalid","R1 seller sets rate","select public.commit_ops('[{\"op\":\"set\",\"col\":\"rates\",\"data\":{\"SYP\":999,\"mode\":\"manual\"}}]')::text"],
   ["sara@staff.angels.invalid","R2 seller rate history","select public.commit_ops('[{\"op\":\"set\",\"col\":\"rateHistory\",\"id\":\"rh1\",\"data\":{\"SYP\":999}}]')::text"],
   ["sara@staff.angels.invalid","R3 seller may fetch rate","select public.has_perm('rates')::text"],
   ["mona@staff.angels.invalid","R4 manager may fetch rate","select public.has_perm('rates')::text"],
   ["mona@staff.angels.invalid","R5 manager sets rate","select public.commit_ops('[{\"op\":\"set\",\"col\":\"rates\",\"data\":{\"SYP\":144,\"mode\":\"sptoday\",\"buy\":142}},{\"op\":\"set\",\"col\":\"rateHistory\",\"id\":\"rh2\",\"data\":{\"SYP\":144,\"date\":\"2026-12-25\"}}]')::text"],
   ["sara@staff.angels.invalid","R6 seller reads rate","select data->>'SYP' from public.config where id='rates'"],
   ["sara@staff.angels.invalid","R7 sale keeps its rate","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s9\",\"data\":{\"type\":\"sale\",\"date\":\"2026-12-25\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":0,\"total\":50,\"currency\":\"USD\",\"rates\":{\"SYP\":144},\"totalSYP\":7200}},{\"op\":\"inc\",\"col\":\"products\",\"id\":\"p1\",\"f\":[[[\"variants\",\"28420001\",\"qty\"],-1],[[\"variants\",\"28420001\",\"sold\"],1]]}]')::text"],
   ["postgres","P9 s9 rate stored","select coalesce(data#>>'{rates,SYP}','none') || ' / ' || coalesce(data->>'totalSYP','none') from public.sales where id='s9'"],
   ["sara@staff.angels.invalid","R8 seller edits sale rate","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"sales\",\"id\":\"s9\",\"data\":{\"rates\":{\"SYP\":100}}}]')::text"],
   ["owner@test.invalid","O9 new pass for sara","select public.set_staff_password('sara','Newpass789')::text"],
   ["postgres","P6 sara new hash","select (encrypted_password = extensions.crypt('Newpass789', encrypted_password))::text from auth.users where email='sara@staff.angels.invalid'"],
   ["owner@test.invalid","O10 stop sara","select public.commit_ops('[{\"op\":\"merge\",\"col\":\"members\",\"id\":\"sara@staff.angels.invalid\",\"data\":{\"active\":false}}]')::text"],
   ["sara@staff.angels.invalid","S18 stopped whoami","select public.whoami()->>'role'"],
   ["sara@staff.angels.invalid","S19 stopped sells","select public.commit_ops('[{\"op\":\"set\",\"col\":\"sales\",\"id\":\"s6\",\"data\":{\"type\":\"sale\",\"items\":[{\"productId\":\"p1\",\"barcode\":\"28420001\",\"qty\":1,\"price\":50}],\"discount\":0,\"total\":50}}]')::text"],
   ["owner@test.invalid","O11 remove mona login","select public.remove_staff_login('mona')::text"],
   ["postgres","P7 mona users/identities","select (select count(*) from auth.users where email='mona@staff.angels.invalid')::text || '/' || (select count(*) from auth.identities where email='mona@staff.angels.invalid')::text"],
   ["anon","A1 anon whoami","select public.whoami()->>'role'"],
   ["anon","A2 anon commit","select public.commit_ops('[]')::text"],
   ["anon","A3 anon products","select count(*)::text from public.products"],
   ["anon","A4 anon make login","select public.create_staff_login('x','Password123')"]
  ]$j$;
  s jsonb; who text; uid uuid; v text; r text := '';
begin
  for s in select * from jsonb_array_elements(steps) loop
    who := s->>0;
    execute 'reset role';
    if who = 'postgres' then
      perform set_config('request.jwt.claims', '', true);
    elsif who = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    else
      select id into uid from auth.users where email = who;
      perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    begin
      execute s->>2 into v;
      r := r || E'\n' || (s->>1) || ' => ' || coalesce(v, 'null');
    exception when others then
      r := r || E'\n' || (s->>1) || ' => ERR ' || sqlerrm;
    end;
  end loop;
  execute 'reset role';
  raise exception 'TEST RESULTS (rolled back):%', r;
end $test$;
