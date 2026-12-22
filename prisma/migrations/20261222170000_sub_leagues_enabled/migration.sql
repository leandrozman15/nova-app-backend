-- Sub-ligas a pedido: apagadas por defecto, se habilitan desde el panel de Fluxion.
ALTER TABLE "League" ADD COLUMN "subLeaguesEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Las ligas que ya tienen sub-ligas quedan habilitadas para no cortarles nada.
UPDATE "League" SET "subLeaguesEnabled" = true
WHERE "id" IN (SELECT DISTINCT "parentId" FROM "League" WHERE "parentId" IS NOT NULL);
