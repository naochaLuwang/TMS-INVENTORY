import "server-only";

import { listLocations } from "@/modules/locations/server";
import { listCatalog } from "@/modules/catalog/server";
import type { CatalogOption, LocationOption } from "./stock-line-fields";

export async function getStockOptions(): Promise<{
  locations: LocationOption[];
  catalog: CatalogOption[];
}> {
  const [locations, catalog] = await Promise.all([
    listLocations(),
    listCatalog(),
  ]);

  return {
    locations: locations.map((location) => ({
      id: location.id,
      code: location.code,
      name: location.name,
    })),
    catalog: catalog.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      productName: item.productName,
      brandName: item.brandName,
      trackBatches: item.trackBatches,
      trackExpiry: item.trackExpiry,
      barcodes: item.barcodes,
      batches: item.batches,
    })),
  };
}
