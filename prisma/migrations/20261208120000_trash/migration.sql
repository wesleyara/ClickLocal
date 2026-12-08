-- CreateTable
CREATE TABLE "trash_items" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kind" TEXT NOT NULL,
    "entity_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "board_id" INTEGER,
    "board_name" TEXT,
    "card_count" INTEGER NOT NULL DEFAULT 0,
    "payload" TEXT NOT NULL,
    "deleted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "trash_items_deleted_at_idx" ON "trash_items"("deleted_at");
