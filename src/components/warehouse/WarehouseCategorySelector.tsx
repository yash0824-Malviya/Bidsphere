import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers, Folder, FolderTree } from "lucide-react";
import { getWarehouseCategories, type CategoryTreeItem } from "../../api/categoryManagement";

export interface WarehouseCategorySelectorProps {
  /** The currently selected item group / subcategory name */
  value?: string;
  /** Callback returning the chosen item_group string (and metadata) */
  onChange: (
    itemGroup: string,
    meta?: {
      category: string;
      subcategory?: string;
      isCustom?: boolean;
    }
  ) => void;
  /** Optional mode: 'form' for item creation/edit, 'filter' for list filtering */
  mode?: "form" | "filter";
  /** Optional error message */
  error?: string;
  /** Whether field is required (form mode) */
  required?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Optional class name */
  className?: string;
}

export default function WarehouseCategorySelector({
  value = "",
  onChange,
  mode = "form",
  error,
  required = false,
  disabled = false,
  className = "",
}: WarehouseCategorySelectorProps) {
  // 1. Fetch dynamic categories for Warehouse
  const { data: categories = [], isLoading } = useQuery<CategoryTreeItem[]>({
    queryKey: ["warehouse-categories"],
    queryFn: getWarehouseCategories,
    staleTime: 60_000,
  });

  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("");

  // Map each subcategory to its parent category
  const subcategoryToParentMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      for (const sub of cat.subcategories) {
        map.set(sub.name, cat.name);
        map.set(sub.item_group_name, cat.name);
      }
    }
    return map;
  }, [categories]);

  // Synchronize internal state when external value changes
  useEffect(() => {
    if (!value) {
      setSelectedCategory("");
      setSelectedSubcategory("");
      return;
    }

    // Check if value is a subcategory
    const parent = subcategoryToParentMap.get(value);
    if (parent) {
      setSelectedCategory(parent);
      setSelectedSubcategory(value);
      return;
    }

    // Check if value is directly a root category
    const isRoot = categories.some((c) => c.name === value || c.item_group_name === value);
    if (isRoot) {
      setSelectedCategory(value);
      setSelectedSubcategory("");
      return;
    }

    // Otherwise, it's a legacy or external item group
    setSelectedCategory("__legacy__");
    setSelectedSubcategory(value);
  }, [value, categories, subcategoryToParentMap]);

  // Find subcategories for the active selected category
  const activeSubcategories = useMemo(() => {
    if (!selectedCategory || selectedCategory === "__legacy__") return [];
    const cat = categories.find((c) => c.name === selectedCategory || c.item_group_name === selectedCategory);
    return cat?.subcategories ?? [];
  }, [categories, selectedCategory]);

  function handleCategoryChange(catName: string) {
    if (!catName) {
      setSelectedCategory("");
      setSelectedSubcategory("");
      onChange("", { category: "" });
      return;
    }

    if (catName === "__legacy__") {
      return;
    }

    setSelectedCategory(catName);
    const cat = categories.find((c) => c.name === catName || c.item_group_name === catName);
    const subs = cat?.subcategories ?? [];

    if (subs.length > 0) {
      // In form mode, default to the first subcategory or leave blank
      if (mode === "form") {
        const firstSub = subs[0].item_group_name || subs[0].name;
        setSelectedSubcategory(firstSub);
        onChange(firstSub, { category: catName, subcategory: firstSub });
      } else {
        setSelectedSubcategory("");
        onChange(catName, { category: catName });
      }
    } else {
      setSelectedSubcategory("");
      onChange(catName, { category: catName });
    }
  }

  function handleSubcategoryChange(subName: string) {
    setSelectedSubcategory(subName);
    const finalVal = subName || selectedCategory;
    onChange(finalVal, { category: selectedCategory, subcategory: subName });
  }

  const isLegacy = selectedCategory === "__legacy__" && Boolean(value);

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Category Dropdown */}
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Warehouse Category {required ? <span className="text-rose-500">*</span> : null}
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Folder className="h-4 w-4" />
            </div>
            <select
              value={selectedCategory}
              disabled={disabled || isLoading}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className={`w-full rounded-lg border pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-1 bg-white ${
                error
                  ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500"
                  : "border-slate-200 focus:border-primary-500 focus:ring-primary-500"
              }`}
            >
              {mode === "filter" ? (
                <option value="">All Warehouse Categories</option>
              ) : (
                <option value="">Select Warehouse Category</option>
              )}
              {isLegacy ? (
                <option value="__legacy__">Legacy Category ({value})</option>
              ) : null}
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.item_group_name || c.name}
                  {c.subcategories.length > 0 ? ` (${c.subcategories.length} subcategories)` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Subcategory Dropdown */}
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Subcategory {required && activeSubcategories.length > 0 ? <span className="text-rose-500">*</span> : null}
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <FolderTree className="h-4 w-4" />
            </div>
            <select
              value={selectedSubcategory}
              disabled={disabled || isLoading || !selectedCategory || activeSubcategories.length === 0}
              onChange={(e) => handleSubcategoryChange(e.target.value)}
              className={`w-full rounded-lg border pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-1 bg-white disabled:bg-slate-50 disabled:text-slate-400 ${
                error
                  ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500"
                  : "border-slate-200 focus:border-primary-500 focus:ring-primary-500"
              }`}
            >
              {activeSubcategories.length === 0 ? (
                <option value="">
                  {selectedCategory ? "No subcategories available" : "Select category first"}
                </option>
              ) : (
                <>
                  {mode === "filter" ? (
                    <option value="">All Subcategories</option>
                  ) : (
                    <option value="">Select subcategory</option>
                  )}
                  {activeSubcategories.map((sub) => (
                    <option key={sub.name} value={sub.name}>
                      {sub.item_group_name || sub.name}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Helper text or legacy warning */}
      {isLegacy ? (
        <p className="text-[11px] text-amber-600 flex items-center gap-1.5">
          <Layers className="h-3 w-3" />
          <span>
            Preserved historical item group: <strong>{value}</strong>. You may reassign to a standard Warehouse category above.
          </span>
        </p>
      ) : (
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {selectedSubcategory
              ? `Assigned Item Group: ${selectedSubcategory}`
              : selectedCategory
              ? `Assigned Item Group: ${selectedCategory}`
              : "Categories and subcategories are dynamically managed by Admin."}
          </span>
          {isLoading ? <span className="text-slate-400">Loading categories...</span> : null}
        </div>
      )}

      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
    </div>
  );
}

