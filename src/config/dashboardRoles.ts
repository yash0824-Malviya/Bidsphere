import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  ClipboardCheck,
  CreditCard,
  FileSearch,
  Package,
  PackagePlus,
  Receipt,
  Truck,
  UserPlus,
  Wallet,
} from "lucide-react";

import type { AppRole } from "./roles";
import { ROLE_LABELS } from "./roles";
import type { ActivityFeedItem } from "../utils/dashboardUtils";

export type ExecutiveKpiKey =
  | "totalSpend"
  | "activeSuppliers"
  | "openRfqs"
  | "openPos"
  | "pendingInvoices"
  | "pendingApprovals"
  | "totalPayments"
  | "contractCoverage"
  | "savingsAchieved"
  | "supplierPerformance";

export interface RoleDashboardConfig {
  title: string;
  subtitle: string;
  roleLabel: string;
  statusLabel: string;
}

export interface DashboardQuickAction {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
}

export interface ExecutiveDashboardLayout {
  kpiKeys: ExecutiveKpiKey[];
  quickActions: DashboardQuickAction[];
  showSpendCharts: boolean;
  showActivity: boolean;
  activityTitle: string;
  activityTypes: ActivityFeedItem["type"][] | "all";
  showTopSuppliers: boolean;
  showSavings: boolean;
  showAlerts: boolean;
}

// Eight balanced KPIs — fills a 4-column grid as two full rows (no gaps).
const EXECUTIVE_KPI_KEYS: ExecutiveKpiKey[] = [
  "totalSpend",
  "openRfqs",
  "openPos",
  "activeSuppliers",
  "pendingApprovals",
  "contractCoverage",
  "savingsAchieved",
  "supplierPerformance",
];

const PROCUREMENT_KPI_KEYS: ExecutiveKpiKey[] = [
  "totalSpend",
  "openRfqs",
  "openPos",
  "activeSuppliers",
  "pendingApprovals",
  "contractCoverage",
  "savingsAchieved",
  "supplierPerformance",
];

const FINANCE_KPI_KEYS: ExecutiveKpiKey[] = [
  "totalSpend",
  "pendingInvoices",
  "totalPayments",
  "pendingApprovals",
  "openPos",
];

const ADMIN_QUICK_ACTIONS: DashboardQuickAction[] = [
  {
    id: "approve-po",
    label: "Approve PO",
    to: "/p2p/purchase-orders?status=To%20Receive%20and%20Bill",
    icon: ClipboardCheck,
  },
  {
    id: "create-rfq",
    label: "Create RFQ",
    to: "/sourcing/rfq/new",
    icon: FileSearch,
  },
  {
    id: "create-po",
    label: "Create Purchase Order",
    to: "/p2p/purchase-orders/new",
    icon: PackagePlus,
  },
  {
    id: "add-supplier",
    label: "Add Supplier",
    to: "/suppliers/new",
    icon: UserPlus,
  },
  {
    id: "track-shipment",
    label: "Track Shipment",
    to: "/p2p/purchase-orders",
    icon: Truck,
  },
];

const PROCUREMENT_QUICK_ACTIONS: DashboardQuickAction[] = [
  {
    id: "create-rfq",
    label: "Create RFQ",
    to: "/sourcing/rfq/new",
    icon: FileSearch,
  },
  {
    id: "add-supplier",
    label: "Add Supplier",
    to: "/suppliers/new",
    icon: UserPlus,
  },
  {
    id: "forwarded-mrs",
    label: "Forwarded Requests",
    to: "/material-requests/procurement",
    icon: ClipboardCheck,
  },
  {
    id: "reverse-bidding",
    label: "Reverse Bidding",
    to: "/sourcing/reverse-bidding",
    icon: Truck,
  },
];

const PROCUREMENT_TEAM_QUICK_ACTIONS: DashboardQuickAction[] = [
  {
    id: "create-po",
    label: "Create Purchase Order",
    to: "/p2p/purchase-orders/create",
    icon: PackagePlus,
  },
  {
    id: "purchase-orders",
    label: "Purchase Orders",
    to: "/p2p/purchase-orders",
    icon: ClipboardCheck,
  },
  {
    id: "grn-monitoring",
    label: "GRN Monitoring",
    to: "/p2p/grn",
    icon: Package,
  },
  {
    id: "supplier-directory",
    label: "Supplier Directory",
    to: "/suppliers",
    icon: UserPlus,
  },
];

