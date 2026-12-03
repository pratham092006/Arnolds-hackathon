-- Missed-deadline reports (rule 8). Apply after 001_hardening.sql and after the ORM has
-- created public.escalation_reports, using the Supabase database owner.
-- Same protection as case_events: append-only, row-level security, read-only Data API access.
BEGIN;

CREATE OR REPLACE FUNCTION public.reject_escalation_report_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'escalation_reports is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS escalation_reports_append_only ON public.escalation_reports;
CREATE TRIGGER escalation_reports_append_only BEFORE UPDATE OR DELETE ON public.escalation_reports
  FOR EACH ROW EXECUTE FUNCTION public.reject_escalation_report_mutation();
REVOKE ALL ON FUNCTION public.reject_escalation_report_mutation() FROM PUBLIC;

ALTER TABLE public.escalation_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.escalation_reports FROM anon, authenticated;
GRANT SELECT ON public.escalation_reports TO authenticated;

-- Officers who can read the case can read its reports. Citizens never see officer records.
DROP POLICY IF EXISTS escalation_report_read ON public.escalation_reports;
CREATE POLICY escalation_report_read ON public.escalation_reports FOR SELECT TO authenticated
  USING (
    cyber_private.can_read_case(complaint_id)
    AND EXISTS (SELECT 1 FROM public.users u
                WHERE u.auth_uid = (SELECT auth.uid())::text
                  AND u.role IN ('io','sho','sp','state_nodal','i4c_admin'))
  );

COMMIT;
