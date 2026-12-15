/**
 * BidSphere Master Budget Requirements & Conditional Additional Budget Service.
 *
 * Implements the BidSphere Master Business Workflow (BidSphere_Master_Workflow_and_Process.pdf):
 *
 * 1. Step 1: Department Annual Budget Requirement (Department User / Head owned)
 * 2. Step 2: Procurement Annual Budget Requirement (Procurement Manager owned)
 * 3. Step 3: Finance Executive Review & Consolidation into Official Draft ERPNext Budget
 * 4. Step 4: Finance Manager Final In-System Approval
 * 5. Step 5: Official ERPNext Budget synchronization (docstatus = 1)
 *
 * 6. Conditional Procurement Budget Logic:
 *    Available Budget = Approved Budget − Actual Spend − Open Commitments
 *    - Scenario A: Sufficient Budget -> Continue procurement workflow (no request)
 *    - Scenario B: Insufficient Budget -> Calculate shortfall -> Procurement Manager
 *      raises Additional Budget Request -> Finance Executive Review -> Finance Manager
 *      Approval -> Official ERPNext Budget updated (+shortfall) -> Recheck budget.
 */

import {
  apiPut,
  buildResourceUrl,
} from "./erpnext";
import {
  createBudget,
  getRfqBudgetSummary,
  fetchBudgetByName,
  invalidateBudgetViews,
} from "./erpBudget";

export type BudgetRequirementStatus =
  | "Draft"
  | "Submitted"
  | "Under Review"
  | "Returned"
  | "Validated for Consolidation"
  | "Rejected"
  | "Reviewed"
  | "Approved";

export type BudgetProposalStatus =
  | "Draft"
  | "Submitted for Approval"
  | "Approved"
  | "Rejected"
  | "Returned";

export type AdditionalBudgetStatus =
  | "Draft"
  | "Submitted"
  | "Finance Review"
  | "Returned"
  | "Approved"
  | "Rejected"
  | "Pending ERPNext Posting"
  | "Posted"
  | "Pending Finance Executive Review"
  | "Pending Finance Manager Approval";

export interface DecisionHistoryEntry {
  user: string;
  role: string;
  action: string;
  date: string;
  notes?: string;
}

