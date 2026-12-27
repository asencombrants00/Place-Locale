create or replace function public.pl_journal_touch() returns trigger language plpgsql set search_path='' as $$
begin
 if (to_jsonb(new)-'front_slot'-'updated_at') is distinct from (to_jsonb(old)-'front_slot'-'updated_at') then
   new.updated_at=clock_timestamp();
 else
   new.updated_at=old.updated_at;
 end if;
 return new;
end $$;
