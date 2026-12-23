// import {
//   Injectable,
//   NotFoundException,
//   BadRequestException,
// } from "@nestjs/common";
// import { PrismaService } from "src/prisma/prisma.service";
// import { OrderStatus, Prisma } from "@prisma/client";

// // Define the shape of your incoming data
// interface UpdateItemDto {
//   productId: string;
//   variantId?: string | null;
//   qty: string | number;
// }

// interface EditInvoiceDto {
//   items?: UpdateItemDto[];
//   customerName?: string;
//   customerPhone?: string;
//   customerAddress?: string;
//   customerNote?: string;
//   invoiceNotes?: string;
// }

// @Injectable()
// export class InvoiceEditService {
//   constructor(private prisma: PrismaService) {}

//   async editInvoice(orderId: string, dto: EditInvoiceDto, id: string) {
//     return await this.prisma.$transaction(
//       async (tx: Prisma.TransactionClient) => {
//         const order = await tx.orders.findUnique({
//           where: { id: orderId },
//           include: { order_items: true },
//         });

//         if (!order) throw new NotFoundException("Invoice not found");

//         const restrictedStatuses: OrderStatus[] = [
//           OrderStatus.READY_TO_DELIVER,
//           OrderStatus.DELIVERED,
//           OrderStatus.RETURNED,
//           OrderStatus.CANCELED,
//         ];

//         if (restrictedStatuses.includes(order.status)) {
//           throw new BadRequestException(
//             `Cannot edit invoice when status is ${order.status}`,
//           );
//         }

//         let newTotalProductCost = 0;
//         let newTotalSellPrice = 0;

//         if (dto.items && Array.isArray(dto.items)) {
//           for (const updateItem of dto.items) {
//             const existingItem = order.order_items.find(
//               (i) =>
//                 i.product_id === updateItem.productId &&
//                 i.variant_id === (updateItem.variantId || null),
//             );

//             if (!existingItem) continue;

//             // 🛡️ Ensure quantity is converted correctly whether it's a string or number
//             const newQty =
//               typeof updateItem.qty === "string"
//                 ? parseInt(updateItem.qty, 10)
//                 : updateItem.qty;

//             if (isNaN(newQty)) {
//               throw new BadRequestException(
//                 `Invalid quantity for product ${updateItem.productId}`,
//               );
//             }

//             const qtyDiff = existingItem.quantity - newQty;

//             if (qtyDiff !== 0) {
//               if (existingItem.variant_id) {
//                 await tx.productVariants.update({
//                   where: { id: existingItem.variant_id },
//                   data: { stock: { increment: qtyDiff } },
//                 });
//               } else if (existingItem.product_id) {
//                 // Skip stock update for external items (product_id is null)
//                 await tx.products.update({
//                   where: { id: existingItem.product_id },
//                   data: { quantity: { increment: qtyDiff } },
//                 });
//               }

//               await tx.orderItems.update({
//                 where: { id: existingItem.id },
//                 data: { quantity: newQty },
//               });
//             }

//             newTotalProductCost += Number(existingItem.unit_cost) * newQty;
//             newTotalSellPrice += Number(existingItem.unit_price) * newQty;
//           }
//         } else {
//           newTotalProductCost = Number(order.total_product_cost);
//           newTotalSellPrice =
//             Number(order.total_amount_due) -
//             Number(order.shipping_fee) +
//             Number(order.discount_amount);
//         }

//         const shippingFee = Number(order.shipping_fee);
//         const discountAmount = Number(order.discount_amount);
//         const finalTotalDue = newTotalSellPrice + shippingFee - discountAmount;
//         const finalProfit =
//           newTotalSellPrice - newTotalProductCost - discountAmount;

//         return await tx.orders.update({
//           where: { id: orderId },
//           data: {
//             customer_name: dto.customerName ?? order.customer_name,
//             customer_phone: dto.customerPhone ?? order.customer_phone,
//             customer_address: dto.customerAddress ?? order.customer_address,
//             customer_note: dto.customerNote ?? order.customer_note,
//             notes: dto.invoiceNotes ?? order.notes,
//             total_product_cost: newTotalProductCost,
//             total_amount_due: finalTotalDue,
//             profit_amount: finalProfit,
//           },
//           include: { order_items: true },
//         });
//       },
//     );
//   }
// }

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { OrderStatus, Prisma } from "@prisma/client";

