export interface OrderQuery {
  page?: number;
  limit?: number;
  search?: string; // order_number, customer_name, customer_phone
  status?: string;
  payment_status?: string;
  source?: string;
  startDate?: string;
  endDate?: string;
  refresh?: boolean | string;
  t?: string | number;
}