const FINANCE_QUICK_ACTIONS: DashboardQuickAction[] = [
  {
    id: "finance-approvals",
    label: "Finance Approvals",
    to: "/intake/business-cases",
    icon: ClipboardCheck,
  },
  {
    id: "review-vouchers",
    label: "Review Vouchers",
    to: "/p2p/vouchers",
    icon: Receipt,
  },
  {
    id: "process-payment",
    label: "Process Payment",
    to: "/p2p/payments/new",
    icon: CreditCard,
  },
  {
    id: "view-payments",
    label: "View Payments",
    to: "/p2p/payments",
    icon: Banknote,
  },
  {
    id: "budget",
    label: "Budget Overview",
    to: "/budget",
    icon: Wallet,
  },
];

/** Dashboard title, subtitle, and badge copy per authenticated role. */
export const DASHBOARD_BY_ROLE: Record<AppRole, RoleDashboardConfig> = {
  admin: {
    title: "Admin Dashboard",
    subtitle: "Executive procurement control center",
    roleLabel: ROLE_LABELS.admin,
    statusLabel: "Live",
  },
  procurement: {
    title: "Procurement Manager Dashboard",
    subtitle: "Manage sourcing, suppliers and RFQ-to-PO approval",
    roleLabel: ROLE_LABELS.procurement,
    statusLabel: "Procurement",
  },
  procurement_team: {
    title: "Purchase Order Operations Dashboard",
    subtitle:
      "Create and manage Purchase Orders, monitor GRNs, and view supplier directory performance.",
    roleLabel: ROLE_LABELS.procurement_team,
    statusLabel: "Operational",
  },
  finance: {
    title: "Finance Manager Dashboard",
    subtitle: "Monitor invoices, payments and financial performance",
    roleLabel: ROLE_LABELS.finance,
    statusLabel: "Finance",
  },
  finance_executive: {
    title: "Finance Executive Dashboard",
    subtitle: "Create and submit budgets for approval",
    roleLabel: ROLE_LABELS.finance_executive,
    statusLabel: "Budget",
  },
  warehouse: {
    title: "Warehouse Module",
    subtitle: "This module is currently under redevelopment",
    roleLabel: ROLE_LABELS.warehouse,
    statusLabel: "Redevelopment",
  },
  legal: {
    title: "Legal Manager Dashboard",
    subtitle: "Review supplier documentation, RFQ legal requirements, contracts and electronic signatures.",
    roleLabel: ROLE_LABELS.legal,
    statusLabel: "Legal",
  },
  department: {
    title: "Department User Dashboard",
    subtitle: "Create and track your material requests",
    roleLabel: ROLE_LABELS.department,
    statusLabel: "Department User",
  },
  department_head: {
    title: "Department Head Dashboard",
    subtitle: "Review department requirements and manage material requests",
    roleLabel: ROLE_LABELS.department_head,
    statusLabel: "Department Head",
  },
  executive: {
    title: "Executive Intake Dashboard",
    subtitle: "Enterprise Business Intake executive analytics",
    roleLabel: ROLE_LABELS.executive,
    statusLabel: "Executive",
  },
  manufacturing: {
    title: "Manufacturing Dashboard",
    subtitle: "Manage Bills of Materials and finished products",
    roleLabel: ROLE_LABELS.manufacturing,
    statusLabel: "Manufacturing",
  },
  engineer: {
    title: "Engineering Change Requests",
    subtitle: "Create, track and manage your engineering change requests.",
    roleLabel: ROLE_LABELS.engineer,
    statusLabel: "Engineering",
  },
  engineering: {
    title: "Engineering Review",
    subtitle: "Review technical feasibility and engineering impact of change requests.",
    roleLabel: ROLE_LABELS.engineering,
    statusLabel: "Engineering Manager",
  },
  operations: {
    title: "Operations Review",
    subtitle: "Review manufacturing, plant, tooling and capacity impact of engineering changes.",
    roleLabel: ROLE_LABELS.operations,
    statusLabel: "Operations Manager",
  },
  quality: {
    title: "Quality Review",
    subtitle: "Review quality, validation, PPAP and supplier quality requirements.",
    roleLabel: ROLE_LABELS.quality,
    statusLabel: "Quality Manager",
  },
  program_manager: {
    title: "Program Review",
    subtitle: "Review program impact, timing, milestones and customer requirements.",
    roleLabel: ROLE_LABELS.program_manager,
    statusLabel: "Program Manager",
  },
  crm_manager: {
    title: "CRM Dashboard",
    subtitle: "Manage leads, opportunities, sales pipeline and customer relationships.",
    roleLabel: ROLE_LABELS.crm_manager,
    statusLabel: "CRM Manager",
  },
};

