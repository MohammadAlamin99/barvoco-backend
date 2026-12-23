CREATE TABLE "visitor_visits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ip" VARCHAR(64) NOT NULL,
    "visit_date" VARCHAR(10) NOT NULL,
    "device_type" VARCHAR(16) NOT NULL,
    "first_seen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visitor_visits_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "visitor_visits_ip_visit_date_key"
ON "visitor_visits"("ip", "visit_date");

CREATE INDEX "visitor_visits_visit_date_idx"
ON "visitor_visits"("visit_date");

ALTER TABLE "visitor_visits"
ADD CONSTRAINT "visitor_visits_ip_fkey"
FOREIGN KEY ("ip") REFERENCES "visitors"("ip")
ON DELETE CASCADE ON UPDATE CASCADE;
