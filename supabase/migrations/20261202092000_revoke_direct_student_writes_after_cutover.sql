-- CUTOVER ONLY: apply this migration after BOTH production student frontends
-- are deployed with the student-review Edge Function and save_revision_test_result RPC.
-- Applying it before that deployment breaks the currently deployed legacy clients.
revoke insert, update, delete on public.student_card_progress from anon, authenticated;
revoke insert, update, delete on public.review_events from anon, authenticated;
revoke insert, update, delete on public.revision_test_results from anon, authenticated;
