-- CreateTable
CREATE TABLE "sachmittel_psp_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "row_key" TEXT NOT NULL,
    "psp_element" TEXT NOT NULL,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sachmittel_psp_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sachmittel_psp_assignments_row_key_key" ON "sachmittel_psp_assignments"("row_key");

-- CreateIndex
CREATE INDEX "idx_sachmittel_psp_assignments_program_id" ON "sachmittel_psp_assignments"("program_id");
