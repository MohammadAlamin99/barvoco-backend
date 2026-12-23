export interface ProductQuery {
  page?: string | number;
  limit?: string | number;
  search?: string;
  category_id?: string;
  category_ids?: string | string[];
  brand_id?: string;
  tag?: string;
  tag_id?: string;
  tag_slug?: string;
  status?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
}
