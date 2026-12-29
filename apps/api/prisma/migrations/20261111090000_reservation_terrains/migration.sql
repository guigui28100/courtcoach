-- Réservation de terrains par les adhérents (accès donné par le coach)
ALTER TABLE "User" ADD COLUMN "courtAccess" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "CourtBooking" (
    "id" TEXT NOT NULL,
    "court" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "startMin" INTEGER NOT NULL,
    "endMin" INTEGER NOT NULL,
    "bookerId" TEXT NOT NULL,
    "partnerId" TEXT,
    "guestName" TEXT NOT NULL DEFAULT '',
    "guestFee" INTEGER NOT NULL DEFAULT 0,
    "guestPaid" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourtBooking_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CourtBooking_court_date_startMin_key" ON "CourtBooking"("court", "date", "startMin");
CREATE INDEX "CourtBooking_bookerId_idx" ON "CourtBooking"("bookerId");
CREATE INDEX "CourtBooking_date_idx" ON "CourtBooking"("date");
ALTER TABLE "CourtBooking" ADD CONSTRAINT "CourtBooking_bookerId_fkey" FOREIGN KEY ("bookerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourtBooking" ADD CONSTRAINT "CourtBooking_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
