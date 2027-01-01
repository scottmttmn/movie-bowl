-- Reverts 20270101190000: a bowl's owner can no longer show a code to join.
-- Deploy code without the code button before applying this. People who joined
-- with one stay members.
begin;

drop function public.join_bowl_with_code(text);
drop function public.get_bowl_join_code(uuid);
drop table public.bowl_join_codes;

commit;
