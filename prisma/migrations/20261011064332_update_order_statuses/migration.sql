CREATE TYPE "OrderStatus_new" AS ENUM (
    'PENDING',
    'ON_HOLD',
    'CONFIRMED',
    'READY_TO_DELIVER',
    'SHIFT_TO_COURIER',
    'DELIVERED',
    'RETURNED',
    'PAID_RETURNED',
    'REFUNDED',
    'RETURN_RECEIVED',
    'CANCELED'
);

ALTER TABLE "orders"
ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "orders"
ALTER COLUMN "status" TYPE "OrderStatus_new"
USING (
    CASE "status"::text
        WHEN 'SHIPPED' THEN 'READY_TO_DELIVER'
        WHEN 'SENT_TO_COURIER' THEN 'SHIFT_TO_COURIER'
        WHEN 'PARTIAL_DELIVERED' THEN 'DELIVERED'
        ELSE "status"::text
    END
)::"OrderStatus_new";

DROP TYPE "OrderStatus";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";

ALTER TABLE "orders"
ALTER COLUMN "status" SET DEFAULT 'PENDING';
