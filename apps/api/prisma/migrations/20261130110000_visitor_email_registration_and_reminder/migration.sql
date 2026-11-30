-- AlterTable: Add optional unique email and frequent-visitor registration flag to visitors
ALTER TABLE "visitors" ADD COLUMN "email" TEXT;
ALTER TABLE "visitors" ADD COLUMN "is_registered" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "visitors_email_key" ON "visitors"("email");

-- AlterTable: Track 30-minute clock-out reminder email delivery per attendance session
ALTER TABLE "attendances" ADD COLUMN "reminder_sent_at" TIMESTAMP(3);
