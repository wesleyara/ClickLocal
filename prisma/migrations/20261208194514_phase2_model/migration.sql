-- AlterTable
ALTER TABLE "activity_log" ADD COLUMN "actor" TEXT;

-- AlterTable
ALTER TABLE "cards" ADD COLUMN "priority" TEXT;

-- AlterTable
ALTER TABLE "comments" ADD COLUMN "actor" TEXT;

-- CreateTable
CREATE TABLE "card_dependencies" (
    "card_id" INTEGER NOT NULL,
    "blocker_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("card_id", "blocker_id"),
    CONSTRAINT "card_dependencies_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "card_dependencies_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "cards" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_board_columns" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "board_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#6d5ce8',
    "position" INTEGER NOT NULL,
    "ado_state_category" TEXT,
    "category" TEXT NOT NULL DEFAULT 'todo',
    "wip_limit" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "board_columns_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_board_columns" ("ado_state_category", "board_id", "color", "created_at", "id", "name", "position", "updated_at") SELECT "ado_state_category", "board_id", "color", "created_at", "id", "name", "position", "updated_at" FROM "board_columns";
DROP TABLE "board_columns";
ALTER TABLE "new_board_columns" RENAME TO "board_columns";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "card_dependencies_blocker_id_idx" ON "card_dependencies"("blocker_id");

-- Infer each existing column's category (same rules as server/utils/columnCategory.ts).
UPDATE "board_columns" SET "category" = CASE
    WHEN "ado_state_category" IN ('Completed', 'Removed') THEN 'done'
    WHEN "ado_state_category" IN ('InProgress', 'Resolved') THEN 'doing'
    WHEN "ado_state_category" = 'Proposed' THEN 'todo'
    WHEN lower("name") LIKE '%done%' OR lower("name") LIKE '%feito%' OR lower("name") LIKE '%conclu%'
      OR lower("name") LIKE '%closed%' OR lower("name") LIKE '%finaliz%' OR lower("name") LIKE '%pronto%' THEN 'done'
    WHEN lower("name") LIKE '%doing%' OR lower("name") LIKE '%progress%' OR lower("name") LIKE '%andamento%'
      OR lower("name") LIKE '%fazendo%' OR lower("name") LIKE '%test%' OR lower("name") LIKE '%review%'
      OR lower("name") LIKE '%revis%' OR lower("name") LIKE '%valida%' OR lower("name") LIKE '%qa%' THEN 'doing'
    ELSE 'todo'
END;
