export interface MerchantDTO {
  id: string;
  name: string;
  color: string | null;
  iconPath: string | null;
  imageUrl: string | null;
  custom: boolean;
}

export interface MerchantPage {
  items: MerchantDTO[];
  hasMore: boolean;
}

export const MERCHANT_PAGE_SIZE = 12;
export const MERCHANT_IMAGE_MAX_BYTES = 200_000;
export const MERCHANT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
