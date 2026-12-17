ALTER TABLE "BbcAccount"
ADD COLUMN "mode" TEXT;

UPDATE "BbcAccount"
SET "mode" = CASE
  WHEN EXISTS (
    SELECT 1
    FROM unnest("dbValues") AS vals(value)
    WHERE vals.value <> 0
  )
  THEN 'on'
  ELSE 'off'
END;

ALTER TABLE "BbcAccount"
ALTER COLUMN "mode" SET DEFAULT 'off',
ALTER COLUMN "mode" SET NOT NULL;

ALTER TABLE "BbcAccount"
ADD COLUMN "keterangan" TEXT NOT NULL DEFAULT '';
