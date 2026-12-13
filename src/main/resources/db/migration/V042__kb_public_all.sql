-- Public pages can publish every document (except visibility: private and internal "_" files), not only the ones
-- marked visibility: public. Spaces already published opted in to show their documentation: turn it on for them.
ALTER TABLE kb_spaces ADD COLUMN IF NOT EXISTS public_all BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE kb_spaces SET public_all = TRUE WHERE public_enabled = TRUE;
