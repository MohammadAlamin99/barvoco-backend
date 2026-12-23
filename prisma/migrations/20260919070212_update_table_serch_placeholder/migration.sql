-- CreateTable
CREATE TABLE "SearchPlaceholder" (
    "id" SERIAL NOT NULL,
    "text" TEXT NOT NULL,
    "duration" INTEGER NOT NULL DEFAULT 3000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchPlaceholder_pkey" PRIMARY KEY ("id")
);
