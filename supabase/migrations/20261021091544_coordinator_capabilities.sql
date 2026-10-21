-- Coordinator accounts retain a single global role but receive scoped
-- workstream capabilities. This prevents content staff from inheriting event
-- operations or administrator access.
CREATE TABLE public.coordinator_capabilities (
  coordinator_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  can_manage_operations BOOLEAN NOT NULL DEFAULT true,
  can_manage_content BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (can_manage_operations OR can_manage_content)
);

-- Preserve current coordinator behaviour after deployment.
INSERT INTO public.coordinator_capabilities (coordinator_id, can_manage_operations, can_manage_content)
SELECT id, true, false
FROM public.profiles
WHERE role = 'coordinator'
ON CONFLICT (coordinator_id) DO NOTHING;

ALTER TABLE public.coordinator_capabilities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coordinator_capabilities FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.coordinator_capabilities TO service_role;
