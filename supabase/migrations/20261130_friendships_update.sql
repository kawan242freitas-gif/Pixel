-- Upsert de amizade também exige UPDATE; faltava a política.
drop policy if exists "users update their friendships" on public.friendships;
create policy "users update their friendships" on public.friendships for update to authenticated
using ((auth.uid() = user_a) or (auth.uid() = user_b))
with check ((auth.uid() = user_a) or (auth.uid() = user_b));