// Define the shape of your incoming data
interface UpdateItemDto {
  productId: string;
  variantId?: string | null;
  qty: string | number;
}

interface EditInvoiceDto {
  items?: UpdateItemDto[];
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerNote?: string;
  invoiceNotes?: string;
}

@Injectable()
export class InvoiceEditService {
  constructor(private prisma: PrismaService) {}

  async editInvoice(
    orderId: string,
    dto: EditInvoiceDto,
    userId: string | null,
    isPrivileged = false,
  ) {
    return await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const order = await tx.orders.findUnique({
          where: { id: orderId },
          include: { order_items: true },
        });

        if (!order) throw new NotFoundException("Invoice not found");

        // Ownership check — admin/manager (isPrivileged) সব invoice এডিট করতে
        // পারবে। সাধারণ logged-in user শুধু নিজের অর্ডার এডিট করতে পারবে।
        // guest order (order.user_id === null) হলে orderId জানাই যথেষ্ট
        // (thank-you page-এর "Edit" flow-এর জন্য দরকার)।
        if (!isPrivileged && order.user_id && order.user_id !== userId) {
          throw new ForbiddenException(
            "You don't have access to edit this order.",
          );
        }

        const restrictedStatuses: OrderStatus[] = [
          OrderStatus.READY_TO_DELIVER,
          OrderStatus.DELIVERED,
          OrderStatus.RETURNED,
          OrderStatus.CANCELED,
        ];

        if (restrictedStatuses.includes(order.status)) {
          throw new BadRequestException(
            `Cannot edit invoice when status is ${order.status}`,
          );
        }

        let newTotalProductCost = 0;
        let newTotalSellPrice = 0;

        if (dto.items && Array.isArray(dto.items)) {
          for (const updateItem of dto.items) {
            const existingItem = order.order_items.find(
              (i) =>
                i.product_id === updateItem.productId &&
                i.variant_id === (updateItem.variantId || null),
            );

            if (!existingItem) continue;

            // 🛡️ Ensure quantity is converted correctly whether it's a string or number
            const newQty =
              typeof updateItem.qty === "string"
                ? parseInt(updateItem.qty, 10)
                : updateItem.qty;

            if (isNaN(newQty)) {
              throw new BadRequestException(
                `Invalid quantity for product ${updateItem.productId}`,
              );
            }

            const qtyDiff = existingItem.quantity - newQty;

            if (qtyDiff !== 0) {
              if (existingItem.variant_id) {
                await tx.productVariants.update({
                  where: { id: existingItem.variant_id },
                  data: { stock: { increment: qtyDiff } },
                });
              } else if (existingItem.product_id) {
                // Skip stock update for external items (product_id is null)
                await tx.products.update({
                  where: { id: existingItem.product_id },
                  data: { quantity: { increment: qtyDiff } },
                });
              }

              await tx.orderItems.update({
                where: { id: existingItem.id },
                data: { quantity: newQty },
              });
            }

            newTotalProductCost += Number(existingItem.unit_cost) * newQty;
            newTotalSellPrice += Number(existingItem.unit_price) * newQty;
          }
        } else {
          newTotalProductCost = Number(order.total_product_cost);
          newTotalSellPrice =
            Number(order.total_amount_due) -
            Number(order.shipping_fee) +
            Number(order.discount_amount);
        }

        const shippingFee = Number(order.shipping_fee);
        const discountAmount = Number(order.discount_amount);
        const finalTotalDue = newTotalSellPrice + shippingFee - discountAmount;
        const finalProfit =
          newTotalSellPrice - newTotalProductCost - discountAmount;

        return await tx.orders.update({
          where: { id: orderId },
          data: {
            customer_name: dto.customerName ?? order.customer_name,
            customer_phone: dto.customerPhone ?? order.customer_phone,
            customer_address: dto.customerAddress ?? order.customer_address,
            customer_note: dto.customerNote ?? order.customer_note,
            notes: dto.invoiceNotes ?? order.notes,
            total_product_cost: newTotalProductCost,
            total_amount_due: finalTotalDue,
            profit_amount: finalProfit,
          },
          include: { order_items: true },
        });
      },
    );
  }
}
