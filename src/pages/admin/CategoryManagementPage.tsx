import { useLayoutEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FolderTree,
  Plus,
  Search,
  Folder,
  Edit2,
  CheckCircle2,
  XCircle,
  X,
  Sparkles,
  Layers,
  Tag,
  Box,
  RefreshCw,
  Link as LinkIcon,
  Unlink,
  Eye,
  Loader2,
  AlertCircle,
  SlidersHorizontal,
  ExternalLink,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  setCategoryStatus,
  seedStandardWarehouseCategories,
  type ItemGroupRecord,
} from "../../api/categoryManagement";
import {
  listProcurementCategories,
  createProcurementCategory,
  updateProcurementCategory,
  mapItemGroupToCategory,
  removeItemGroupMapping,
  createItem,
  listAllItemGroups,
  createItemGroup,
  updateItemGroup,
  getDescendantGroupNames,
  type ProcurementCategory,
} from "../../api/procurementCategoryService";
import {
  listItemMaster,
  updateItemMaster,
  type ItemMasterRecord as ItemMasterItem,
  type UpdateItemMasterInput,
} from "../../api/itemMaster";
import { generateCategoryCode, getCategoryPrefix } from "../../utils/categoryCodeGenerator";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { ENTERPRISE_UOM_MASTER } from "../../config/uomMaster";
import { getWarehouses } from "../../api/bom";

type ManagementTab = "procurement_categories" | "item_groups" | "item_master";

