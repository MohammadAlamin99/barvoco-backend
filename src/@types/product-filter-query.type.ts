export type ProductFilterQuery = {
  page?: string;
  limit?: string;
  category_id?: string;
  category_ids?: string; // comma-separated for multi-category filtering
  category_slug?: string; // SEO-friendly alternative to category_id
  brand_id?: string; // comma-separated for multi-select, e.g. "id1,id2"
  brand_slug?: string; // SEO-friendly alternative to brand_id
  tag?: string;
  tag_id?: string;
  tag_slug?: string;
  min_price?: string;
  max_price?: string;
  search?: string;
  sort?: "newest" | "price_asc" | "price_desc" | "popular" | "trending";
};
