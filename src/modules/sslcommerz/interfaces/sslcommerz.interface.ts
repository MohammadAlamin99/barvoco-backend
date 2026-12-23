export interface SslCommerzConfig {
  isEnabled: boolean;
  storeId: string;
  storePassword: string;
  isLive: boolean;
  successUrl?: string | null;
  failUrl?: string | null;
  cancelUrl?: string | null;
  ipnUrl?: string | null;
}

export interface SslCommerzSessionResponse {
  status: string; // "SUCCESS" | "FAILED"
  failedreason?: string;
  sessionkey?: string;
  gw?: Record<string, string>;
  redirectGatewayURL?: string;
  GatewayPageURL?: string;
  storeBanner?: string;
  storeLogo?: string;
  desc?: string[];
}

export interface SslCommerzValidationResponse {
  status: string; // "VALID" | "VALIDATED" | "INVALID_TRANSACTION" | "FAILED"
  tran_date?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  store_amount?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_no?: string;
  card_issuer?: string;
  card_brand?: string;
  card_issuer_country?: string;
  card_issuer_country_code?: string;
  currency_type?: string;
  currency_amount?: string;
  currency_rate?: string;
  base_fair?: string;
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
  risk_level?: string;
  risk_title?: string;
  error?: string;
}

export interface SslCommerzTransactionQueryResponse {
  APIConnect?: string;
  no_of_trans_found?: number;
  element?: Array<{
    val_id?: string;
    status?: string;
    tran_date?: string;
    tran_id?: string;
    amount?: string;
    bank_tran_id?: string;
    card_type?: string;
    card_no?: string;
    card_issuer?: string;
    card_brand?: string;
    card_issuer_country?: string;
    card_issuer_country_code?: string;
    currency_type?: string;
    currency_amount?: string;
    currency_rate?: string;
    base_fair?: string;
    risk_level?: string;
    risk_title?: string;
    error?: string;
  }>;
}
