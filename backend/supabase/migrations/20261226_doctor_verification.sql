-- Doctor verification for self-registered clinicians.
-- Safe to re-run. Existing doctors default to verified so current accounts keep working.

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'verified';

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_verification_status_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_verification_status_check
    CHECK (verification_status IN ('pending', 'verified', 'rejected'));

-- Existing rows receive the default. Keep every current doctor verified.
UPDATE public.profiles
SET verification_status = 'verified'
WHERE verification_status IS NULL
   OR verification_status NOT IN ('pending', 'verified', 'rejected');

CREATE INDEX IF NOT EXISTS idx_profiles_doctor_verification
    ON public.profiles (verification_status)
    WHERE role = 'doctor';

CREATE INDEX IF NOT EXISTS idx_audit_action
    ON public.audit_logs (action);

CREATE INDEX IF NOT EXISTS idx_audit_actor_id
    ON public.audit_logs (actor_id);
