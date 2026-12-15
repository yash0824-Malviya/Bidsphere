import type { WarehouseCategory } from "../api/categoryManagement";
import type { ItemGroup } from "../types/erpnext";

export const UNCATEGORIZED_ITEM_GROUP_VALUE = "__UNCATEGORIZED__";

export interface ItemGroupSubcategoryOption {
  value: string;
  label: string;
  count: number;
}

export interface ItemGroupCategoryOption {
  value: string;
  label: string;
  count: number;
  subcategories: ItemGroupSubcategoryOption[];
}

export interface ItemGroupFilterTree {
  categories: ItemGroupCategoryOption[];
  otherGroups: ItemGroupSubcategoryOption[];
  uncategorizedCount: number;
}

/**
 * Build the Item Master filter dropdown tree from active items.
 * - Counts items per item_group (empty/null -> uncategorizedCount).
 * - Rolls child subcategory counts up into their parent category.
 * - Hides any subcategory, parent category, or other group with count === 0.
 */
export function buildItemGroupFilterTree(
  items: Array<{ item_group?: string | null }>,
  warehouseCategories: WarehouseCategory[],
  erpItemGroups: ItemGroup[],
): ItemGroupFilterTree {
  const countsByKey = new Map<string, number>();
  const rawLabelByKey = new Map<string, string>();
  let uncategorizedCount = 0;

  for (const item of items) {
    const raw = String(item.item_group ?? "").trim();
    if (!raw) {
      uncategorizedCount += 1;
      continue;
    }
    const key = raw.toLowerCase();
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
    if (!rawLabelByKey.has(key)) rawLabelByKey.set(key, raw);
  }

  const consumedKeys = new Set<string>();
  const categories: ItemGroupCategoryOption[] = [];

  for (const cat of warehouseCategories) {
    const catNameKey = cat.name.trim().toLowerCase();
    const catLabelKey = (cat.item_group_name || cat.name).trim().toLowerCase();
    consumedKeys.add(catNameKey);
    consumedKeys.add(catLabelKey);

    const directCount =
      (countsByKey.get(catNameKey) ?? 0) +
      (catLabelKey !== catNameKey ? (countsByKey.get(catLabelKey) ?? 0) : 0);

    const visibleSubs: ItemGroupSubcategoryOption[] = [];
    let subTotal = 0;

    for (const sub of cat.subcategories) {
      const subNameKey = sub.name.trim().toLowerCase();
      const subLabelKey = (sub.item_group_name || sub.name).trim().toLowerCase();
      consumedKeys.add(subNameKey);
      consumedKeys.add(subLabelKey);

      const subCount =
        (countsByKey.get(subNameKey) ?? 0) +
        (subLabelKey !== subNameKey ? (countsByKey.get(subLabelKey) ?? 0) : 0);

      if (subCount > 0) {
        subTotal += subCount;
        visibleSubs.push({
          value: sub.name,
          label: sub.item_group_name || sub.name,
          count: subCount,
        });
      }
    }

    const totalCount = directCount + subTotal;
    if (totalCount > 0) {
      categories.push({
        value: cat.name,
        label: cat.item_group_name || cat.name,
        count: totalCount,
        subcategories: visibleSubs.sort((a, b) => a.label.localeCompare(b.label)),
      });
    }
  }

  // Remaining non-empty groups from ERP Item Groups or directly on items
  const otherMap = new Map<string, ItemGroupSubcategoryOption>();
  for (const g of erpItemGroups) {
    const key = g.name.trim().toLowerCase();
    const labelKey = (g.item_group_name || g.name).trim().toLowerCase();
    if (!key || consumedKeys.has(key) || consumedKeys.has(labelKey)) continue;
    const count =
      (countsByKey.get(key) ?? 0) +
      (labelKey !== key ? (countsByKey.get(labelKey) ?? 0) : 0);
    if (count > 0) {
      otherMap.set(key, {
        value: g.name,
        label: g.item_group_name || g.name,
        count,
      });
    }
  }

  for (const [key, count] of countsByKey.entries()) {
    if (consumedKeys.has(key) || otherMap.has(key) || count <= 0) continue;
    const label = rawLabelByKey.get(key) ?? key;
    otherMap.set(key, { value: label, label, count });
  }

  const otherGroups = [...otherMap.values()].sort((a, b) =>
    a.label.localeCompare(b.label),
  );

  return {
    categories: categories.sort((a, b) => a.label.localeCompare(b.label)),
    otherGroups,
    uncategorizedCount,
  };
}