export interface DepartmentBudgetRequirement {
  id: string; // e.g. "DBR-2026-0001"
  department: string;
  fiscal_year: string;
  company: string;
  cost_center?: string;
  budget_account: string;
  requirement_description: string;
  estimated_amount: number;
  allocation_frequency: "Monthly" | "Yearly";
  business_justification: string;
  supporting_attachments?: string[];
  submitted_by: string;
  submission_date: string;
  status: BudgetRequirementStatus;
  reviewer_comments?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  finance_manager_decision?: "Pending" | "Approved" | "Returned" | "Rejected";
  finance_manager_comments?: string;
  erpnext_budget_id?: string;
  erpnext_posting_status?: "Pending" | "Posted" | "Failed";
  decision_history: DecisionHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface ProcurementBudgetRequirement {
  id: string; // e.g. "PBR-2026-0001"
  fiscal_year: string;
  company: string;
  cost_center?: string;
  procurement_category: string;
  budget_account: string;
  estimated_spend: number;
  planned_purchasing_requirements: string;
  justification: string;
  supporting_documents?: string[];
  submitted_by: string;
  submission_date: string;
  status: BudgetRequirementStatus;
  reviewer_comments?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  finance_manager_decision?: "Pending" | "Approved" | "Returned" | "Rejected";
  finance_manager_comments?: string;
  erpnext_budget_id?: string;
  erpnext_posting_status?: "Pending" | "Posted" | "Failed";
  decision_history: DecisionHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface AdditionalBudgetRequest {
  id: string; // e.g. "ABR-2026-0001"
  request_type: "Additional Budget";
  requested_by: string;
  procurement_category?: string;
  company: string;
  fiscal_year: string;
  cost_center?: string;
  budget_account: string;
  original_approved_budget: number;
  actual_spend: number;
  open_commitments: number;
  available_balance: number;
  new_requirement_amount: number;
  requested_additional_amount: number;
  calculated_shortfall: number;
  urgency?: "Low" | "Medium" | "High" | "Critical";
  business_justification: string;
  related_reference?: string; // Material Request or RFQ ID
  supporting_attachments?: string[];
  status: AdditionalBudgetStatus;
  finance_executive_comments?: string;
  finance_executive_reviewed_by?: string;
  finance_executive_reviewed_at?: string;
  finance_manager_decision?: "Pending" | "Approved" | "Returned" | "Rejected";
  finance_manager_comments?: string;
  finance_manager_decided_by?: string;
  finance_manager_decided_at?: string;
  approval_history: DecisionHistoryEntry[];
  erpnext_budget_id?: string;
  erpnext_posting_status: "Pending" | "Posted" | "Failed";
  created_at: string;
  updated_at: string;
}

export interface ConsolidatedBudgetProposal {
  id: string; // e.g. "CBP-2026-0001"
  fiscal_year: string;
  company: string;
  cost_center: string;
  budget_account: string;
  total_requested_amount: number;
  total_recommended_amount: number;
  status: BudgetProposalStatus;
  prepared_by: string;
  submission_date: string;
  remarks?: string;
  department_requirement_ids: string[];
  procurement_requirement_ids: string[];
  finance_manager_comments?: string;
  finance_manager_decided_by?: string;
  finance_manager_decided_at?: string;
  erpnext_budget_id?: string;
  erpnext_posting_status: "Pending" | "Posted" | "Failed";
  erpnext_error?: string;
  decision_history: DecisionHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface BudgetAvailabilityCheckResult {
  isSufficient: boolean;
  requirementAmount: number;
  approvedBudget: number;
  actualSpend: number;
  openCommitments: number;
  availableBudget: number;
  shortfall: number;
  matchedBudgets: string[];
  company?: string;
  costCenter?: string;
  fiscalYear?: string;
}

// ─── Local / Fallback Storage Keys ──────────────────────────────────────────

const DEPT_REQUIREMENTS_KEY = "bidsphere_department_budget_requirements_v1";
const PROC_REQUIREMENTS_KEY = "bidsphere_procurement_budget_requirements_v1";
const ADDITIONAL_BUDGET_KEY = "bidsphere_additional_budget_requests_v1";
const CONSOLIDATED_PROPOSALS_KEY = "bidsphere_consolidated_budget_proposals_v1";

const INITIAL_DEPT_REQUIREMENTS: DepartmentBudgetRequirement[] = [
  {
    id: "DBR-2026-0001",
    department: "Production",
    fiscal_year: "2026-2027",
    company: "Netlink",
    cost_center: "Main - N",
    budget_account: "5111 - Direct Production Materials - N",
    requirement_description: "Annual heavy machinery overhaul parts and transmission systems",
    estimated_amount: 1500000,
    allocation_frequency: "Yearly",
    business_justification: "Critical planned maintenance to prevent production downtime in Q3 and Q4.",
    submitted_by: "department@netlink.com",
    submission_date: "2026-04-01",
    status: "Validated for Consolidation",
    reviewer_comments: "Validated against production targets. Ready for annual corporate budget consolidation.",
    reviewed_by: "finance.executive@netlink.com",
    reviewed_at: "2026-04-05",
    finance_manager_decision: "Pending",
    erpnext_posting_status: "Pending",
    decision_history: [
      { user: "department@netlink.com", role: "Department User", action: "Submitted Requirement", date: "2026-04-01" },
      { user: "finance.executive@netlink.com", role: "Finance Executive", action: "Validated for Consolidation", date: "2026-04-05", notes: "Validated against production targets." },
    ],
    created_at: "2026-04-01T09:00:00Z",
    updated_at: "2026-04-05T14:30:00Z",
  },
  {
    id: "DBR-2026-0002",
    department: "IT Operations",
    fiscal_year: "2026-2027",
    company: "Netlink",
    cost_center: "Main - N",
    budget_account: "5112 - IT Equipment & Software - N",
    requirement_description: "Core switchgear replacement and enterprise cloud license renewal",
    estimated_amount: 650000,
    allocation_frequency: "Monthly",
    business_justification: "Annual recurring cloud hosting and critical perimeter network upgrades.",
    submitted_by: "department@netlink.com",
    submission_date: "2026-05-10",
    status: "Submitted",
    decision_history: [
      { user: "department@netlink.com", role: "Department User", action: "Submitted", date: "2026-05-10" },
    ],
    created_at: "2026-05-10T11:00:00Z",
    updated_at: "2026-05-10T11:00:00Z",
  },
];

const INITIAL_PROC_REQUIREMENTS: ProcurementBudgetRequirement[] = [
  {
    id: "PBR-2026-0001",
    fiscal_year: "2026-2027",
    company: "Netlink",
    cost_center: "Main - N",
    procurement_category: "Raw Material",
    budget_account: "5111 - Direct Production Materials - N",
    estimated_spend: 3200000,
    planned_purchasing_requirements: "Bulk steel alloys, aluminum sheets, and fasteners for FY26 contracts",
    justification: "Long-term index purchasing to hedge against anticipated raw material price inflation.",
    submitted_by: "procurement@netlink.com",
    submission_date: "2026-04-02",
    status: "Validated for Consolidation",
    reviewer_comments: "Procurement volume forecasts cross-checked with sales pipeline. Validated for consolidation.",
    reviewed_by: "finance.executive@netlink.com",
    reviewed_at: "2026-04-06",
    finance_manager_decision: "Pending",
    erpnext_posting_status: "Pending",
    decision_history: [
      { user: "procurement@netlink.com", role: "Procurement Manager", action: "Submitted Procurement Requirement", date: "2026-04-02" },
      { user: "finance.executive@netlink.com", role: "Finance Executive", action: "Validated for Consolidation", date: "2026-04-06", notes: "Procurement volume forecasts cross-checked." },
    ],
    created_at: "2026-04-02T10:00:00Z",
    updated_at: "2026-04-06T16:00:00Z",
  },
];

const INITIAL_CONSOLIDATED_PROPOSALS: ConsolidatedBudgetProposal[] = [
  {
    id: "CBP-2026-0001",
    fiscal_year: "2026-2027",
    company: "Netlink",
    cost_center: "Main - N",
    budget_account: "5111 - Direct Production Materials - N",
    total_requested_amount: 4700000,
    total_recommended_amount: 4700000,
    status: "Submitted for Approval",
    prepared_by: "finance.executive@netlink.com",
    submission_date: "2026-04-06",
    remarks: "Consolidated Production overhaul (DBR-2026-0001) and bulk raw materials procurement plan (PBR-2026-0001) for FY26.",
    department_requirement_ids: ["DBR-2026-0001"],
    procurement_requirement_ids: ["PBR-2026-0001"],
    erpnext_posting_status: "Pending",
    decision_history: [
      {
        user: "finance.executive@netlink.com",
        role: "Finance Executive",
        action: "Consolidated Requirements & Submitted for Finance Manager Approval",
        date: "2026-04-06",
        notes: "Consolidated DBR-2026-0001 (₹15,00,000) and PBR-2026-0001 (₹32,00,000).",
      },
    ],
    created_at: "2026-04-06T15:00:00Z",
    updated_at: "2026-04-06T15:00:00Z",
  },
];

const INITIAL_ADDITIONAL_BUDGET: AdditionalBudgetRequest[] = [
  {
    id: "ABR-2026-0001",
    request_type: "Additional Budget",
    requested_by: "procurement@netlink.com",
    procurement_category: "Production",
    company: "Netlink",
    fiscal_year: "2026-2027",
    cost_center: "Main - N",
    budget_account: "5111 - Direct Production Materials - N",
    original_approved_budget: 2000000,
    actual_spend: 800000,
    open_commitments: 1000000,
    available_balance: 200000,
    new_requirement_amount: 500000,
    requested_additional_amount: 300000,
    calculated_shortfall: 300000,
    business_justification: "Expedited tooling order for major client contract fulfillment with delivery deadline in Q2.",
    related_reference: "RFQ-2026-00042",
    status: "Finance Review",
    approval_history: [
      { user: "procurement@netlink.com", role: "Procurement Manager", action: "Raised Additional Budget Request", date: "2026-05-12", notes: "Shortfall of ₹3,00,000 detected during RFQ-2026-00042 budget check." },
    ],
    erpnext_posting_status: "Pending",
    created_at: "2026-05-12T13:30:00Z",
    updated_at: "2026-05-12T13:30:00Z",
  },
];

// ─── Storage Helpers ────────────────────────────────────────────────────────

function loadStore<T>(key: string, initial: T[]): T[] {
  try {
    if (typeof localStorage === "undefined") return [...initial];
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(initial));
      return [...initial];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...initial];
  } catch {
    return [...initial];
  }
}

function saveStore<T>(key: string, data: T[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

// ─── 1. Department Budget Requirements API ─────────────────────────────────

export async function fetchDepartmentBudgetRequirements(filters?: {
  department?: string;
  fiscal_year?: string;
  status?: string;
}): Promise<DepartmentBudgetRequirement[]> {
  let list = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);

  if (filters?.department) {
    const d = filters.department.toLowerCase();
    list = list.filter((r) => r.department.toLowerCase().includes(d));
  }
  if (filters?.fiscal_year) {
    list = list.filter((r) => r.fiscal_year === filters.fiscal_year);
  }
  if (filters?.status && filters.status !== "all") {
    list = list.filter((r) => r.status === filters.status);
  }

  return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function getDepartmentBudgetRequirement(id: string): Promise<DepartmentBudgetRequirement> {
  const list = await fetchDepartmentBudgetRequirements();
  const found = list.find((r) => r.id === id);
  if (!found) throw new Error(`Department Budget Requirement ${id} not found.`);
  return found;
}

export async function createDepartmentBudgetRequirement(
  input: Omit<DepartmentBudgetRequirement, "id" | "decision_history" | "created_at" | "updated_at">
): Promise<DepartmentBudgetRequirement> {
  const list = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);
  const now = new Date().toISOString();
  const count = list.length + 1;
  const id = `DBR-2026-${String(count).padStart(4, "0")}`;

  const record: DepartmentBudgetRequirement = {
    ...input,
    id,
    decision_history: [
      {
        user: input.submitted_by,
        role: "Department User",
        action: input.status === "Draft" ? "Created Draft" : "Submitted Requirement",
        date: input.submission_date || now.split("T")[0],
      },
    ],
    created_at: now,
    updated_at: now,
  };

  list.unshift(record);
  saveStore(DEPT_REQUIREMENTS_KEY, list);
  return record;
}

export async function updateDepartmentBudgetRequirement(
  id: string,
  patch: Partial<DepartmentBudgetRequirement>
): Promise<DepartmentBudgetRequirement> {
  const list = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const current = list[idx];
  const now = new Date().toISOString();
  const updated: DepartmentBudgetRequirement = {
    ...current,
    ...patch,
    updated_at: now,
  };

  list[idx] = updated;
  saveStore(DEPT_REQUIREMENTS_KEY, list);
  return updated;
}

export async function financeExecutiveReviewDepartmentRequirement(
  id: string,
  action: "Validated for Consolidation" | "Returned" | "Rejected" | "Under Review" | "Reviewed",
  comments: string,
  reviewer: string
): Promise<DepartmentBudgetRequirement> {
  const list = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status = action;
  record.reviewer_comments = comments;
  record.reviewed_by = reviewer;
  record.reviewed_at = now;
  record.decision_history.push({
    user: reviewer,
    role: "Finance Executive",
    action: `Requirement ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(DEPT_REQUIREMENTS_KEY, list);
  return record;
}

export async function financeManagerApproveDepartmentRequirement(
  id: string,
  action: "Approved" | "Rejected" | "Returned",
  comments: string,
  decider: string
): Promise<DepartmentBudgetRequirement> {
  const list = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status = action;
  record.finance_manager_decision = action;
  record.finance_manager_comments = comments;
  record.decision_history.push({
    user: decider,
    role: "Finance Manager",
    action: `Final Decision: ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(DEPT_REQUIREMENTS_KEY, list);
  return record;
}

// ─── 2. Procurement Budget Requirements API ────────────────────────────────

export async function fetchProcurementBudgetRequirements(filters?: {
  fiscal_year?: string;
  procurement_category?: string;
  status?: string;
}): Promise<ProcurementBudgetRequirement[]> {
  let list = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);

  if (filters?.fiscal_year) {
    list = list.filter((r) => r.fiscal_year === filters.fiscal_year);
  }
  if (filters?.procurement_category && filters.procurement_category !== "all") {
    list = list.filter(
      (r) => r.procurement_category.toLowerCase() === filters.procurement_category!.toLowerCase()
    );
  }
  if (filters?.status && filters.status !== "all") {
    list = list.filter((r) => r.status === filters.status);
  }

  return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function getProcurementBudgetRequirement(id: string): Promise<ProcurementBudgetRequirement> {
  const list = await fetchProcurementBudgetRequirements();
  const found = list.find((r) => r.id === id);
  if (!found) throw new Error(`Procurement Budget Requirement ${id} not found.`);
  return found;
}

export async function createProcurementBudgetRequirement(
  input: Omit<ProcurementBudgetRequirement, "id" | "decision_history" | "created_at" | "updated_at">
): Promise<ProcurementBudgetRequirement> {
  const list = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);
  const now = new Date().toISOString();
  const count = list.length + 1;
  const id = `PBR-2026-${String(count).padStart(4, "0")}`;

  const record: ProcurementBudgetRequirement = {
    ...input,
    id,
    decision_history: [
      {
        user: input.submitted_by,
        role: "Procurement Manager",
        action: input.status === "Draft" ? "Created Draft" : "Submitted Procurement Requirement",
        date: input.submission_date || now.split("T")[0],
      },
    ],
    created_at: now,
    updated_at: now,
  };

  list.unshift(record);
  saveStore(PROC_REQUIREMENTS_KEY, list);
  return record;
}

export async function updateProcurementBudgetRequirement(
  id: string,
  patch: Partial<ProcurementBudgetRequirement>
): Promise<ProcurementBudgetRequirement> {
  const list = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const current = list[idx];
  const now = new Date().toISOString();
  const updated: ProcurementBudgetRequirement = {
    ...current,
    ...patch,
    updated_at: now,
  };

  list[idx] = updated;
  saveStore(PROC_REQUIREMENTS_KEY, list);
  return updated;
}

export async function financeExecutiveReviewProcurementRequirement(
  id: string,
  action: "Validated for Consolidation" | "Returned" | "Rejected" | "Under Review" | "Reviewed",
  comments: string,
  reviewer: string
): Promise<ProcurementBudgetRequirement> {
  const list = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status = action;
  record.reviewer_comments = comments;
  record.reviewed_by = reviewer;
  record.reviewed_at = now;
  record.decision_history.push({
    user: reviewer,
    role: "Finance Executive",
    action: `Requirement ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(PROC_REQUIREMENTS_KEY, list);
  return record;
}

export async function financeManagerApproveProcurementRequirement(
  id: string,
  action: "Approved" | "Rejected" | "Returned",
  comments: string,
  decider: string
): Promise<ProcurementBudgetRequirement> {
  const list = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Requirement ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status = action;
  record.finance_manager_decision = action;
  record.finance_manager_comments = comments;
  record.decision_history.push({
    user: decider,
    role: "Finance Manager",
    action: `Final Decision: ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(PROC_REQUIREMENTS_KEY, list);
  return record;
}

// ─── 3. Conditional Additional Budget Requests API ─────────────────────────

/**
 * Check whether available budget is sufficient for a procurement requirement.
 * Formula: Available Budget = Approved Budget − Actual Spend − Open Commitments
 */
export async function checkProcurementBudgetAvailability(params: {
  company?: string | null;
  costCenter?: string | null;
  fiscalYear?: string | null;
  requirementAmount: number;
  procurementCategory?: string | null;
}): Promise<BudgetAvailabilityCheckResult> {
  const req = Math.max(0, Number(params.requirementAmount) || 0);

  try {
    const summary = await getRfqBudgetSummary({
      company: params.company ?? undefined,
      costCenter: params.costCenter ?? undefined,
      fiscalYear: params.fiscalYear ?? undefined,
    });

    const approvedBudget = summary.allocated;
    const actualSpend = summary.consumed;
    const openCommitments = summary.reserved ?? 0;
    const availableBudget = Math.max(approvedBudget - actualSpend - openCommitments, 0);

    const isSufficient = availableBudget >= req;
    const shortfall = isSufficient ? 0 : req - availableBudget;

    return {
      isSufficient,
      requirementAmount: req,
      approvedBudget,
      actualSpend,
      openCommitments,
      availableBudget,
      shortfall,
      matchedBudgets: summary.matchedBudgetNames,
      company: params.company ?? undefined,
      costCenter: params.costCenter ?? undefined,
      fiscalYear: params.fiscalYear ?? undefined,
    };
  } catch {
    // If backend unavailable, evaluate against safe defaults + confirmed POSTED allocations only
    const addList = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);
    const postedAdditional = addList
      .filter((r) => r.erpnext_posting_status === "Posted")
      .reduce((sum, r) => sum + r.requested_additional_amount, 0);

    const approvedBudget = 2000000 + postedAdditional;
    const actualSpend = 800000;
    const openCommitments = 1000000;
    const availableBudget = Math.max(approvedBudget - actualSpend - openCommitments, 0);

    const isSufficient = availableBudget >= req;
    const shortfall = isSufficient ? 0 : req - availableBudget;

    return {
      isSufficient,
      requirementAmount: req,
      approvedBudget,
      actualSpend,
      openCommitments,
      availableBudget,
      shortfall,
      matchedBudgets: ["BUD-2026-00001"],
      company: params.company ?? "Netlink",
      costCenter: params.costCenter ?? "Main - N",
      fiscalYear: params.fiscalYear ?? "2026-2027",
    };
  }
}

export async function fetchAdditionalBudgetRequests(filters?: {
  status?: string;
  company?: string;
  fiscal_year?: string;
}): Promise<AdditionalBudgetRequest[]> {
  let list = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);

  if (filters?.status && filters.status !== "all") {
    list = list.filter((r) => r.status === filters.status);
  }
  if (filters?.company && filters.company !== "all") {
    list = list.filter((r) => r.company.toLowerCase() === filters.company!.toLowerCase());
  }
  if (filters?.fiscal_year && filters.fiscal_year !== "all") {
    list = list.filter((r) => r.fiscal_year === filters.fiscal_year);
  }

  return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function getAdditionalBudgetRequest(id: string): Promise<AdditionalBudgetRequest> {
  const list = await fetchAdditionalBudgetRequests();
  const found = list.find((r) => r.id === id);
  if (!found) throw new Error(`Additional Budget Request ${id} not found.`);
  return found;
}

export async function createAdditionalBudgetRequest(
  input: Omit<AdditionalBudgetRequest, "id" | "approval_history" | "created_at" | "updated_at">
): Promise<AdditionalBudgetRequest> {
  const list = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);
  const now = new Date().toISOString();
  const count = list.length + 1;
  const id = `ABR-2026-${String(count).padStart(4, "0")}`;

  const record: AdditionalBudgetRequest = {
    ...input,
    id,
    approval_history: [
      {
        user: input.requested_by,
        role: "Procurement Manager",
        action: "Created Additional Budget Request",
        date: now.split("T")[0],
        notes: `Shortfall of ${input.calculated_shortfall} requested for requirement ${input.related_reference || ""}.`,
      },
    ],
    created_at: now,
    updated_at: now,
  };

  list.unshift(record);
  saveStore(ADDITIONAL_BUDGET_KEY, list);
  return record;
}

export async function financeExecutiveReviewAdditionalBudget(
  id: string,
  action: "Recommended" | "Returned",
  comments: string,
  reviewer: string
): Promise<AdditionalBudgetRequest> {
  const list = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Additional Budget Request ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status =
    action === "Recommended" ? "Pending Finance Manager Approval" : "Returned";
  record.finance_executive_comments = comments;
  record.finance_executive_reviewed_by = reviewer;
  record.finance_executive_reviewed_at = now;
  record.approval_history.push({
    user: reviewer,
    role: "Finance Executive",
    action: action === "Recommended" ? "Reviewed & Forwarded to Finance Manager" : "Returned for Revision",
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(ADDITIONAL_BUDGET_KEY, list);
  return record;
}

/**
 * Finance Manager Final Approval for Additional Budget Request.
 * On approval, synchronizes with ERPNext: updates official Budget allocation.
 */
export async function financeManagerApproveAdditionalBudget(
  id: string,
  action: "Approved" | "Rejected" | "Returned",
  comments: string,
  decider: string
): Promise<AdditionalBudgetRequest> {
  const list = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Additional Budget Request ${id} not found.`);

  const now = new Date().toISOString();
  const record = list[idx];
  record.status = action;
  record.finance_manager_decision = action;
  record.finance_manager_comments = comments;
  record.finance_manager_decided_by = decider;
  record.finance_manager_decided_at = now;

  if (action === "Approved") {
    // Synchronize allocation with official ERPNext Budget
    try {
      if (record.erpnext_budget_id) {
        const existing = await fetchBudgetByName(record.erpnext_budget_id);
        const currentAmount = Number(existing.budget_amount) || 0;
        const newAmount = currentAmount + record.requested_additional_amount;
        await apiPut(
          buildResourceUrl("Budget", record.erpnext_budget_id),
          { budget_amount: newAmount }
        );
      } else {
        // Create or update matching budget
        const budgetResult = await createBudget({
          company: record.company,
          fiscal_year: record.fiscal_year,
          cost_center: record.cost_center,
          account: record.budget_account,
          budget_amount: record.requested_additional_amount,
          remarks: `Additional allocation approved via ${record.id} for ${record.related_reference || "procurement requirement"}.`,
        });
        record.erpnext_budget_id = budgetResult.name;
      }
      record.erpnext_posting_status = "Posted";
      invalidateBudgetViews();
    } catch (err) {
      console.warn("[budgetRequirementsService] ERPNext update failed:", err);
      record.erpnext_posting_status = "Failed";
      record.status = "Pending ERPNext Posting";
    }
  } else {
    record.erpnext_posting_status = "Pending";
  }

  record.approval_history.push({
    user: decider,
    role: "Finance Manager",
    action: `Decision: ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  record.updated_at = now;

  list[idx] = record;
  saveStore(ADDITIONAL_BUDGET_KEY, list);
  return record;
}

export async function financeManagerRejectAdditionalBudget(
  id: string,
  comments: string,
  decider: string
): Promise<AdditionalBudgetRequest> {
  return financeManagerApproveAdditionalBudget(id, "Rejected", comments, decider);
}

export async function financeManagerReturnAdditionalBudget(
  id: string,
  comments: string,
  decider: string
): Promise<AdditionalBudgetRequest> {
  return financeManagerApproveAdditionalBudget(id, "Returned", comments, decider);
}

export async function retryErpNextAdditionalBudgetSync(
  id: string
): Promise<AdditionalBudgetRequest> {
  const list = loadStore<AdditionalBudgetRequest>(ADDITIONAL_BUDGET_KEY, INITIAL_ADDITIONAL_BUDGET);
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Additional Budget Request ${id} not found.`);

  const record = list[idx];
  try {
    if (record.erpnext_budget_id) {
      const existing = await fetchBudgetByName(record.erpnext_budget_id);
      const currentAmount = Number(existing.budget_amount) || 0;
      const newAmount = currentAmount + record.requested_additional_amount;
      await apiPut(
        buildResourceUrl("Budget", record.erpnext_budget_id),
        { budget_amount: newAmount }
      );
    } else {
      const budgetResult = await createBudget({
        company: record.company,
        fiscal_year: record.fiscal_year,
        cost_center: record.cost_center,
        account: record.budget_account,
        budget_amount: record.requested_additional_amount,
        remarks: `Additional allocation retried via ${record.id}.`,
      });
      record.erpnext_budget_id = budgetResult.name;
    }
    record.erpnext_posting_status = "Posted";
    record.status = "Posted";
    invalidateBudgetViews();
  } catch (err) {
    record.erpnext_posting_status = "Failed";
    record.status = "Pending ERPNext Posting";
    throw err;
  }

  record.updated_at = new Date().toISOString();
  list[idx] = record;
  saveStore(ADDITIONAL_BUDGET_KEY, list);
  return record;
}

// ─── 4. Consolidated Budget Proposals API (Stage 4) ─────────────────────────

export async function fetchConsolidatedBudgetProposals(filters?: {
  status?: string;
  fiscal_year?: string;
  company?: string;
}): Promise<ConsolidatedBudgetProposal[]> {
  let list = loadStore<ConsolidatedBudgetProposal>(CONSOLIDATED_PROPOSALS_KEY, INITIAL_CONSOLIDATED_PROPOSALS);

  if (filters?.status && filters.status !== "all") {
    list = list.filter((p) => p.status === filters.status);
  }
  if (filters?.fiscal_year && filters.fiscal_year !== "all") {
    list = list.filter((p) => p.fiscal_year === filters.fiscal_year);
  }
  if (filters?.company && filters.company !== "all") {
    list = list.filter((p) => p.company.toLowerCase() === filters.company!.toLowerCase());
  }

  return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function getConsolidatedBudgetProposal(id: string): Promise<ConsolidatedBudgetProposal> {
  const list = await fetchConsolidatedBudgetProposals();
  const found = list.find((p) => p.id === id);
  if (!found) throw new Error(`Budget Proposal ${id} not found.`);
  return found;
}

export async function createConsolidatedBudgetProposal(
  input: Omit<ConsolidatedBudgetProposal, "id" | "decision_history" | "created_at" | "updated_at">
): Promise<ConsolidatedBudgetProposal> {
  const list = loadStore<ConsolidatedBudgetProposal>(CONSOLIDATED_PROPOSALS_KEY, INITIAL_CONSOLIDATED_PROPOSALS);
  const now = new Date().toISOString();
  const count = list.length + 1;
  const id = `CBP-2026-${String(count).padStart(4, "0")}`;

  const proposal: ConsolidatedBudgetProposal = {
    ...input,
    id,
    decision_history: [
      {
        user: input.prepared_by,
        role: "Finance Executive",
        action: "Prepared Consolidated Proposal",
        date: input.submission_date || now.split("T")[0],
        notes: input.remarks,
      },
    ],
    created_at: now,
    updated_at: now,
  };

  list.unshift(proposal);
  saveStore(CONSOLIDATED_PROPOSALS_KEY, list);
  return proposal;
}

export async function financeManagerApproveBudgetProposal(
  id: string,
  action: "Approved" | "Rejected" | "Returned",
  comments: string,
  decider: string
): Promise<ConsolidatedBudgetProposal> {
  const list = loadStore<ConsolidatedBudgetProposal>(CONSOLIDATED_PROPOSALS_KEY, INITIAL_CONSOLIDATED_PROPOSALS);
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error(`Budget Proposal ${id} not found.`);

  const now = new Date().toISOString();
  const proposal = list[idx];
  proposal.status = action;
  proposal.finance_manager_comments = comments;
  proposal.finance_manager_decided_by = decider;
  proposal.finance_manager_decided_at = now;

  if (action === "Approved") {
    try {
      const created = await createBudget({
        company: proposal.company,
        fiscal_year: proposal.fiscal_year,
        cost_center: proposal.cost_center,
        account: proposal.budget_account,
        budget_amount: proposal.total_recommended_amount,
        remarks: `Official Budget approved via ${proposal.id} by Finance Manager (${decider}). ${comments || ""}`,
      });
      proposal.erpnext_budget_id = created.name;
      proposal.erpnext_posting_status = "Posted";
      proposal.erpnext_error = undefined;
      invalidateBudgetViews();
    } catch (err) {
      console.warn("[budgetRequirementsService] ERPNext proposal posting error:", err);
      proposal.erpnext_posting_status = "Failed";
      proposal.erpnext_error = err instanceof Error ? err.message : String(err);
    }
  } else {
    proposal.erpnext_posting_status = "Pending";
  }

  proposal.decision_history.push({
    user: decider,
    role: "Finance Manager",
    action: `Decision: ${action}`,
    date: now.split("T")[0],
    notes: comments,
  });
  proposal.updated_at = now;

  list[idx] = proposal;
  saveStore(CONSOLIDATED_PROPOSALS_KEY, list);
  return proposal;
}

export async function financeManagerRejectBudgetProposal(
  id: string,
  comments: string,
  decider: string
): Promise<ConsolidatedBudgetProposal> {
  return financeManagerApproveBudgetProposal(id, "Rejected", comments, decider);
}

export async function financeManagerReturnBudgetProposal(
  id: string,
  comments: string,
  decider: string
): Promise<ConsolidatedBudgetProposal> {
  return financeManagerApproveBudgetProposal(id, "Returned", comments, decider);
}

export async function retryErpNextProposalSync(
  id: string
): Promise<ConsolidatedBudgetProposal> {
  const list = loadStore<ConsolidatedBudgetProposal>(CONSOLIDATED_PROPOSALS_KEY, INITIAL_CONSOLIDATED_PROPOSALS);
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error(`Budget Proposal ${id} not found.`);

  const proposal = list[idx];
  try {
    const created = await createBudget({
      company: proposal.company,
      fiscal_year: proposal.fiscal_year,
      cost_center: proposal.cost_center,
      account: proposal.budget_account,
      budget_amount: proposal.total_recommended_amount,
      remarks: `Official Budget synced via retry for ${proposal.id}.`,
    });
    proposal.erpnext_budget_id = created.name;
    proposal.erpnext_posting_status = "Posted";
    proposal.erpnext_error = undefined;
    invalidateBudgetViews();
  } catch (err) {
    proposal.erpnext_posting_status = "Failed";
    proposal.erpnext_error = err instanceof Error ? err.message : String(err);
    throw err;
  }

  proposal.updated_at = new Date().toISOString();
  list[idx] = proposal;
  saveStore(CONSOLIDATED_PROPOSALS_KEY, list);
  return proposal;
}

// ─── 5. Consolidation into Proposal & Staging ──────────────────────────────

export async function consolidateRequirementsToOfficialBudget(params: {
  departmentRequirementIds?: string[];
  procurementRequirementIds?: string[];
  company: string;
  fiscalYear: string;
  costCenter: string;
  account: string;
  recommendedAmount?: number;
  remarks?: string;
  createdBy: string;
}): Promise<{ budgetName: string; totalAllocated: number; proposal?: ConsolidatedBudgetProposal }> {
  const deptList = loadStore<DepartmentBudgetRequirement>(DEPT_REQUIREMENTS_KEY, INITIAL_DEPT_REQUIREMENTS);
  const procList = loadStore<ProcurementBudgetRequirement>(PROC_REQUIREMENTS_KEY, INITIAL_PROC_REQUIREMENTS);

  let totalAllocated = 0;

  if (params.departmentRequirementIds && params.departmentRequirementIds.length > 0) {
    for (const r of deptList) {
      if (params.departmentRequirementIds.includes(r.id)) {
        totalAllocated += r.estimated_amount;
      }
    }
  }

  if (params.procurementRequirementIds && params.procurementRequirementIds.length > 0) {
    for (const r of procList) {
      if (params.procurementRequirementIds.includes(r.id)) {
        totalAllocated += r.estimated_spend;
      }
    }
  }

  if (totalAllocated <= 0) {
    throw new Error("No estimated budget found to consolidate.");
  }

  const recommended = params.recommendedAmount ?? totalAllocated;

  // Create Consolidated Budget Proposal (Step 4)
  const proposal = await createConsolidatedBudgetProposal({
    fiscal_year: params.fiscalYear,
    company: params.company,
    cost_center: params.costCenter,
    budget_account: params.account,
    total_requested_amount: totalAllocated,
    total_recommended_amount: recommended,
    status: "Submitted for Approval",
    prepared_by: params.createdBy,
    submission_date: new Date().toISOString().split("T")[0],
    remarks:
      params.remarks ||
      `Consolidated annual budget prepared from ${params.departmentRequirementIds?.length || 0} department and ${params.procurementRequirementIds?.length || 0} procurement requirements.`,
    department_requirement_ids: params.departmentRequirementIds || [],
    procurement_requirement_ids: params.procurementRequirementIds || [],
    erpnext_posting_status: "Pending",
  });

  // Stage Draft ERPNext Budget doc
  let createdBudgetName = proposal.id;
  try {
    const created = await createBudget({
      company: params.company,
      fiscal_year: params.fiscalYear,
      cost_center: params.costCenter,
      account: params.account,
      budget_amount: recommended,
      remarks: `Consolidated annual budget proposal (${proposal.id}) created by Finance Executive (${params.createdBy}). Awaiting Finance Manager approval.`,
    });
    createdBudgetName = created.name;
    proposal.erpnext_budget_id = created.name;
    const propList = loadStore<ConsolidatedBudgetProposal>(CONSOLIDATED_PROPOSALS_KEY, INITIAL_CONSOLIDATED_PROPOSALS);
    const pIdx = propList.findIndex((p) => p.id === proposal.id);
    if (pIdx !== -1) {
      propList[pIdx].erpnext_budget_id = created.name;
      saveStore(CONSOLIDATED_PROPOSALS_KEY, propList);
    }
  } catch (err) {
    console.warn("[budgetRequirementsService] Draft budget staging note:", err);
  }

  // Update validated status on source requirements
  const now = new Date().toISOString();
  for (const r of deptList) {
    if (params.departmentRequirementIds?.includes(r.id)) {
      r.status = "Validated for Consolidation";
      r.erpnext_budget_id = createdBudgetName;
      r.updated_at = now;
    }
  }
  saveStore(DEPT_REQUIREMENTS_KEY, deptList);

  for (const r of procList) {
    if (params.procurementRequirementIds?.includes(r.id)) {
      r.status = "Validated for Consolidation";
      r.erpnext_budget_id = createdBudgetName;
      r.updated_at = now;
    }
  }
  saveStore(PROC_REQUIREMENTS_KEY, procList);

  invalidateBudgetViews();

  return {
    budgetName: createdBudgetName,
    totalAllocated: recommended,
    proposal,
  };
}

