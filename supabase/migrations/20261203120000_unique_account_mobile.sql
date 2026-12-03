-- Require account mobiles to be unique after normalizing common Indian formats.
-- Existing profiles may contain duplicates; detect them before creating the index
-- so operators can resolve the conflicting accounts explicitly.
DO $$
DECLARE
  duplicate_numbers TEXT;
BEGIN
  SELECT string_agg(phone_key || ' (' || account_count || ' accounts)', ', ')
    INTO duplicate_numbers
  FROM (
    SELECT normalized.phone_key, count(*) AS account_count
    FROM (
      SELECT id,
        CASE
          WHEN length(digits) = 12 AND left(digits, 2) = '91' THEN right(digits, 10)
          WHEN length(digits) = 11 AND left(digits, 1) = '0' THEN right(digits, 10)
          ELSE digits
        END AS phone_key
      FROM (
        SELECT id, regexp_replace(coalesce(phone, ''), '\D', '', 'g') AS digits
        FROM public.profiles
        WHERE phone IS NOT NULL AND btrim(phone) <> ''
      ) source
    ) normalized
    GROUP BY normalized.phone_key
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_numbers IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot enforce unique account mobiles. Resolve these existing duplicate numbers first: %', duplicate_numbers;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_unique_normalized_phone_idx
ON public.profiles (
  (
    CASE
      WHEN length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) = 12
        AND left(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 2) = '91'
        THEN right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10)
      WHEN length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) = 11
        AND left(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 1) = '0'
        THEN right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10)
      ELSE regexp_replace(coalesce(phone, ''), '\D', '', 'g')
    END
  )
)
WHERE phone IS NOT NULL AND btrim(phone) <> '';
