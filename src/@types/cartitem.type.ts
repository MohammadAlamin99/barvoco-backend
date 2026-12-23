export interface CartItem {
  productId: string;
  variantId?: string;
  qty?: number;
  [key: string]: any;
}
