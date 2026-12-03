-- Apply after ORM table bootstrap, using the Supabase database owner.
-- Application writes go through FastAPI; authenticated Data API access is read-only.
BEGIN;

ALTER TABLE public.evidence ADD COLUMN IF NOT EXISTS uploaded_by_id INTEGER
  REFERENCES public.users(id);

CREATE OR REPLACE FUNCTION public.reject_case_event_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'case_events is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS case_events_append_only ON public.case_events;
CREATE TRIGGER case_events_append_only BEFORE UPDATE OR DELETE ON public.case_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_case_event_mutation();
REVOKE ALL ON FUNCTION public.reject_case_event_mutation() FROM PUBLIC;

-- Private helper schema avoids exposing security-definer functions as Data API RPCs.
CREATE SCHEMA IF NOT EXISTS cyber_private;
REVOKE ALL ON SCHEMA cyber_private FROM PUBLIC;
GRANT USAGE ON SCHEMA cyber_private TO authenticated;

CREATE OR REPLACE FUNCTION cyber_private.current_user_id()
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT id FROM public.users WHERE auth_uid = (SELECT auth.uid())::text
$$;
REVOKE ALL ON FUNCTION cyber_private.current_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cyber_private.current_user_id() TO authenticated;

CREATE OR REPLACE FUNCTION cyber_private.can_read_case(case_id INTEGER)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.complaints c
    JOIN public.stations st ON st.id = c.station_id
    JOIN public.districts d ON d.id = st.district_id
    JOIN public.users u ON u.auth_uid = (SELECT auth.uid())::text
    WHERE c.id = case_id AND (
      (u.role = 'citizen' AND c.citizen_id = u.id)
      OR (u.role IN ('io','sho','sp','state_nodal','i4c_admin') AND (
        c.owner_id = u.id
        OR EXISTS (SELECT 1 FROM public.complaint_contributors cc
                   WHERE cc.complaint_id = c.id AND cc.user_id = u.id)
        OR (u.role IN ('io','sho') AND u.station_id = c.station_id)
        OR (u.role = 'sp' AND u.district_id = d.id)
        OR (u.role = 'state_nodal' AND u.state_id = d.state_id)
        OR u.role = 'i4c_admin'
      ))
    )
  )
$$;
REVOKE ALL ON FUNCTION cyber_private.can_read_case(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cyber_private.can_read_case(INTEGER) TO authenticated;

-- Deny default access to every sensitive table. Policies below grant only SELECT.
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['users','complaints','evidence','entities','case_events',
    'notifications','complaint_contributors','suspects','suspect_reports','sla_policies',
    'bank_hold_requests','callback_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', tab);
  END LOOP;
END;
$$;

GRANT SELECT ON public.users, public.complaints, public.notifications,
  public.evidence, public.entities, public.case_events TO authenticated;

DROP POLICY IF EXISTS own_user_read ON public.users;
CREATE POLICY own_user_read ON public.users FOR SELECT TO authenticated
  USING (id = (SELECT cyber_private.current_user_id()));
DROP POLICY IF EXISTS case_read ON public.complaints;
CREATE POLICY case_read ON public.complaints FOR SELECT TO authenticated
  USING (cyber_private.can_read_case(id));
DROP POLICY IF EXISTS notification_read ON public.notifications;
CREATE POLICY notification_read ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT cyber_private.current_user_id()));
DROP POLICY IF EXISTS evidence_read ON public.evidence;
CREATE POLICY evidence_read ON public.evidence FOR SELECT TO authenticated
  USING (uploaded_by_id = (SELECT cyber_private.current_user_id())
         OR cyber_private.can_read_case(complaint_id));
DROP POLICY IF EXISTS entity_read ON public.entities;
CREATE POLICY entity_read ON public.entities FOR SELECT TO authenticated
  USING (cyber_private.can_read_case(complaint_id));
DROP POLICY IF EXISTS event_read ON public.case_events;
CREATE POLICY event_read ON public.case_events FOR SELECT TO authenticated
  USING (cyber_private.can_read_case(complaint_id));

COMMIT;