/** Supplier portal dashboard copy (separate auth surface). */
export const SUPPLIER_DASHBOARD_CONFIG: RoleDashboardConfig = {
  title: "Supplier Dashboard",
  subtitle: "Manage quotations, orders and payments",
  roleLabel: "Supplier",
  statusLabel: "Supplier Portal",
};

const EXECUTIVE_LAYOUT_BY_ROLE: Record<string, ExecutiveDashboardLayout> = {
  admin: {
    kpiKeys: EXECUTIVE_KPI_KEYS,
    quickActions: ADMIN_QUICK_ACTIONS,
    showSpendCharts: true,
    showActivity: true,
    activityTitle: "Recent Procurement Activity",
    activityTypes: "all",
    showTopSuppliers: true,
    showSavings: true,
    showAlerts: true,
  },
  procurement: {
    kpiKeys: PROCUREMENT_KPI_KEYS,
    quickActions: PROCUREMENT_QUICK_ACTIONS,
    showSpendCharts: true,
    showActivity: true,
    activityTitle: "Recent Procurement Activity",
    activityTypes: ["rfq", "po"],
    showTopSuppliers: true,
    showSavings: true,
    showAlerts: true,
  },
  procurement_team: {
    // Operational PO KPIs are rendered by ProcurementTeamDashboard (not this layout).
    kpiKeys: ["openPos", "pendingInvoices"],
    quickActions: PROCUREMENT_TEAM_QUICK_ACTIONS,
    showSpendCharts: false,
    showActivity: false,
    activityTitle: "Recent Purchase Order Activity",
    activityTypes: ["po"],
    showTopSuppliers: false,
    showSavings: false,
    showAlerts: false,
  },
  finance: {
    kpiKeys: FINANCE_KPI_KEYS,
    quickActions: FINANCE_QUICK_ACTIONS,
    showSpendCharts: true,
    showActivity: true,
    activityTitle: "Recent Financial Activity",
    activityTypes: ["invoice", "payment"],
    showTopSuppliers: false,
    showSavings: false,
    showAlerts: true,
  },
  finance_executive: {
    kpiKeys: ["pendingApprovals", "totalPayments"] as ExecutiveKpiKey[],
    quickActions: [
      { id: "create-budget", label: "Create Budget", to: "/budget/create", icon: Wallet },
      { id: "my-budgets", label: "My Budgets", to: "/budget/my-budgets", icon: ClipboardCheck },
    ],
    showSpendCharts: false,
    showActivity: false,
    activityTitle: "Budget Activity",
    activityTypes: [],
    showTopSuppliers: false,
    showSavings: false,
    showAlerts: false,
  },
  executive: {
    kpiKeys: EXECUTIVE_KPI_KEYS,
    quickActions: ADMIN_QUICK_ACTIONS,
    showSpendCharts: true,
    showActivity: true,
    activityTitle: "Executive Activity",
    activityTypes: "all",
    showTopSuppliers: true,
    showSavings: true,
    showAlerts: true,
  },
};

export function getDashboardConfig(role: AppRole): RoleDashboardConfig {
  return DASHBOARD_BY_ROLE[role] ?? DASHBOARD_BY_ROLE.admin;
}

export function getExecutiveDashboardLayout(
  role: Exclude<AppRole, "warehouse" | "legal" | "department" | "manufacturing">,
): ExecutiveDashboardLayout {
  return (EXECUTIVE_LAYOUT_BY_ROLE as Record<string, ExecutiveDashboardLayout>)[role] ?? EXECUTIVE_LAYOUT_BY_ROLE.admin;
}

export function filterActivityByRole(
  items: ActivityFeedItem[],
  role: Exclude<AppRole, "warehouse" | "legal" | "department" | "manufacturing">,
): ActivityFeedItem[] {
  const { activityTypes } = getExecutiveDashboardLayout(role);
  if (activityTypes === "all") return items;
  const allowed = new Set(activityTypes);
  return items.filter((item) => allowed.has(item.type));
}
