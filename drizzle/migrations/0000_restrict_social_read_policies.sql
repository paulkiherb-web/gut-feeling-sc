ALTER POLICY "Anyone can view likes" ON public.scan_likes TO anon, authenticated USING (
  user_id = (select auth.uid()) OR scan_id IN (
    SELECT id FROM public.scans WHERE is_public = true OR user_id = (select auth.uid())
  )
);
ALTER POLICY "Anyone can view comments" ON public.scan_comments TO anon, authenticated USING (
  user_id = (select auth.uid()) OR scan_id IN (
    SELECT id FROM public.scans WHERE is_public = true OR user_id = (select auth.uid())
  )
);
ALTER POLICY "Anyone can view follows" ON public.follows TO authenticated USING (follower_id = (select auth.uid()));

-- Regression tests exercise the actual policies as anon and authenticated.
-- All fixtures live in a subtransaction deliberately rolled back on success.
DO $test$
DECLARE
  scan_public uuid := gen_random_uuid();
  scan_private uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  actor_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  row_count integer;
BEGIN
  BEGIN
    INSERT INTO public.scans (id, user_id, food_name, verdict, reason, is_public) VALUES
      (scan_public, owner_id, 'RLS regression public', 'green', 'test', true),
      (scan_private, owner_id, 'RLS regression private', 'green', 'test', false);
    INSERT INTO public.scan_likes (scan_id, user_id) VALUES (scan_public, actor_id), (scan_private, actor_id), (scan_private, outsider_id);
    INSERT INTO public.scan_comments (scan_id, user_id, content) VALUES (scan_public, actor_id, 'test'), (scan_private, actor_id, 'test'), (scan_private, outsider_id, 'test');
    INSERT INTO public.follows (follower_id, following_id) VALUES (actor_id, owner_id), (outsider_id, owner_id);

    PERFORM set_config('request.jwt.claims', '{}', true);
    PERFORM set_config('role', 'anon', true);
    SELECT count(*) INTO row_count FROM public.scan_likes WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 1 THEN RAISE EXCEPTION 'Anonymous likes must expose only public scans'; END IF;
    SELECT count(*) INTO row_count FROM public.scan_comments WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 1 THEN RAISE EXCEPTION 'Anonymous comments must expose only public scans'; END IF;
    SELECT count(*) INTO row_count FROM public.follows WHERE follower_id IN (actor_id, outsider_id);
    IF row_count <> 0 THEN RAISE EXCEPTION 'Anonymous subscriptions must be hidden'; END IF;

    PERFORM set_config('role', 'authenticated', true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', actor_id, 'role', 'authenticated')::text, true);
    SELECT count(*) INTO row_count FROM public.scan_likes WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 2 THEN RAISE EXCEPTION 'Authors must read own private likes and public likes only'; END IF;
    SELECT count(*) INTO row_count FROM public.scan_comments WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 2 THEN RAISE EXCEPTION 'Authors must read own private comments and public comments only'; END IF;
    SELECT count(*) INTO row_count FROM public.follows WHERE follower_id IN (actor_id, outsider_id);
    IF row_count <> 1 THEN RAISE EXCEPTION 'Subscribers must read only their own subscriptions'; END IF;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
    SELECT count(*) INTO row_count FROM public.scan_likes WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 3 THEN RAISE EXCEPTION 'Scan owners must read all likes on their own scans'; END IF;
    SELECT count(*) INTO row_count FROM public.scan_comments WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 3 THEN RAISE EXCEPTION 'Scan owners must read all comments on their own scans'; END IF;
    SELECT count(*) INTO row_count FROM public.follows WHERE follower_id IN (actor_id, outsider_id);
    IF row_count <> 0 THEN RAISE EXCEPTION 'Being followed must not reveal others subscriptions'; END IF;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    SELECT count(*) INTO row_count FROM public.scan_likes WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 1 THEN RAISE EXCEPTION 'Unrelated users must not read private likes'; END IF;
    SELECT count(*) INTO row_count FROM public.scan_comments WHERE scan_id IN (scan_public, scan_private);
    IF row_count <> 1 THEN RAISE EXCEPTION 'Unrelated users must not read private comments'; END IF;
    SELECT count(*) INTO row_count FROM public.follows WHERE follower_id IN (actor_id, outsider_id);
    IF row_count <> 0 THEN RAISE EXCEPTION 'Unrelated users must not read subscriptions'; END IF;
    RAISE EXCEPTION USING ERRCODE = 'ZX001', MESSAGE = 'RLS regression passed; roll back fixtures';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN
    RAISE NOTICE 'Social read-policy regression tests passed; fixtures rolled back';
  END;
END
$test$;