export default function CategoryManagementPage() {
  const navigate = useNavigate();
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const queryClient = useQueryClient();

  // Active Management Section
  const [activeTab, setActiveTab] = useState<ManagementTab>("procurement_categories");

  // Search and Filter States
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [itemGroupFilter, setItemGroupFilter] = useState<string>("all");
  const [groupMappingFilter, setGroupMappingFilter] = useState<"all" | "mapped" | "unmapped">("all");

  // Drawer / Selection Detail State
  const [selectedCategoryDetail, setSelectedCategoryDetail] = useState<ProcurementCategory | null>(null);

  // ─── Modal States ───────────────────────────────────────────────────────────
  // 1. Procurement Category Modal
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProcurementCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catCode, setCatCode] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catStatus, setCatStatus] = useState<"Active" | "Inactive">("Active");
  const [catMappedGroups, setCatMappedGroups] = useState<string[]>([]);
  const [catGroupSearch, setCatGroupSearch] = useState("");

  // 2. Item Group Modals
  // 2a. Map Item Group Modal
  const [mappingGroup, setMappingGroup] = useState<ItemGroupRecord | null>(null);
  const [selectedMappingCategory, setSelectedMappingCategory] = useState<string>("");

  // 2b. View Associated Items in Item Group
  const [viewingGroupItems, setViewingGroupItems] = useState<ItemGroupRecord | null>(null);

  // 2c. Create Item Group Modal
  const [isCreateGroupModalOpen, setIsCreateGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupParent, setNewGroupParent] = useState("All Item Groups");
  const [newGroupIsGroup, setNewGroupIsGroup] = useState(false);
  const [newGroupDescription, setNewGroupDescription] = useState("");
  const [newGroupStatus, setNewGroupStatus] = useState<"Active" | "Disabled">("Active");
  const [newGroupCategory, setNewGroupCategory] = useState("");

  // 2d. Edit Item Group Modal
  const [editingGroup, setEditingGroup] = useState<ItemGroupRecord | null>(null);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupParent, setEditGroupParent] = useState("All Item Groups");
  const [editGroupIsGroup, setEditGroupIsGroup] = useState(false);
  const [editGroupDescription, setEditGroupDescription] = useState("");
  const [editGroupStatus, setEditGroupStatus] = useState<"Active" | "Disabled">("Active");
  const [editGroupCategory, setEditGroupCategory] = useState("");

  // 3. Item Master Modals
  // 3a. Create ERPNext Item Modal (Exact ERPNext 8-field structure + Full Form mode)
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isFullFormMode, setIsFullFormMode] = useState(false);
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemGroup, setItemGroup] = useState("");
  const [itemGroupSearch, setItemGroupSearch] = useState("");
  const [isItemGroupDropdownOpen, setIsItemGroupDropdownOpen] = useState(false);
  const [itemProcurementType, setItemProcurementType] = useState<"Direct" | "Indirect">("Direct");
  const [itemCategory, setItemCategory] = useState("");
  const [itemUom, setItemUom] = useState("Nos");
  const [itemIsStock, setItemIsStock] = useState(true);
  const [itemIsFixedAsset, setItemIsFixedAsset] = useState(false);

  // Extended Full-Form Fields
  const [itemDesc, setItemDesc] = useState("");
  const [itemStandardRate, setItemStandardRate] = useState("");
  const [itemBrand, setItemBrand] = useState("");
  const [itemManufacturer, setItemManufacturer] = useState("");
  const [itemReorderLevel, setItemReorderLevel] = useState("");
  const [itemMinOrderQty, setItemMinOrderQty] = useState("");
  const [itemMaxStock, setItemMaxStock] = useState("");
  const [itemDefaultWarehouse, setItemDefaultWarehouse] = useState("");

  // 3b. Edit Item Master Modal
  const [editingItem, setEditingItem] = useState<ItemMasterItem | null>(null);
  const [editItemCode, setEditItemCode] = useState("");
  const [editItemName, setEditItemName] = useState("");
  const [editItemCategory, setEditItemCategory] = useState("");
  const [editItemGroup, setEditItemGroup] = useState("");
  const [editItemUom, setEditItemUom] = useState("Nos");
  const [editItemDesc, setEditItemDesc] = useState("");
  const [editItemIsStock, setEditItemIsStock] = useState(true);
  const [editItemStatus, setEditItemStatus] = useState<"Active" | "Inactive">("Active");

  // ─── Data Queries ──────────────────────────────────────────────────────────
  // A. Procurement Categories Query
  const { data: procurementCategories = [], isLoading: isLoadingCategories } = useQuery<ProcurementCategory[]>({
    queryKey: ["procurement-categories"],
    queryFn: listProcurementCategories,
    staleTime: 60_000,
  });

  // B. ERPNext Item Groups Query (direct from Item Group DocType)
  const {
    data: allItemGroups = [],
    isLoading: isLoadingGroups,
    isError: isGroupsError,
    error: groupsError,
    refetch: refetchGroups,
  } = useQuery<ItemGroupRecord[]>({
    queryKey: ["erpnext-item-groups-all"],
    queryFn: () => listAllItemGroups(),
    staleTime: 60_000,
  });

  // Direct authoritative ERPNext item groups list
  const flatItemGroups = allItemGroups;

  // C. ERPNext Item Master Query
  const { data: itemMasterList = [], isLoading: isLoadingItems } = useQuery<ItemMasterItem[]>({
    queryKey: ["admin-items-master"],
    queryFn: () => listItemMaster({ limit: 1000 }),
    staleTime: 60_000,
  });

  // D. ERPNext Warehouses Query for target warehouse selector in full-form mode
  const { data: warehouses = [] } = useQuery({
    queryKey: ["erpnext-warehouses-list"],
    queryFn: () => getWarehouses(),
    staleTime: 120_000,
  });

  // Existing category codes for automatic sequence calculation
  const existingCategoryCodes = useMemo(
    () => procurementCategories.map((c) => c.category_code).filter(Boolean),
    [procurementCategories]
  );

  // Live Auto-Generated Category Code Preview
  const previewCategoryCode = useMemo(() => {
    if (editingCategory && catCode === editingCategory.category_code) {
      return editingCategory.category_code;
    }
    return generateCategoryCode(catName, existingCategoryCodes);
  }, [editingCategory, catCode, catName, existingCategoryCodes]);

  // Group item usage counts across ERPNext Item Master
  const groupItemCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of itemMasterList) {
      if (it.item_group) {
        const g = it.item_group.toLowerCase();
        counts[g] = (counts[g] || 0) + 1;
      }
    }
    return counts;
  }, [itemMasterList]);

  // Items associated with the currently viewed item group
  const groupAssociatedItems = useMemo(() => {
    if (!viewingGroupItems) return [];
    const gName = viewingGroupItems.name.toLowerCase();
    const gLabel = (viewingGroupItems.item_group_name || "").toLowerCase();
    return itemMasterList.filter((it) => {
      const grp = it.item_group.toLowerCase();
      return grp === gName || grp === gLabel;
    });
  }, [viewingGroupItems, itemMasterList]);

  function invalidateAll() {
    queryClient.invalidateQueries({ queryKey: ["procurement-categories"] });
    queryClient.invalidateQueries({ queryKey: ["erpnext-item-groups-all"] });
    queryClient.invalidateQueries({ queryKey: ["admin-category-hierarchy"] });
    queryClient.invalidateQueries({ queryKey: ["admin-items-master"] });
    queryClient.invalidateQueries({ queryKey: ["item-groups"] });
    queryClient.invalidateQueries({ queryKey: ["warehouse-categories"] });
    queryClient.invalidateQueries({ queryKey: ["mr-item-groups-by-category"] });
    queryClient.invalidateQueries({ queryKey: ["mr-items-by-group"] });
    queryClient.invalidateQueries({ queryKey: ["items"] });
  }

  // ─── Mutations ─────────────────────────────────────────────────────────────
  // 1. Procurement Category Mutations
  const createCategoryMutation = useMutation({
    mutationFn: createProcurementCategory,
    onSuccess: (res) => {
      toast.success(`Procurement Category created (${res.category_code})!`);
      invalidateAll();
      closeCategoryModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create category");
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({ name, data }: { name: string; data: Parameters<typeof updateProcurementCategory>[1] }) =>
      updateProcurementCategory(name, data),
    onSuccess: () => {
      toast.success("Procurement Category updated successfully!");
      invalidateAll();
      closeCategoryModal();
      if (selectedCategoryDetail) setSelectedCategoryDetail(null);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update category");
    },
  });

  const toggleCategoryStatusMutation = useMutation({
    mutationFn: async ({ name, status }: { name: string; status: "Active" | "Inactive" }) =>
      updateProcurementCategory(name, { status }),
    onSuccess: (_, vars) => {
      toast.success(`Category ${vars.status === "Active" ? "activated" : "deactivated"}!`);
      invalidateAll();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    },
  });

  // 2. Item Group Mapping & Status Mutations
  const mapItemGroupMutation = useMutation({
    mutationFn: ({ categoryName, itemGroupName }: { categoryName: string; itemGroupName: string }) =>
      mapItemGroupToCategory(categoryName, itemGroupName),
    onSuccess: (_, vars) => {
      toast.success(`Mapped "${vars.itemGroupName}" to "${vars.categoryName}"!`);
      invalidateAll();
      closeMappingModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to map Item Group");
    },
  });

  const removeMappingMutation = useMutation({
    mutationFn: ({ categoryName, itemGroupName }: { categoryName: string; itemGroupName: string }) =>
      removeItemGroupMapping(categoryName, itemGroupName),
    onSuccess: (_, vars) => {
      toast.success(`Removed mapping for "${vars.itemGroupName}"!`);
      invalidateAll();
      closeMappingModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove mapping");
    },
  });

  const toggleGroupStatusMutation = useMutation({
    mutationFn: ({ name, active }: { name: string; active: boolean }) =>
      setCategoryStatus(name, active),
    onSuccess: (_, vars) => {
      toast.success(`Item Group ${vars.active ? "activated" : "deactivated"}!`);
      invalidateAll();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update group status");
    },
  });

  const createItemGroupMutation = useMutation({
    mutationFn: createItemGroup,
    onSuccess: (res) => {
      toast.success(`Item Group "${res.item_group_name || res.name}" created in ERPNext!`);
      invalidateAll();
      closeCreateGroupModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create Item Group");
    },
  });

  const updateItemGroupMutation = useMutation({
    mutationFn: ({ name, payload }: { name: string; payload: Parameters<typeof updateItemGroup>[1] }) =>
      updateItemGroup(name, payload),
    onSuccess: (_, vars) => {
      toast.success(`Item Group "${vars.name}" updated successfully!`);
      invalidateAll();
      closeEditGroupModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update Item Group");
    },
  });

  // 3. Item Master Mutations
  const createItemMutation = useMutation({
    mutationFn: createItem,
    onSuccess: (res) => {
      toast.success(`Item "${res.item_code}" created successfully in ERPNext!`);
      invalidateAll();
      closeItemModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create Item in ERPNext");
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: ({ code, data }: { code: string; data: UpdateItemMasterInput }) =>
      updateItemMaster(code, data),
    onSuccess: (_, vars) => {
      toast.success(`Item "${vars.code}" updated successfully in ERPNext!`);
      invalidateAll();
      closeEditItemModal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update Item in ERPNext");
    },
  });

  const toggleItemStatusMutation = useMutation({
    mutationFn: async ({ itemCode, active }: { itemCode: string; active: boolean }) =>
      updateItemMaster(itemCode, {
        lifecycle_status: active ? "Active" : "Inactive",
      }),
    onSuccess: (_, vars) => {
      toast.success(`Item "${vars.itemCode}" ${vars.active ? "activated" : "deactivated"}!`);
      invalidateAll();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update item status");
    },
  });

  // 4. Seed Standard Warehouse Categories
  const seedWarehouseMutation = useMutation({
    mutationFn: seedStandardWarehouseCategories,
    onSuccess: () => {
      toast.success("Standard warehouse categories & groups synchronized!");
      invalidateAll();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to initialize categories");
    },
  });

  // ─── Modal Handlers ────────────────────────────────────────────────────────
  function openCreateCategoryModal() {
    setEditingCategory(null);
    setCatName("");
    setCatCode("");
    setCatDesc("");
    setCatStatus("Active");
    setCatMappedGroups([]);
    setCatGroupSearch("");
    setIsCategoryModalOpen(true);
  }

  function openEditCategoryModal(cat: ProcurementCategory) {
    setEditingCategory(cat);
    setCatName(cat.category_name);
    setCatCode(cat.category_code);
    setCatDesc(cat.description || "");
    setCatStatus(cat.status);
    setCatMappedGroups(cat.mapped_item_groups || []);
    setCatGroupSearch("");
    setIsCategoryModalOpen(true);
  }

  function closeCategoryModal() {
    setIsCategoryModalOpen(false);
    setEditingCategory(null);
  }

  function handleCategorySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) {
      toast.error("Category name is required");
      return;
    }

    if (editingCategory) {
      // Requirement: "Never silently change an existing category code when its name changes."
      const finalCode = (catCode.trim() || editingCategory.category_code).trim();
      updateCategoryMutation.mutate({
        name: editingCategory.name,
        data: {
          category_name: catName.trim(),
          category_code: finalCode,
          department: editingCategory.department,
          description: catDesc.trim(),
          status: catStatus,
          mapped_item_groups: catMappedGroups,
        },
      });
    } else {
      const finalCode = (catCode.trim() || previewCategoryCode).trim();
      createCategoryMutation.mutate({
        category_name: catName.trim(),
        category_code: finalCode,
        description: catDesc.trim(),
        status: catStatus,
        mapped_item_groups: catMappedGroups,
      });
    }
  }

  function openMappingModal(group: ItemGroupRecord) {
    setMappingGroup(group);
    const parentCat = procurementCategories.find((c) =>
      c.mapped_item_groups.includes(group.name) || c.mapped_item_groups.includes(group.item_group_name)
    );
    setSelectedMappingCategory(parentCat?.category_name || (procurementCategories[0]?.category_name || ""));
  }

  function closeMappingModal() {
    setMappingGroup(null);
    setSelectedMappingCategory("");
  }

  // ─── Item Group Modal Handlers ───────────────────────────────────────────
  function openCreateGroupModal() {
    setNewGroupName("");
    setNewGroupParent("All Item Groups");
    setNewGroupIsGroup(false);
    setNewGroupDescription("");
    setNewGroupStatus("Active");
    setNewGroupCategory(categoryFilter !== "all" ? categoryFilter : "");
    setIsCreateGroupModalOpen(true);
  }

  function closeCreateGroupModal() {
    setIsCreateGroupModalOpen(false);
  }

  function openEditGroupModal(group: ItemGroupRecord) {
    setEditingGroup(group);
    setEditGroupName(group.item_group_name || group.name);
    setEditGroupParent(group.parent_item_group || "All Item Groups");
    setEditGroupIsGroup(group.is_group === 1);
    setEditGroupDescription(group.description || "");
    setEditGroupStatus(group.disabled === 1 ? "Disabled" : "Active");
    const mappedCat = procurementCategories.find((c) =>
      c.mapped_item_groups.includes(group.name) || c.mapped_item_groups.includes(group.item_group_name)
    );
    setEditGroupCategory(mappedCat?.category_name || "");
  }

  function closeEditGroupModal() {
    setEditingGroup(null);
  }

  function handleCreateGroupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = newGroupName.trim();
    if (!name) {
      toast.error("Item Group Name is required");
      return;
    }

    const isDup = flatItemGroups.some(
      (g) =>
        g.name.toLowerCase() === name.toLowerCase() ||
        (g.item_group_name && g.item_group_name.toLowerCase() === name.toLowerCase())
    );
    if (isDup) {
      toast.error(`Item Group "${name}" already exists in ERPNext`);
      return;
    }

    if (newGroupParent && newGroupParent.trim().toLowerCase() === name.toLowerCase()) {
      toast.error("An Item Group cannot be its own parent");
      return;
    }

    createItemGroupMutation.mutate({
      item_group_name: name,
      parent_item_group: newGroupParent.trim() || "All Item Groups",
      is_group: newGroupIsGroup,
      description: newGroupDescription.trim() || undefined,
      category_mapping: newGroupCategory.trim() || undefined,
    });
  }

  function handleEditGroupSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingGroup) return;
    const name = editGroupName.trim();
    if (!name) {
      toast.error("Item Group Name is required");
      return;
    }

    const parent = editGroupParent.trim() || "All Item Groups";
    if (parent.toLowerCase() === editingGroup.name.toLowerCase()) {
      toast.error("An Item Group cannot be its own parent");
      return;
    }

    // Circular hierarchy prevention
    const descendants = getDescendantGroupNames(editingGroup.name, flatItemGroups);
    if (descendants.has(parent.toLowerCase())) {
      toast.error(`Circular hierarchy: "${parent}" is a descendant of "${editingGroup.name}".`);
      return;
    }

    updateItemGroupMutation.mutate({
      name: editingGroup.name,
      payload: {
        item_group_name: name,
        parent_item_group: parent,
        is_group: editGroupIsGroup,
        description: editGroupDescription.trim() || undefined,
        disabled: editGroupStatus === "Disabled" ? 1 : 0,
        category_mapping: editGroupCategory.trim() || undefined,
      },
    });
  }

  function openCreateItemForGroup(group: ItemGroupRecord) {
    const mappedCat = procurementCategories.find((c) =>
      c.mapped_item_groups.some(
        (m) =>
          m.toLowerCase() === group.name.toLowerCase() ||
          m.toLowerCase() === (group.item_group_name || "").toLowerCase()
      )
    );
    setItemCode("");
    setItemName("");
    setItemGroup(group.name);
    setItemGroupSearch(group.item_group_name || group.name);
    setIsItemGroupDropdownOpen(false);
    setItemProcurementType("Direct");
    setItemCategory(mappedCat ? mappedCat.category_name : (procurementCategories[0]?.category_name || ""));
    setItemUom("Nos");
    setItemIsStock(true);
    setItemIsFixedAsset(false);
    setItemDesc("");
    setItemStandardRate("");
    setItemBrand("");
    setItemManufacturer("");
    setItemReorderLevel("");
    setItemMinOrderQty("");
    setItemMaxStock("");
    setItemDefaultWarehouse("");
    setIsFullFormMode(false);
    setViewingGroupItems(null);
    setIsItemModalOpen(true);
  }

  function openCreateItemModal() {
    setItemCode("");
    setItemName("");
    setItemGroup("");
    setItemGroupSearch("");
    setIsItemGroupDropdownOpen(false);
    setItemProcurementType("Direct");
    const initialCategory = categoryFilter !== "all" ? categoryFilter : (procurementCategories[0]?.category_name || "");
    setItemCategory(initialCategory);
    setItemUom("Nos");
    setItemIsStock(true);
    setItemIsFixedAsset(false);
    setItemDesc("");
    setItemStandardRate("");
    setItemBrand("");
    setItemManufacturer("");
    setItemReorderLevel("");
    setItemMinOrderQty("");
    setItemMaxStock("");
    setItemDefaultWarehouse("");
    setIsFullFormMode(false);
    setIsItemModalOpen(true);
  }

  function closeItemModal() {
    setIsItemModalOpen(false);
    setIsFullFormMode(false);
    setIsItemGroupDropdownOpen(false);
  }

  function handleSuggestItemCode() {
    const source = (itemGroup || itemCategory || "ITEM").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase();
    const prefix = source || "ITEM";
    let candidate = "";
    for (let i = 0; i < 20; i++) {
      const rand = Math.floor(1000 + Math.random() * 9000);
      const testCode = `${prefix}-${rand}`;
      if (!itemMasterList.some((it) => it.item_code.toLowerCase() === testCode.toLowerCase())) {
        candidate = testCode;
        break;
      }
    }
    setItemCode(candidate || `${prefix}-${Date.now().toString().slice(-4)}`);
  }

  function handleSelectItemGroup(groupName: string) {
    setItemGroup(groupName);
    const grp = flatItemGroups.find((g) => g.name === groupName);
    setItemGroupSearch(grp?.item_group_name || groupName);
    setIsItemGroupDropdownOpen(false);

    // Auto-map category if empty or if this item group belongs to a known procurement category
    const mappedCat = procurementCategories.find((c) =>
      c.mapped_item_groups.some(
        (m) =>
          m.toLowerCase() === groupName.toLowerCase() ||
          (grp?.item_group_name && m.toLowerCase() === grp.item_group_name.toLowerCase())
      )
    );
    if (mappedCat) {
      setItemCategory(mappedCat.category_name);
    }
  }

  function handleSelectCategory(catName: string) {
    setItemCategory(catName);
    const cat = procurementCategories.find((c) => c.category_name === catName || c.name === catName);
    if (!itemGroup && cat && cat.mapped_item_groups.length > 0) {
      const firstMapped = flatItemGroups.find((g) =>
        cat.mapped_item_groups.some(
          (m) =>
            m.toLowerCase() === g.name.toLowerCase() ||
            (g.item_group_name && m.toLowerCase() === g.item_group_name.toLowerCase())
        )
      );
      if (firstMapped) {
        setItemGroup(firstMapped.name);
        setItemGroupSearch(firstMapped.item_group_name || firstMapped.name);
      }
    }
  }

  function handleItemSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = itemCode.trim();
    if (!code) {
      toast.error("Item Code is required");
      return;
    }

    // Check duplicate code locally
    const exists = itemMasterList.some((it) => it.item_code.toLowerCase() === code.toLowerCase());
    if (exists) {
      toast.error(`Item Code "${code}" already exists in ERPNext`);
      return;
    }

    const group = itemGroup.trim();
    if (!group) {
      toast.error("Item Group is required");
      return;
    }

    if (!itemCategory.trim()) {
      toast.error("Procurement Category is required");
      return;
    }

    if (!itemUom.trim()) {
      toast.error("Default Unit of Measure is required");
      return;
    }

    createItemMutation.mutate({
      item_code: code,
      item_name: itemName.trim() || code,
      item_group: group,
      procurement_type: itemProcurementType,
      procurement_category: itemCategory.trim(),
      stock_uom: itemUom.trim() || "Nos",
      is_stock_item: itemIsStock,
      is_fixed_asset: itemIsFixedAsset,
      description: itemDesc.trim() || itemName.trim() || code,
      standard_rate: itemStandardRate ? parseFloat(itemStandardRate) : undefined,
      brand: itemBrand.trim() || undefined,
      manufacturer: itemManufacturer.trim() || undefined,
      reorder_level: itemReorderLevel ? parseFloat(itemReorderLevel) : undefined,
      min_order_qty: itemMinOrderQty ? parseFloat(itemMinOrderQty) : undefined,
      max_stock: itemMaxStock ? parseFloat(itemMaxStock) : undefined,
      default_warehouse: itemDefaultWarehouse.trim() || undefined,
    });
  }

  function openEditItemModal(item: ItemMasterItem) {
    setEditingItem(item);
    setEditItemCode(item.item_code);
    setEditItemName(item.item_name);
    setEditItemCategory(item.procurement_category || "");
    setEditItemGroup(item.item_group);
    setEditItemUom(item.stock_uom || "Nos");
    setEditItemDesc(item.description || "");
    setEditItemIsStock(item.is_stock_item !== false);
    setEditItemStatus(item.disabled ? "Inactive" : "Active");
  }

  function closeEditItemModal() {
    setEditingItem(null);
  }

  function handleEditItemSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    if (!editItemName.trim()) {
      toast.error("Item Name is required");
      return;
    }
    if (!editItemGroup.trim()) {
      toast.error("Item Group is required");
      return;
    }

    if (editItemCategory.trim()) {
      const cat = procurementCategories.find(
        (c) => c.category_name === editItemCategory || c.name === editItemCategory
      );
      if (cat && cat.mapped_item_groups && cat.mapped_item_groups.length > 0) {
        const isMapped = cat.mapped_item_groups.some(
          (m) => m.toLowerCase() === editItemGroup.trim().toLowerCase()
        );
        if (!isMapped) {
          toast.error(`Item Group "${editItemGroup}" is not mapped to Procurement Category "${editItemCategory}".`);
          return;
        }
      }
    }

    updateItemMutation.mutate({
      code: editingItem.item_code,
      data: {
        item_name: editItemName.trim(),
        description: editItemDesc.trim(),
        procurement_category: editItemCategory.trim() || undefined,
        item_group: editItemGroup.trim(),
        stock_uom: editItemUom.trim() || "Nos",
        is_stock_item: editItemIsStock,
        lifecycle_status: editItemStatus,
      },
    });
  }

  // ─── Filtered Data Sets ────────────────────────────────────────────────────
  // 1. Filtered Procurement Categories
  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return procurementCategories.filter((cat) => {
      const matchSearch =
        !q ||
        cat.category_name.toLowerCase().includes(q) ||
        cat.category_code.toLowerCase().includes(q) ||
        (cat.description || "").toLowerCase().includes(q) ||
        cat.mapped_item_groups.some((g) => g.toLowerCase().includes(q));

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && cat.status === "Active") ||
        (statusFilter === "inactive" && cat.status === "Inactive");

      return matchSearch && matchStatus;
    });
  }, [procurementCategories, search, statusFilter]);

  // 2. Filtered Item Groups (Tab B)
  const filteredItemGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flatItemGroups.filter((g) => {
      const matchSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        (g.item_group_name || "").toLowerCase().includes(q) ||
        (g.description || "").toLowerCase().includes(q);

      const isActive = g.disabled !== 1;
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && isActive) ||
        (statusFilter === "inactive" && !isActive);

      const mappedCat = procurementCategories.find((c) =>
        c.mapped_item_groups.includes(g.name) || c.mapped_item_groups.includes(g.item_group_name)
      );

      const matchCategory =
        categoryFilter === "all" ||
        (mappedCat && mappedCat.category_name.toLowerCase() === categoryFilter.toLowerCase());

      const matchMapping =
        groupMappingFilter === "all" ||
        (groupMappingFilter === "mapped" && Boolean(mappedCat)) ||
        (groupMappingFilter === "unmapped" && !mappedCat);

      return matchSearch && matchStatus && matchCategory && matchMapping;
    });
  }, [flatItemGroups, search, statusFilter, categoryFilter, groupMappingFilter, procurementCategories]);

  // 3. Filtered Items (Tab C)
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return itemMasterList.filter((it) => {
      const matchSearch =
        !q ||
        it.item_code.toLowerCase().includes(q) ||
        it.item_name.toLowerCase().includes(q) ||
        it.item_group.toLowerCase().includes(q) ||
        (it.procurement_category || "").toLowerCase().includes(q) ||
        (it.description || "").toLowerCase().includes(q);

      const isActive = !it.disabled;
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && isActive) ||
        (statusFilter === "inactive" && !isActive);

      const matchCategory =
        categoryFilter === "all" ||
        (it.procurement_category || "").toLowerCase() === categoryFilter.toLowerCase();

      const matchGroup =
        itemGroupFilter === "all" ||
        it.item_group.toLowerCase() === itemGroupFilter.toLowerCase();

      return matchSearch && matchStatus && matchCategory && matchGroup;
    });
  }, [itemMasterList, search, statusFilter, categoryFilter, itemGroupFilter]);

  // Dependent item groups for Item Edit Modal
  const editModalDependentGroups = useMemo(() => {
    if (!editItemCategory) return flatItemGroups;
    const cat = procurementCategories.find(
      (c) => c.category_name === editItemCategory || c.name === editItemCategory
    );
    if (!cat || cat.mapped_item_groups.length === 0) return flatItemGroups;
    const set = new Set(cat.mapped_item_groups.map((m) => m.toLowerCase()));
    return flatItemGroups.filter(
      (g) => set.has(g.name.toLowerCase()) || set.has((g.item_group_name || "").toLowerCase())
    );
  }, [editItemCategory, procurementCategories, flatItemGroups]);

  // Mapped Groups inside the Category Create Modal
  const filteredModalGroups = useMemo(() => {
    const q = catGroupSearch.trim().toLowerCase();
    if (!q) return flatItemGroups;
    return flatItemGroups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.item_group_name || "").toLowerCase().includes(q) ||
        (g.parent_item_group || "").toLowerCase().includes(q)
    );
  }, [flatItemGroups, catGroupSearch]);

  // Valid parent groups for editing an item group (excluding itself and its descendants)
  const validEditParents = useMemo(() => {
    if (!editingGroup) return flatItemGroups;
    const descendants = getDescendantGroupNames(editingGroup.name, flatItemGroups);
    return flatItemGroups.filter((g) => {
      const gName = g.name.toLowerCase();
      return gName !== editingGroup.name.toLowerCase() && !descendants.has(gName);
    });
  }, [editingGroup, flatItemGroups]);

  return (
    <div className="space-y-6 pb-16">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <FolderTree className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Category & Master Data Management
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Authoritative dynamic Procurement Categories, ERPNext Item Group mapping, and Item Master catalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => invalidateAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 transition"
            title="Refresh master data from ERPNext"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync ERP
          </button>

          {activeTab === "procurement_categories" && (
            <button
              onClick={openCreateCategoryModal}
              className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
            >
              <Plus className="h-4 w-4" />
              Create Procurement Category
            </button>
          )}

          {activeTab === "item_groups" && (
            <button
              onClick={openCreateGroupModal}
              className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
            >
              <Plus className="h-4 w-4" />
              Create Item Group
            </button>
          )}

          {activeTab === "item_master" && (
            <button
              onClick={openCreateItemModal}
              className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
            >
              <Plus className="h-4 w-4" />
              Create Item
            </button>
          )}
        </div>
      </div>

      {/* 3 Main Management Tabs */}
      <div className="border-b border-neutral-200 bg-white rounded-t-xl px-4 pt-3">
        <div className="flex space-x-6">
          <button
            onClick={() => {
              setActiveTab("procurement_categories");
              setSearch("");
            }}
            className={`flex items-center gap-2 pb-3 text-xs font-semibold border-b-2 transition ${activeTab === "procurement_categories"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-neutral-500 hover:text-neutral-900"
              }`}
          >
            <Tag className="h-4 w-4" />
            <span>A. Procurement Categories</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
              {procurementCategories.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("item_groups");
              setSearch("");
            }}
            className={`flex items-center gap-2 pb-3 text-xs font-semibold border-b-2 transition ${activeTab === "item_groups"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-neutral-500 hover:text-neutral-900"
              }`}
          >
            <FolderTree className="h-4 w-4" />
            <span>B. Existing ERPNext Item Groups</span>
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
              {flatItemGroups.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("item_master");
              setSearch("");
            }}
            className={`flex items-center gap-2 pb-3 text-xs font-semibold border-b-2 transition ${activeTab === "item_master"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-neutral-500 hover:text-neutral-900"
              }`}
          >
            <Box className="h-4 w-4" />
            <span>C. ERPNext Item Master</span>
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
              {itemMasterList.length}
            </span>
          </button>
        </div>
      </div>

      {/* ─── TAB A: PROCUREMENT CATEGORIES ──────────────────────────────────── */}
      {activeTab === "procurement_categories" && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Total Categories
              </p>
              <p className="mt-1 text-2xl font-bold text-neutral-900">
                {procurementCategories.length}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <Tag className="h-3.5 w-3.5 text-indigo-500" />
                <span>Dynamic categories</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Active in Material Request
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {procurementCategories.filter((c) => c.status === "Active").length}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Available in MR form</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Mapped Item Groups
              </p>
              <p className="mt-1 text-2xl font-bold text-blue-600">
                {procurementCategories.reduce((acc, c) => acc + c.mapped_item_groups.length, 0)}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <Layers className="h-3.5 w-3.5 text-blue-500" />
                <span>ERP Group links</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Standard Seed Tool
              </p>
              <button
                onClick={() => seedWarehouseMutation.mutate()}
                disabled={seedWarehouseMutation.isPending}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {seedWarehouseMutation.isPending ? "Seeding..." : "Seed All Standards"}
              </button>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search category name, code, or mapped groups..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-4 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5">
                <button
                  onClick={() => setStatusFilter("all")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "all" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  All Status
                </button>
                <button
                  onClick={() => setStatusFilter("active")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "active" ? "bg-white text-emerald-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Active
                </button>
                <button
                  onClick={() => setStatusFilter("inactive")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "inactive" ? "bg-white text-rose-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Inactive
                </button>
              </div>
            </div>
          </div>

          {/* Categories Table */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-700">
                Procurement Categories ({filteredCategories.length})
              </h2>
              <span className="text-[11px] text-neutral-500 font-medium">
                Live backend data with automatic code sequence
              </span>
            </div>

            {isLoadingCategories ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-lg" />
                ))}
              </div>
            ) : filteredCategories.length === 0 ? (
              <div className="p-12 text-center">
                <Tag className="mx-auto h-8 w-8 text-neutral-300" />
                <p className="mt-2 text-xs font-medium text-neutral-900">No categories found</p>
                <p className="text-[11px] text-neutral-500">
                  Create a new Procurement Category or adjust your search filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50/70 text-[11px] font-semibold text-neutral-600 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Category Code</th>
                      <th className="px-4 py-3">Category Name</th>
                      <th className="px-4 py-3">Mapped Item Groups</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredCategories.map((cat) => {
                      const isActive = cat.status === "Active";
                      return (
                        <tr key={cat.name} className="hover:bg-neutral-50/60 transition">
                          <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                            {cat.category_code}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-neutral-900">{cat.category_name}</span>
                            {cat.description && (
                              <p className="text-[11px] text-neutral-500 truncate max-w-sm mt-0.5">
                                {cat.description}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {cat.mapped_item_groups.slice(0, 3).map((g) => (
                                <span
                                  key={g}
                                  className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                                >
                                  {g}
                                </span>
                              ))}
                              {cat.mapped_item_groups.length > 3 && (
                                <span className="inline-flex items-center rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500">
                                  +{cat.mapped_item_groups.length - 3} more
                                </span>
                              )}
                              {cat.mapped_item_groups.length === 0 && (
                                <span className="text-[11px] text-neutral-400 italic">None mapped</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${isActive
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-neutral-100 text-neutral-600"
                                }`}
                            >
                              {isActive ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" /> Active
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3 w-3" /> Inactive
                                </>
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setSelectedCategoryDetail(cat)}
                                className="rounded px-2 py-1 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition"
                              >
                                View
                              </button>
                              <button
                                onClick={() => openEditCategoryModal(cat)}
                                className="rounded p-1 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition"
                                title="Edit Category"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  toggleCategoryStatusMutation.mutate({
                                    name: cat.name,
                                    status: isActive ? "Inactive" : "Active",
                                  })
                                }
                                className={`rounded px-2 py-1 text-[10px] font-semibold transition ${isActive
                                  ? "text-rose-600 hover:bg-rose-50"
                                  : "text-emerald-700 hover:bg-emerald-50"
                                  }`}
                              >
                                {isActive ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB B: ERPNext ITEM GROUPS ──────────────────────────────────────── */}
      {activeTab === "item_groups" && (
        <div className="space-y-6">
          {/* ERPNext Sync Status & Quick Actions Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-neutral-200 bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-white p-4 shadow-2xs">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 text-blue-700 flex-shrink-0 mt-0.5">
                <FolderTree className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-neutral-900">ERPNext Item Group Management</h4>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live ERPNext Sync ({flatItemGroups.length} Groups)
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-600">
                  Manage core Item Groups directly in ERPNext. Create new Item Groups, configure parent-child hierarchies, and map groups to Procurement Categories for Material Requests.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center flex-shrink-0">
              <button
                onClick={openCreateGroupModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Create New Item Group
              </button>
            </div>
          </div>

          {/* Sync Error Banner if any */}
          {isGroupsError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1 text-xs">
                <p className="font-semibold text-rose-900">ERPNext Item Group synchronization failed</p>
                <p className="text-rose-700 text-[11px] mt-0.5">
                  {groupsError instanceof Error ? groupsError.message : "Error connecting to ERPNext Item Group DocType"}
                </p>
                <button
                  onClick={() => refetchGroups()}
                  className="mt-2 inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 transition"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry Sync
                </button>
              </div>
            </div>
          )}

          {/* Search & Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search Item Group name, code, or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-4 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Procurement Categories</option>
                {procurementCategories.map((c) => (
                  <option key={c.name} value={c.category_name}>
                    {c.category_name}
                  </option>
                ))}
              </select>

              <select
                value={groupMappingFilter}
                onChange={(e) => setGroupMappingFilter(e.target.value as any)}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Mapping Status</option>
                <option value="mapped">Mapped to Category</option>
                <option value="unmapped">Unmapped</option>
              </select>

              <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5">
                <button
                  onClick={() => setStatusFilter("all")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "all" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  All
                </button>
                <button
                  onClick={() => setStatusFilter("active")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "active" ? "bg-white text-emerald-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Active
                </button>
                <button
                  onClick={() => setStatusFilter("inactive")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "inactive" ? "bg-white text-rose-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Disabled
                </button>
              </div>
            </div>
          </div>

          {/* Item Groups Table */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-700">
                ERPNext Item Group Records ({filteredItemGroups.length})
              </h2>
              <span className="text-[11px] text-neutral-500 font-medium">
                Standard Item Group tree hierarchy in ERPNext
              </span>
            </div>

            {isLoadingGroups ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-lg" />
                ))}
              </div>
            ) : filteredItemGroups.length === 0 ? (
              <div className="p-12 text-center">
                <FolderTree className="mx-auto h-8 w-8 text-neutral-300" />
                <p className="mt-2 text-xs font-medium text-neutral-900">No Item Groups found</p>
                <p className="text-[11px] text-neutral-500">
                  Adjust your search or create a new Item Group in ERPNext.
                </p>
                <button
                  onClick={openCreateGroupModal}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create New Item Group
                </button>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {filteredItemGroups.map((g) => {
                  const isActive = g.disabled !== 1;
                  const mappedCat = procurementCategories.find((c) =>
                    c.mapped_item_groups.includes(g.name) || c.mapped_item_groups.includes(g.item_group_name)
                  );
                  const itemCount =
                    groupItemCounts[g.name.toLowerCase()] ||
                    groupItemCounts[(g.item_group_name || "").toLowerCase()] ||
                    g.item_count ||
                    0;

                  return (
                    <div key={g.name} className="flex items-center justify-between px-4 py-3 hover:bg-neutral-50/50 transition">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                          <Folder className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-neutral-900 text-left truncate">
                              {g.item_group_name || g.name}
                            </span>
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-mono text-neutral-600">
                              {g.name}
                            </span>
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
                              Parent: {g.parent_item_group || "All Item Groups (Root)"}
                            </span>
                            {mappedCat ? (
                              <span className="rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                Category: {mappedCat.category_name}
                              </span>
                            ) : (
                              <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                                Unmapped
                              </span>
                            )}
                            {g.is_group ? (
                              <span className="rounded bg-indigo-100/60 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800">
                                Parent Node
                              </span>
                            ) : (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                Leaf Group
                              </span>
                            )}
                            <button
                              onClick={() => setViewingGroupItems(g)}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition"
                              title="Click to view associated items in ERPNext"
                            >
                              <Box className="h-3 w-3 text-slate-500" />
                              <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span>
                            </button>
                          </div>
                          {g.description ? (
                            <p className="mt-0.5 text-[11px] text-neutral-500 truncate max-w-xl">
                              {g.description}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEditGroupModal(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 transition"
                          title="Edit Item Group"
                        >
                          <Edit2 className="h-3 w-3 text-neutral-500" />
                          Edit
                        </button>

                        <button
                          onClick={() => setViewingGroupItems(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 transition"
                          title="View Items under this group"
                        >
                          <Eye className="h-3 w-3 text-neutral-500" />
                          Items
                        </button>

                        <button
                          onClick={() => openMappingModal(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 transition"
                        >
                          <LinkIcon className="h-3 w-3 text-indigo-600" />
                          {mappedCat ? "Change Mapping" : "Map to Category"}
                        </button>

                        {mappedCat && (
                          <button
                            onClick={() =>
                              removeMappingMutation.mutate({
                                categoryName: mappedCat.name,
                                itemGroupName: g.name,
                              })
                            }
                            className="p-1 rounded-md text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Remove category mapping"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() =>
                            toggleGroupStatusMutation.mutate({
                              name: g.name,
                              active: !isActive,
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition ${isActive
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                            }`}
                        >
                          {isActive ? "Active" : "Disabled"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB C: ERPNext ITEM MASTER ─────────────────────────────────────── */}
      {activeTab === "item_master" && (
        <div className="space-y-6">
          {/* Search & Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search Item Code, Name, or Group in ERPNext master..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-4 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setItemGroupFilter("all");
                }}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Procurement Categories</option>
                {procurementCategories.map((c) => (
                  <option key={c.name} value={c.category_name}>
                    {c.category_name}
                  </option>
                ))}
              </select>

              <select
                value={itemGroupFilter}
                onChange={(e) => setItemGroupFilter(e.target.value)}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Item Groups</option>
                {flatItemGroups.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.item_group_name || g.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5">
                <button
                  onClick={() => setStatusFilter("all")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "all" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  All
                </button>
                <button
                  onClick={() => setStatusFilter("active")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "active" ? "bg-white text-emerald-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Active
                </button>
                <button
                  onClick={() => setStatusFilter("inactive")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${statusFilter === "inactive" ? "bg-white text-rose-700 shadow-sm" : "text-neutral-500"
                    }`}
                >
                  Inactive
                </button>
              </div>

              {(search || categoryFilter !== "all" || itemGroupFilter !== "all" || statusFilter !== "all") && (
                <button
                  onClick={() => {
                    setSearch("");
                    setCategoryFilter("all");
                    setItemGroupFilter("all");
                    setStatusFilter("all");
                  }}
                  className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50 transition"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>

          {/* Items Table */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-700">
                ERPNext Item Master Records ({filteredItems.length})
              </h2>
              <span className="text-[11px] text-neutral-500 font-medium">
                Live catalog from ERPNext Item DocType
              </span>
            </div>

            {isLoadingItems ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-lg" />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-12 text-center">
                <Box className="mx-auto h-8 w-8 text-neutral-300" />
                <p className="mt-2 text-xs font-medium text-neutral-900">No Items found in master</p>
                <p className="text-[11px] text-neutral-500">
                  Create a new Item in ERPNext or adjust your search and filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50/70 text-[11px] font-semibold text-neutral-600 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Item Code</th>
                      <th className="px-4 py-3">Item Name</th>
                      <th className="px-4 py-3">Procurement Category</th>
                      <th className="px-4 py-3">Item Group</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3 text-center">Stock UOM</th>
                      <th className="px-4 py-3 text-center">Maintain Stock</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredItems.map((it) => {
                      const isActive = !it.disabled;
                      return (
                        <tr key={it.item_code} className="hover:bg-neutral-50/60 transition">
                          <td className="px-4 py-2.5 font-mono font-semibold text-neutral-900">
                            {it.item_code}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-neutral-800">
                            {it.item_name}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                              {it.procurement_category || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-neutral-600">
                            {it.item_group}
                          </td>
                          <td className="px-4 py-2.5 text-neutral-500 max-w-xs truncate" title={it.description || it.item_name}>
                            {it.description || "—"}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono text-neutral-500">
                            {it.stock_uom || "Nos"}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <span
                              className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${it.is_stock_item ? "bg-slate-100 text-slate-700" : "bg-neutral-100 text-neutral-500"
                                }`}
                            >
                              {it.is_stock_item ? "Yes" : "No"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isActive ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"
                                }`}
                            >
                              {isActive ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openEditItemModal(it)}
                                className="rounded p-1 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition"
                                title="Edit Item"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  toggleItemStatusMutation.mutate({
                                    itemCode: it.item_code,
                                    active: !isActive,
                                  })
                                }
                                className={`rounded px-2 py-1 text-[10px] font-semibold transition ${isActive
                                  ? "text-rose-600 hover:bg-rose-50"
                                  : "text-emerald-700 hover:bg-emerald-50"
                                  }`}
                              >
                                {isActive ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL 1: CREATE / EDIT PROCUREMENT CATEGORY ──────────────────────── */}
      {isCategoryModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-neutral-900">
                  {editingCategory ? "Edit Procurement Category" : "Create Procurement Category"}
                </h3>
              </div>
              <button
                onClick={closeCategoryModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCategorySubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Category Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Assembly, Safety Equipment"
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-neutral-700">
                      Category Code
                    </label>
                    <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-mono font-semibold text-indigo-700">
                      Auto-Generated
                    </span>
                  </div>
                  <input
                    type="text"
                    placeholder={previewCategoryCode}
                    value={catCode || previewCategoryCode}
                    onChange={(e) => setCatCode(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono font-semibold text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-neutral-500 font-mono">
                    Pattern: {getCategoryPrefix(catName)}-001
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Scope, specifications, and purpose of this procurement category..."
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {/* Mapped Item Groups Multi-Select */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-neutral-800">
                    Mapped ERPNext Item Groups
                    <span className="ml-1 text-[11px] font-normal text-neutral-500">
                      ({catMappedGroups.length} selected)
                    </span>
                  </label>
                  <span className="text-[10px] font-medium text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                    Available in Material Request
                  </span>
                </div>

                {/* Selected groups as removable chips */}
                {catMappedGroups.length > 0 && (
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50/80 p-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        Selected Groups ({catMappedGroups.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setCatMappedGroups([])}
                        className="text-[10px] font-medium text-rose-600 hover:text-rose-800 hover:underline"
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                      {catMappedGroups.map((gName) => {
                        const grp = flatItemGroups.find((g) => g.name === gName || g.item_group_name === gName);
                        const label = grp?.item_group_name || gName;
                        return (
                          <span
                            key={gName}
                            className="inline-flex items-center gap-1 rounded-md bg-white border border-indigo-200 px-2 py-0.5 text-xs font-medium text-indigo-800 shadow-2xs"
                          >
                            <span>{label}</span>
                            <button
                              type="button"
                              onClick={() => setCatMappedGroups(catMappedGroups.filter((n) => n !== gName))}
                              className="text-neutral-400 hover:text-rose-600 transition"
                              title={`Remove ${label}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Search Input */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                  <input
                    type="text"
                    value={catGroupSearch}
                    onChange={(e) => setCatGroupSearch(e.target.value)}
                    placeholder="Search available ERPNext item groups..."
                    className="h-8 w-full rounded-md border border-neutral-300 pl-8 pr-8 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none bg-white"
                  />
                  {catGroupSearch && (
                    <button
                      type="button"
                      onClick={() => setCatGroupSearch("")}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Loading State */}
                {isLoadingGroups ? (
                  <div className="flex flex-col items-center justify-center p-6 rounded-lg border border-neutral-200 bg-neutral-50/50">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-600 mb-2" />
                    <p className="text-xs font-medium text-neutral-700">Loading Item Groups from ERPNext...</p>
                    <p className="text-[11px] text-neutral-500">Fetching direct Item Group DocType records</p>
                  </div>
                ) : isGroupsError ? (
                  /* Error State with Retry */
                  <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                      <div className="flex-1 text-xs">
                        <p className="font-semibold text-rose-900">Failed to load Item Groups from ERPNext</p>
                        <p className="mt-0.5 text-rose-700 text-[11px]">
                          {groupsError instanceof Error ? groupsError.message : "Unknown error connecting to ERPNext"}
                        </p>
                        <button
                          type="button"
                          onClick={() => refetchGroups()}
                          className="mt-2 inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry Fetch
                        </button>
                      </div>
                    </div>
                  </div>
                ) : flatItemGroups.length === 0 ? (
                  /* Empty State - No Groups in ERPNext */
                  <div className="p-6 text-center rounded-lg border border-neutral-200 bg-neutral-50/50">
                    <FolderTree className="mx-auto h-6 w-6 text-neutral-400" />
                    <p className="mt-1 text-xs font-semibold text-neutral-700">No Item Groups found in ERPNext</p>
                    <p className="text-[11px] text-neutral-500">
                      Create an Item Group in Tab 2 or ERPNext to map it to this category.
                    </p>
                  </div>
                ) : filteredModalGroups.length === 0 ? (
                  /* Empty Search Results */
                  <div className="p-4 text-center rounded-lg border border-neutral-200 bg-neutral-50/50">
                    <p className="text-xs text-neutral-600">
                      No Item Groups matching <span className="font-medium">"{catGroupSearch}"</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setCatGroupSearch("")}
                      className="mt-1 text-[11px] font-medium text-indigo-600 hover:underline"
                    >
                      Clear search filter
                    </button>
                  </div>
                ) : (
                  /* Available Groups List */
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-neutral-200 bg-white divide-y divide-neutral-100">
                    {filteredModalGroups.map((g) => {
                      const isChecked = catMappedGroups.includes(g.name);
                      return (
                        <label
                          key={g.name}
                          className={`flex items-center justify-between px-3 py-2 text-xs cursor-pointer transition ${isChecked ? "bg-indigo-50/50 hover:bg-indigo-50" : "hover:bg-neutral-50"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setCatMappedGroups([...catMappedGroups, g.name]);
                                } else {
                                  setCatMappedGroups(catMappedGroups.filter((n) => n !== g.name));
                                }
                              }}
                              className="h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500 flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`font-medium ${isChecked ? "text-indigo-900" : "text-neutral-900"}`}>
                                  {g.item_group_name || g.name}
                                </span>
                                <span className="text-[10px] text-neutral-400 font-mono">({g.name})</span>
                                {g.is_group === 1 && (
                                  <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[9px] font-medium text-amber-700">
                                    Group Node
                                  </span>
                                )}
                              </div>
                              {g.parent_item_group && (
                                <p className="text-[10px] text-neutral-500 mt-0.5 truncate">
                                  Parent: <span className="font-medium text-neutral-600">{g.parent_item_group}</span>
                                </p>
                              )}
                            </div>
                          </div>
                          {isChecked && (
                            <span className="ml-2 flex-shrink-0 text-indigo-600 font-semibold text-[11px]">
                              Mapped
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeCategoryModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createCategoryMutation.isPending || updateCategoryMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createCategoryMutation.isPending || updateCategoryMutation.isPending
                    ? "Saving..."
                    : editingCategory
                      ? "Update Category"
                      : "Create Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ─── MODAL: CREATE ERPNext ITEM GROUP ─────────────────────────────────── */}
      {isCreateGroupModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Folder className="h-4 w-4 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Create New ERPNext Item Group
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Saves directly to ERPNext Item Group DocType
                  </p>
                </div>
              </div>
              <button
                onClick={closeCreateGroupModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroupSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Item Group Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Electrical Materials"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Parent Item Group <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={newGroupParent}
                  onChange={(e) => setNewGroupParent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                >
                  <option value="All Item Groups">All Item Groups (Root)</option>
                  {flatItemGroups
                    .filter((g) => g.name !== "All Item Groups")
                    .map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.item_group_name || g.name} {g.is_group === 1 ? "(Group)" : ""}
                      </option>
                    ))}
                </select>
                <p className="mt-1 text-[10px] text-neutral-500">
                  Defines the hierarchy level in the ERPNext tree.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="newGroupIsGroup"
                  checked={newGroupIsGroup}
                  onChange={(e) => setNewGroupIsGroup(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="newGroupIsGroup" className="text-xs font-medium text-neutral-700 cursor-pointer">
                  Is Group Node (Can contain child sub-groups)
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Description <span className="text-neutral-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Scope and purpose of this item group..."
                  value={newGroupDescription}
                  onChange={(e) => setNewGroupDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Status
                  </label>
                  <select
                    value={newGroupStatus}
                    onChange={(e) => setNewGroupStatus(e.target.value as "Active" | "Disabled")}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Disabled">Disabled</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Map to Procurement Category
                  </label>
                  <select
                    value={newGroupCategory}
                    onChange={(e) => setNewGroupCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="">None (Map later)</option>
                    {procurementCategories.map((c) => (
                      <option key={c.name} value={c.category_name}>
                        {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeCreateGroupModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createItemGroupMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {createItemGroupMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Creating in ERP...
                    </>
                  ) : (
                    "Create Item Group"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ─── MODAL: EDIT ERPNext ITEM GROUP ───────────────────────────────────── */}
      {editingGroup ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Edit2 className="h-4 w-4 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Edit Item Group: {editingGroup.name}
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Update ERPNext Item Group properties and hierarchy
                  </p>
                </div>
              </div>
              <button
                onClick={closeEditGroupModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditGroupSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Item Group Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Parent Item Group <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={editGroupParent}
                  onChange={(e) => setEditGroupParent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                >
                  <option value="All Item Groups">All Item Groups (Root)</option>
                  {validEditParents
                    .filter((g) => g.name !== "All Item Groups")
                    .map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.item_group_name || g.name} {g.is_group === 1 ? "(Group)" : ""}
                      </option>
                    ))}
                </select>
                <p className="mt-1 text-[10px] text-neutral-500">
                  Self and descendant groups are excluded to prevent circular hierarchies.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="editGroupIsGroup"
                  checked={editGroupIsGroup}
                  onChange={(e) => setEditGroupIsGroup(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="editGroupIsGroup" className="text-xs font-medium text-neutral-700 cursor-pointer">
                  Is Group Node (Can contain child sub-groups)
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Description <span className="text-neutral-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={editGroupDescription}
                  onChange={(e) => setEditGroupDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Status
                  </label>
                  <select
                    value={editGroupStatus}
                    onChange={(e) => setEditGroupStatus(e.target.value as "Active" | "Disabled")}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Disabled">Disabled</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Map to Procurement Category
                  </label>
                  <select
                    value={editGroupCategory}
                    onChange={(e) => setEditGroupCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="">None (Keep existing)</option>
                    {procurementCategories.map((c) => (
                      <option key={c.name} value={c.category_name}>
                        {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeEditGroupModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateItemGroupMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {updateItemGroupMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ─── MODAL 2: MAP ITEM GROUP TO PROCUREMENT CATEGORY ──────────────────── */}
      {mappingGroup ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <LinkIcon className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-neutral-900">
                  Map Item Group to Category
                </h3>
              </div>
              <button
                onClick={closeMappingModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-lg bg-neutral-50 p-3 border border-neutral-200">
                <p className="text-[11px] font-medium text-neutral-500 uppercase">Selected Item Group</p>
                <p className="mt-0.5 text-sm font-bold text-neutral-900">
                  {mappingGroup.item_group_name || mappingGroup.name}
                </p>
                <p className="text-[11px] font-mono text-neutral-500">ID: {mappingGroup.name}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Target Procurement Category
                </label>
                <select
                  value={selectedMappingCategory}
                  onChange={(e) => setSelectedMappingCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                >
                  <option value="">Select a Procurement Category...</option>
                  {procurementCategories.map((c) => (
                    <option key={c.name} value={c.category_name}>
                      {c.category_name} ({c.category_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeMappingModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedMappingCategory) {
                      toast.error("Please select a category");
                      return;
                    }
                    mapItemGroupMutation.mutate({
                      categoryName: selectedMappingCategory,
                      itemGroupName: mappingGroup.name,
                    });
                  }}
                  disabled={mapItemGroupMutation.isPending || !selectedMappingCategory}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {mapItemGroupMutation.isPending ? "Saving..." : "Save Mapping"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* ─── MODAL 3: ERPNext-STYLE NEW ITEM MODAL ───────────────────────── */}
      {isItemModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div
            className={`w-full ${isFullFormMode ? "max-w-2xl" : "max-w-lg"
              } rounded-xl border border-neutral-200 bg-white p-6 shadow-xl transition-all duration-200 animate-in fade-in zoom-in-95 my-8 max-h-[92vh] overflow-y-auto`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Box className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">New Item</h3>
                  <p className="text-[11px] text-neutral-500">
                    Create Item Master record in ERPNext with BidSphere procurement attributes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeItemModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 transition"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleItemSubmit} className="mt-4 space-y-4">
              {/* Field 1: Item Code * */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-neutral-800">
                    Item Code <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleSuggestItemCode}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 transition"
                    title="Generate code based on selected Group or Category"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Auto / Suggest</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="e.g. ELEC-001 or RAW-MAT-01"
                  value={itemCode}
                  onChange={(e) => setItemCode(e.target.value.toUpperCase())}
                  className={`w-full rounded-lg border px-3 py-2 text-xs font-mono text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${itemCode &&
                      itemMasterList.some(
                        (it) => it.item_code.toLowerCase() === itemCode.trim().toLowerCase()
                      )
                      ? "border-rose-400 bg-rose-50/30 focus:border-rose-500"
                      : "border-neutral-300 focus:border-indigo-500"
                    }`}
                />
                {itemCode &&
                  itemMasterList.some(
                    (it) => it.item_code.toLowerCase() === itemCode.trim().toLowerCase()
                  ) && (
                    <p className="mt-1 text-[10px] text-rose-600 font-medium">
                      Item Code "{itemCode}" already exists in ERPNext. Choose a unique code.
                    </p>
                  )}
              </div>

              {/* Field 2: Item Name */}
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Item Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. 100A Industrial Circuit Breaker (defaults to Item Code if blank)"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {/* Field 3: Item Group * */}
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-neutral-800">
                    Item Group <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[10px] text-neutral-400">
                    {flatItemGroups.length} available in ERPNext
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    placeholder="Search or select Item Group..."
                    value={itemGroupSearch}
                    onFocus={() => setIsItemGroupDropdownOpen(true)}
                    onChange={(e) => {
                      setItemGroupSearch(e.target.value);
                      setItemGroup(e.target.value);
                      setIsItemGroupDropdownOpen(true);
                    }}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  {itemGroupSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setItemGroup("");
                        setItemGroupSearch("");
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Searchable dropdown menu */}
                {isItemGroupDropdownOpen && (
                  <div className="absolute left-0 right-0 z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-neutral-200 bg-white shadow-lg py-1 text-xs">
                    {flatItemGroups.filter((g) => {
                      const q = itemGroupSearch.toLowerCase();
                      return (
                        g.name.toLowerCase().includes(q) ||
                        (g.item_group_name && g.item_group_name.toLowerCase().includes(q)) ||
                        (g.parent_item_group && g.parent_item_group.toLowerCase().includes(q))
                      );
                    }).length === 0 ? (
                      <div className="px-3 py-2 text-center text-neutral-400 text-xs">
                        No matching ERPNext Item Groups
                      </div>
                    ) : (
                      flatItemGroups
                        .filter((g) => {
                          const q = itemGroupSearch.toLowerCase();
                          return (
                            g.name.toLowerCase().includes(q) ||
                            (g.item_group_name && g.item_group_name.toLowerCase().includes(q)) ||
                            (g.parent_item_group && g.parent_item_group.toLowerCase().includes(q))
                          );
                        })
                        .map((g) => {
                          const isSelected = itemGroup === g.name;
                          return (
                            <button
                              key={g.name}
                              type="button"
                              onClick={() => handleSelectItemGroup(g.name)}
                              className={`w-full flex items-center justify-between px-3 py-2 text-left hover:bg-indigo-50/70 transition ${isSelected ? "bg-indigo-50 font-semibold text-indigo-700" : "text-neutral-800"
                                }`}
                            >
                              <div>
                                <div className="font-medium">{g.item_group_name || g.name}</div>
                                <div className="text-[10px] text-neutral-400">
                                  Parent: {g.parent_item_group || "None"}
                                </div>
                              </div>
                              {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                            </button>
                          );
                        })
                    )}
                  </div>
                )}
              </div>

              {/* Field 4: Procurement Type * */}
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Procurement Type <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setItemProcurementType("Direct")}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-3 text-xs font-semibold transition ${itemProcurementType === "Direct"
                        ? "border-indigo-600 bg-indigo-50/80 text-indigo-700 shadow-xs"
                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                      }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
                    <span>Direct (Production/BOM)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setItemProcurementType("Indirect")}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 px-3 text-xs font-semibold transition ${itemProcurementType === "Indirect"
                        ? "border-indigo-600 bg-indigo-50/80 text-indigo-700 shadow-xs"
                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                      }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />
                    <span>Indirect (MRO/Services)</span>
                  </button>
                </div>
              </div>

              {/* Field 5: Procurement Category * */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-neutral-800">
                    Procurement Category <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[10px] text-neutral-400">
                    {procurementCategories.filter((c) => c.status === "Active").length} active
                  </span>
                </div>
                <select
                  required
                  value={itemCategory}
                  onChange={(e) => handleSelectCategory(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white"
                >
                  <option value="">Select Procurement Category *</option>
                  {procurementCategories
                    .filter((c) => c.status === "Active")
                    .map((c) => (
                      <option key={c.name} value={c.category_name}>
                        {c.category_name} ({c.category_code})
                      </option>
                    ))}
                </select>
              </div>

              {/* Field 6: Default Unit of Measure * */}
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Default Unit of Measure <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={itemUom}
                  onChange={(e) => setItemUom(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white font-mono"
                >
                  {ENTERPRISE_UOM_MASTER.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              {/* Field 7: Maintain Stock (Checkbox) */}
              <div className="flex items-start gap-2 pt-1">
                <input
                  type="checkbox"
                  id="createItemIsStock"
                  checked={itemIsStock}
                  onChange={(e) => setItemIsStock(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <div>
                  <label htmlFor="createItemIsStock" className="text-xs font-semibold text-neutral-900 cursor-pointer">
                    Maintain Stock
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    1 for physical stock items tracked in warehouse; 0 for non-stock / service / expense items.
                  </p>
                </div>
              </div>

              {/* Field 8: Is Fixed Asset (Checkbox) */}
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  id="createItemIsFixedAsset"
                  checked={itemIsFixedAsset}
                  onChange={(e) => setItemIsFixedAsset(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <div>
                  <label htmlFor="createItemIsFixedAsset" className="text-xs font-semibold text-neutral-900 cursor-pointer">
                    Is Fixed Asset
                  </label>
                  <p className="text-[11px] text-neutral-500">
                    1 for capital asset tracking and depreciation schedules; 0 for standard consumables.
                  </p>
                </div>
              </div>

              {/* Extended Full Form Section */}
              {isFullFormMode && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-4 space-y-3.5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
                      <span className="text-xs font-bold text-indigo-950">
                        Extended Master Specifications (ERPNext Full Form)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        closeItemModal();
                        navigate("/warehouse/inventory/items/new");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900"
                    >
                      <span>Open in full page form</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Item Description
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Detailed technical specifications, part specs, compliance notes..."
                      value={itemDesc}
                      onChange={(e) => setItemDesc(e.target.value)}
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Standard Valuation Rate (USD)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={itemStandardRate}
                        onChange={(e) => setItemStandardRate(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Default Target Warehouse
                      </label>
                      <select
                        value={itemDefaultWarehouse}
                        onChange={(e) => setItemDefaultWarehouse(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                      >
                        <option value="">Select Warehouse (Optional)</option>
                        {warehouses.map((w) => (
                          <option key={w.name} value={w.name}>
                            {w.warehouse_name || w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Brand Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Siemens, Schneider, 3M"
                        value={itemBrand}
                        onChange={(e) => setItemBrand(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Manufacturer
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. ABB Ltd, Honeywell"
                        value={itemManufacturer}
                        onChange={(e) => setItemManufacturer(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Reorder Level (Safety Stock)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="10"
                        value={itemReorderLevel}
                        onChange={(e) => setItemReorderLevel(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Min Order Qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="1"
                        value={itemMinOrderQty}
                        onChange={(e) => setItemMinOrderQty(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Max Stock Level
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="500"
                        value={itemMaxStock}
                        onChange={(e) => setItemMaxStock(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-neutral-100 pt-4 mt-5">
                <button
                  type="button"
                  onClick={() => setIsFullFormMode(!isFullFormMode)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${isFullFormMode
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700 shadow-xs"
                      : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
                    }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{isFullFormMode ? "Collapse Full Form" : "Edit Full Form"}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeItemModal}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={createItemMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition disabled:opacity-50"
                  >
                    {createItemMutation.isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ─── DRAWER 6: VIEW ASSOCIATED ITEMS IN ITEM GROUP ───────────────────── */}
      {viewingGroupItems ? (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-xl bg-white shadow-2xl border-l border-neutral-200 p-6 overflow-y-auto animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <FolderTree className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  {viewingGroupItems.item_group_name || viewingGroupItems.name}
                </h3>
                <p className="text-[11px] font-mono text-neutral-500">
                  Item Group ID: {viewingGroupItems.name} · Parent: {viewingGroupItems.parent_item_group || "None"}
                </p>
              </div>
            </div>
            <button
              onClick={() => setViewingGroupItems(null)}
              className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-neutral-800">
                  Associated Items ({groupAssociatedItems.length})
                </p>
                <p className="text-[11px] text-neutral-500">
                  Items currently assigned to this Item Group in ERPNext master catalog.
                </p>
              </div>
              <button
                onClick={() => openCreateItemForGroup(viewingGroupItems)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item to Group
              </button>
            </div>

            {groupAssociatedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-neutral-200 p-8 text-center bg-neutral-50/50">
                <Box className="mx-auto h-8 w-8 text-neutral-300" />
                <p className="mt-2 text-xs font-medium text-neutral-900">No items in this group yet</p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Click "Add Item to Group" to create the first item under this group in ERPNext.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50/80 text-[10px] font-semibold text-neutral-600 uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2.5">Item Code</th>
                      <th className="px-3 py-2.5">Item Name</th>
                      <th className="px-3 py-2.5 text-center">UOM</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {groupAssociatedItems.map((it) => (
                      <tr key={it.item_code} className="hover:bg-neutral-50/60 transition">
                        <td className="px-3 py-2 font-mono font-semibold text-neutral-900">
                          {it.item_code}
                        </td>
                        <td className="px-3 py-2 text-neutral-800 font-medium">
                          {it.item_name}
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-neutral-500">
                          {it.stock_uom || "Nos"}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${!it.disabled ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"
                              }`}
                          >
                            {!it.disabled ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            onClick={() => {
                              setViewingGroupItems(null);
                              openEditItemModal(it);
                            }}
                            className="rounded p-1 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition"
                            title="Edit Item"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-4 border-t border-neutral-100 flex items-center justify-end">
              <button
                onClick={() => setViewingGroupItems(null)}
                className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ─── MODAL 7: EDIT ERPNext ITEM MASTER ──────────────────────────────── */}
      {editingItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Edit2 className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-neutral-900">
                  Edit Item: {editingItem.item_code}
                </h3>
              </div>
              <button
                onClick={closeEditItemModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditItemSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Item Code (Primary Key)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={editItemCode}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-xs text-neutral-500 font-mono cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Item Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editItemName}
                    onChange={(e) => setEditItemName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Dependent Selection: Procurement Category → Item Group */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Procurement Category
                  </label>
                  <select
                    value={editItemCategory}
                    onChange={(e) => {
                      setEditItemCategory(e.target.value);
                    }}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="">Select Category</option>
                    {procurementCategories.map((c) => (
                      <option key={c.name} value={c.category_name}>
                        {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    ERPNext Item Group <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={editItemGroup}
                    onChange={(e) => setEditItemGroup(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="">Select Item Group</option>
                    {editModalDependentGroups.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.item_group_name || g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Stock UOM <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={editItemUom}
                    onChange={(e) => setEditItemUom(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    {ENTERPRISE_UOM_MASTER.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Item Lifecycle Status
                  </label>
                  <select
                    value={editItemStatus}
                    onChange={(e) => setEditItemStatus(e.target.value as "Active" | "Inactive")}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editItemDesc}
                  onChange={(e) => setEditItemDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="editItemIsStock"
                  checked={editItemIsStock}
                  onChange={(e) => setEditItemIsStock(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="editItemIsStock" className="text-xs font-medium text-neutral-700 cursor-pointer">
                  Maintain Stock (Track inventory balance in warehouse)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeEditItemModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateItemMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {updateItemMutation.isPending ? "Updating..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* ─── DRAWER: CATEGORY DETAIL ────────────────────────────────────────── */}
      {selectedCategoryDetail ? (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white shadow-2xl border-l border-neutral-200 p-6 overflow-y-auto animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <Tag className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  {selectedCategoryDetail.category_name}
                </h3>
                <p className="text-[11px] font-mono text-neutral-500">{selectedCategoryDetail.category_code}</p>
              </div>
            </div>
            <button
              onClick={() => setSelectedCategoryDetail(null)}
              className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <p className="text-[11px] font-medium text-neutral-500">Status</p>
              <div className="mt-1 flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${selectedCategoryDetail.status === "Active"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                    }`}
                >
                  {selectedCategoryDetail.status} in Material Request
                </span>
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-neutral-500">Description</p>
              <p className="mt-0.5 text-xs text-neutral-700 whitespace-pre-wrap">
                {selectedCategoryDetail.description || "No description provided."}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-neutral-500">
                Mapped ERPNext Item Groups ({selectedCategoryDetail.mapped_item_groups.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedCategoryDetail.mapped_item_groups.map((g) => (
                  <span
                    key={g}
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800"
                  >
                    <Folder className="h-3 w-3 text-slate-500" />
                    <span>{g}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-100 flex items-center gap-2">
              <button
                onClick={() => {
                  const cat = selectedCategoryDetail;
                  setSelectedCategoryDetail(null);
                  openEditCategoryModal(cat);
                }}
                className="flex-1 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
              >
                Edit Category
              </button>
              <button
                onClick={() => setSelectedCategoryDetail(null)}
                className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
