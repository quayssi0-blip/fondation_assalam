CREATE TABLE IF NOT EXISTS public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN ('super_admin', 'content_manager', 'messages_manager')
  ),
  created_by UUID REFERENCES public.admins(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS invitations_expiration_idx
  ON public.invitations (expires_at);

CREATE INDEX IF NOT EXISTS invitations_creator_idx
  ON public.invitations (created_by);

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.invitations FROM anon, authenticated;
GRANT ALL ON TABLE public.invitations TO service_role;
