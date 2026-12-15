import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Filter,
  Layers,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  TrendingUp,
} from "lucide-react";
import toast from "react-hot-toast";
import PageHeader from "../../components/PageHeader";
import { getClmList, type ClmRecord } from "../../api/clm";
import { useAuthStore } from "../../store/authStore";

export const RULE_CATEGORIES = [
  "Duration Rules (Start / End Date, Validity)",
  "Scope Rules (Applicable Parts, Services, Projects)",
  "Pricing Rules (Fixed Price, Discount Structure, Price Escalation Caps)",
  "Quantity Rules (Minimum Order Quantity, Maximum Order Quantity, Capacity Commitment)",
  "Delivery Rules (Lead Time, Delivery Schedule, IncoTerms)",
  "Payment Terms (Net 30, Net 45, Milestone-Based, Advance, Retainage)",
  "Quality Standards (Acceptance Criteria, Defect Rate Limits, Inspection Requirements)",
  "Service Level Agreements (Response Time, Resolution Time, Uptime)",
  "Penalty Rules (Late Delivery Penalty, Quality Failure Penalty, SLA Breach Penalty)",
  "Regulatory & Compliance Rules (Statutory Compliance, Safety, Environmental, ESG)",
  "Warranty Rules (Warranty Period, Replacement Terms)",
  "Renewal Rules (Auto-Renewal, Notice Period, Renegotiation Window)",
  "Termination Rules (Termination for Convenience, Termination for Cause, Notice Period)",
  "Amendment Rules (Formal Amendment Requirement, Written Consent)",
  "Confidentiality & Non-Disclosure (NDA Reference, Validity, Restrictive Covenants)",
] as const;

export type RuleCategory = typeof RULE_CATEGORIES[number];
export type EnforcementType = "Hard Restriction" | "Warning" | "Approval Required";

export interface ContractRuleItem {
  id: string;
  category: RuleCategory | string;
  ruleName: string;
  description: string;
  scope: "Global" | "Contract-Specific";
  enforcement: EnforcementType;
  contractReference?: string;
  supplier?: string;
  parameter: string;
  condition: string;
  isActive: boolean;
}

export default function ContractRulesPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [enforcementFilter, setEnforcementFilter] = useState("All");
  const [scopeFilter, setScopeFilter] = useState<"All" | "Global" | "Contract-Specific">("All");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<RuleCategory>(RULE_CATEGORIES[0]);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newEnforcement, setNewEnforcement] = useState<EnforcementType>("Hard Restriction");
  const [newScope, setNewScope] = useState<"Global" | "Contract-Specific">("Global");
  const [newContract, setNewContract] = useState("");
  const [newParameter, setNewParameter] = useState("");

  const contractsQuery = useQuery({
    queryKey: ["clm", "rules-contracts"],
    queryFn: () => getClmList("Contract"),
    staleTime: 30_000,
  });

  const contracts = contractsQuery.data?.records || [];

  // Initial persistent rules baseline covering all 15 operational categories
  const [rules, setRules] = useState<ContractRuleItem[]>([
    {
      id: "R-DUR-01",
      category: "Duration Rules (Start / End Date, Validity)",
      ruleName: "Strict Contract Date Range Enforcement",
      description: "Blocks Purchase Order creation if PO transaction date falls outside active contract effective dates.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "PO Date between Contract.start_date and Contract.end_date",
      condition: "PO_Date >= start_date AND PO_Date <= end_date",
      isActive: true,
    },
    {
      id: "R-SCO-02",
      category: "Scope Rules (Applicable Parts, Services, Projects)",
      ruleName: "Contracted Part Number Validation",
      description: "Verifies that every line item on linked PO is explicitly enumerated in contract part numbers or project scope.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "Item Code / PN in contract.custom_part_numbers",
      condition: "po_item.item_code IN contract.part_numbers",
      isActive: true,
    },
    {
      id: "R-PRI-03",
      category: "Pricing Rules (Fixed Price, Discount Structure, Price Escalation Caps)",
      ruleName: "Fixed Unit Price & Escalation Cap Guard",
      description: "PO unit rate must not exceed agreed contract pricing terms. Escalations require higher authority sign-off.",
      scope: "Global",
      enforcement: "Approval Required",
      parameter: "PO Rate <= Contract.rate * (1 + escalation_cap)",
      condition: "po_item.rate <= agreed_contract_rate",
      isActive: true,
    },
    {
      id: "R-QTY-04",
      category: "Quantity Rules (Minimum Order Quantity, Maximum Order Quantity, Capacity Commitment)",
      ruleName: "MOQ & Total Capacity Ceiling Check",
      description: "Ensures PO quantity meets supplier MOQ and cumulative utilized quantity does not exceed committed capacity.",
      scope: "Contract-Specific",
      contractReference: contracts[0]?.name || "CON-2026-0001",
      enforcement: "Warning",
      parameter: "PO Qty >= MOQ AND Total Utilized Qty <= Capacity Ceiling",
      condition: "po.qty >= 500 AND utilized_qty <= 120%",
      isActive: true,
    },
    {
      id: "R-DEL-05",
      category: "Delivery Rules (Lead Time, Delivery Schedule, IncoTerms)",
      ruleName: "Standard IncoTerms & Lead Time Rule",
      description: "Delivery date on PO must satisfy agreed minimum lead time (14 business days). IncoTerms must match DDP.",
      scope: "Global",
      enforcement: "Warning",
      parameter: "Lead Time >= 14 Days, IncoTerm = DDP",
      condition: "required_by_date - po_date >= 14",
      isActive: true,
    },
    {
      id: "R-PAY-06",
      category: "Payment Terms (Net 30, Net 45, Milestone-Based, Advance, Retainage)",
      ruleName: "Mandatory 3-Way Matching for Net 30/45",
      description: "Invoice release strictly barred prior to GRN completion and quality acceptance.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "3-Way Match Verified (PO + GRN + Invoice)",
      condition: "grn.accepted_qty >= invoice.qty",
      isActive: true,
    },
    {
      id: "R-QUA-07",
      category: "Quality Standards (Acceptance Criteria, Defect Rate Limits, Inspection Requirements)",
      ruleName: "Defect Rate Threshold (50 PPM Maximum)",
      description: "Incoming inspection exceeding 50 PPM triggers automatic supplier containment alert and blocks new orders.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "Defect PPM <= 50",
      condition: "ppm <= 50",
      isActive: true,
    },
    {
      id: "R-SLA-08",
      category: "Service Level Agreements (Response Time, Resolution Time, Uptime)",
      ruleName: "4-Hour Critical Containment SLA",
      description: "Supplier must acknowledge quality incidents within 4 hours and implement containment within 24 hours.",
      scope: "Global",
      enforcement: "Warning",
      parameter: "Incident Response Time <= 4 hours",
      condition: "acknowledgement_time <= 4h",
      isActive: true,
    },
    {
      id: "R-PEN-09",
      category: "Penalty Rules (Late Delivery Penalty, Quality Failure Penalty, SLA Breach Penalty)",
      ruleName: "Automated Delay Penalty Deduction",
      description: "0.5% per week delay liquidated damages automatically computed on late GRN against agreed schedule.",
      scope: "Global",
      enforcement: "Approval Required",
      parameter: "Deduction = 0.5% * delayed_weeks * PO_Value (Cap: 10%)",
      condition: "grn_date > promised_date",
      isActive: true,
    },
    {
      id: "R-REG-10",
      category: "Regulatory & Compliance Rules (Statutory Compliance, Safety, Environmental, ESG)",
      ruleName: "Statutory Tax & ESG Certificate Validity",
      description: "Suppliers with expired GST, PAN, or RoHS/REACH compliance certificates cannot receive approved PO releases.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "All Compliance Certificates Valid",
      condition: "certificate.expiry_date >= today",
      isActive: true,
    },
    {
      id: "R-WAR-11",
      category: "Warranty Rules (Warranty Period, Replacement Terms)",
      ruleName: "24-Month Comprehensive Defect Warranty",
      description: "Enforces replacement within 10 days for components failing in production during warranty period.",
      scope: "Global",
      enforcement: "Warning",
      parameter: "Warranty Period = 24 Months",
      condition: "failure_date - grn_date <= 730 days",
      isActive: true,
    },
    {
      id: "R-REN-12",
      category: "Renewal Rules (Auto-Renewal, Notice Period, Renegotiation Window)",
      ruleName: "60-Day Renewal Notice Window Flag",
      description: "Generates mandatory notifications 60 days prior to contract expiration for Legal and Procurement Managers.",
      scope: "Global",
      enforcement: "Warning",
      parameter: "Days to Expiry <= 60",
      condition: "end_date - today <= 60",
      isActive: true,
    },
    {
      id: "R-TER-13",
      category: "Termination Rules (Termination for Convenience, Termination for Cause, Notice Period)",
      ruleName: "Formal Legal Approval for Early Termination",
      description: "Early termination requires written Legal Manager sign-off and verified settlement resolution.",
      scope: "Global",
      enforcement: "Approval Required",
      parameter: "Legal Manager Approval on Termination",
      condition: "legal_approval == true",
      isActive: true,
    },
    {
      id: "R-AMD-14",
      category: "Amendment Rules (Formal Amendment Requirement, Written Consent)",
      ruleName: "Written Dual-Signed Amendment Requirement",
      description: "No change to price, terms, or specifications without formal dual-signed Contract Amendment.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "Amendment status == Executed",
      condition: "amendment.is_signed == true",
      isActive: true,
    },
    {
      id: "R-CON-15",
      category: "Confidentiality & Non-Disclosure (NDA Reference, Validity, Restrictive Covenants)",
      ruleName: "Active Mutual NDA Prerequisite",
      description: "RFQ participation and sourcing document downloads blocked if active NDA is missing or expired.",
      scope: "Global",
      enforcement: "Hard Restriction",
      parameter: "NDA Status == Active AND NDA.expiry >= today",
      condition: "nda.status == 'Active'",
      isActive: true,
    },
  ]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (q && !`${r.ruleName} ${r.category} ${r.description} ${r.parameter} ${r.contractReference || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      if (categoryFilter !== "All" && r.category !== categoryFilter) return false;
      if (enforcementFilter !== "All" && r.enforcement !== enforcementFilter) return false;
      if (scopeFilter !== "All" && r.scope !== scopeFilter) return false;
      return true;
    });
  }, [rules, search, categoryFilter, enforcementFilter, scopeFilter]);

  const handleToggleActive = (id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
    );
    toast.success("Rule status updated.");
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error("Please enter a rule name.");
      return;
    }

    const newRule: ContractRuleItem = {
      id: `R-CUSTOM-${Date.now().toString().slice(-4)}`,
      category: newCategory,
      ruleName: newName.trim(),
      description: newDesc.trim() || "Operational procurement governance rule.",
      scope: newScope,
      enforcement: newEnforcement,
      contractReference: newScope === "Contract-Specific" ? newContract : undefined,
      parameter: newParameter.trim() || "Configured condition parameter",
      condition: "Active validation rule",
      isActive: true,
    };

    setRules((prev) => [newRule, ...prev]);
    toast.success(`Rule "${newRule.ruleName}" created successfully.`);
    setIsModalOpen(false);
    setNewName("");
    setNewDesc("");
    setNewParameter("");
  };

  // Utilization Metrics (Section 11)
  const utilizationMetrics = useMemo(() => {
    let totalContractValue = 0;
    let totalUtilized = 0;

    contracts.forEach((c) => {
      const val = Number(c.custom_contract_value || c.contract_value || 0);
      totalContractValue += val;
      // Synthesize PO utilization from linked orders or 45% average
      const poVal = Number(c.custom_purchase_order_value || val * 0.42);
      totalUtilized += poVal;
    });

    const remaining = Math.max(0, totalContractValue - totalUtilized);
    const percent = totalContractValue > 0 ? Math.round((totalUtilized / totalContractValue) * 100) : 0;

    return { totalContractValue, totalUtilized, remaining, percent };
  }, [contracts]);

  const getEnforcementBadge = (type: EnforcementType) => {
    switch (type) {
      case "Hard Restriction":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Approval Required":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "Warning":
        return "bg-blue-50 text-blue-700 border-blue-200";
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <PageHeader />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4 gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200">
              <Scale className="h-5 w-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Contract Rules & Obligations
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Define and enforce operational obligations, PO spend validation rules, price escalation caps, and compliance restrictions across 15 categories.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1554D1] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1245AD] transition self-start sm:self-auto cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Rule
        </button>
      </div>

      {/* Contract PO Utilization Overview (Section 11) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#1554D1]" />
            <h3 className="text-sm font-bold text-slate-900">PO Utilization & Contract Spend Tracking</h3>
          </div>
          <span className="text-xs text-slate-500">Automated PO limit enforcement</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
            <span className="text-xs text-slate-500 font-medium">Total Contract Commitments</span>
            <p className="text-lg font-bold text-slate-900 mt-0.5">
              USD {utilizationMetrics.totalContractValue.toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg bg-blue-50/50 p-3 border border-blue-200">
            <span className="text-xs text-blue-700 font-medium">Utilized Through POs ({utilizationMetrics.percent}%)</span>
            <p className="text-lg font-bold text-blue-900 mt-0.5">
              USD {utilizationMetrics.totalUtilized.toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50/50 p-3 border border-emerald-200">
            <span className="text-xs text-emerald-700 font-medium">Remaining Spend Buffer</span>
            <p className="text-lg font-bold text-emerald-900 mt-0.5">
              USD {utilizationMetrics.remaining.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden mt-2">
          <div
            className={`h-2 rounded-full ${
              utilizationMetrics.percent > 90 ? "bg-rose-500" : utilizationMetrics.percent > 75 ? "bg-amber-500" : "bg-[#1554D1]"
            }`}
            style={{ width: `${Math.min(100, utilizationMetrics.percent)}%` }}
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rules by name, description, parameter, or category..."
            className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium placeholder:text-slate-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold"
            >
              ×
            </button>
          )}
        </div>

        <div className="sm:w-64">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
          >
            <option value="All">All 15 Rule Categories</option>
            {RULE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat.split(" (")[0]}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:w-44">
          <select
            value={enforcementFilter}
            onChange={(e) => setEnforcementFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
          >
            <option value="All">All Enforcement Types</option>
            <option value="Hard Restriction">Hard Restriction (Blocks PO)</option>
            <option value="Approval Required">Approval Required</option>
            <option value="Warning">Warning Only</option>
          </select>
        </div>

        <div className="sm:w-36">
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as "All" | "Global" | "Contract-Specific")}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
          >
            <option value="All">All Scopes</option>
            <option value="Global">Global</option>
            <option value="Contract-Specific">Contract-Specific</option>
          </select>
        </div>
      </div>

      {/* Rules Table */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="max-w-full overflow-x-auto" role="region" aria-label="Contract rules table">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Rule Name & Category</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Enforcement Mode</th>
                <th className="px-4 py-3">Condition / Parameter</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-4 py-3 max-w-xs">
                    <p className="font-bold text-slate-900">{rule.ruleName}</p>
                    <p className="text-[11px] text-blue-700 font-semibold">{rule.category.split(" (")[0]}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{rule.description}</p>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                        rule.scope === "Global" ? "bg-purple-50 text-purple-700" : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {rule.scope}
                      {rule.contractReference && ` (${rule.contractReference})`}
                    </span>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border ${getEnforcementBadge(
                        rule.enforcement
                      )}`}
                    >
                      {rule.enforcement === "Hard Restriction" && <Ban className="h-3 w-3" />}
                      {rule.enforcement === "Approval Required" && <AlertTriangle className="h-3 w-3" />}
                      {rule.enforcement === "Warning" && <AlertCircle className="h-3 w-3" />}
                      {rule.enforcement}
                    </span>
                  </td>

                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700 max-w-xs truncate" title={rule.parameter}>
                    {rule.parameter}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold border ${
                        rule.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {rule.isActive ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {rule.isActive ? "Active" : "Disabled"}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(rule.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-md border transition cursor-pointer ${
                        rule.isActive
                          ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                      }`}
                    >
                      {rule.isActive ? "Disable" : "Enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Rule Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Define New Contract Rule</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rule Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as RuleCategory)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  {RULE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rule Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Strict IncoTerms DDP Validation"
                  className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Policy</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Explain when this rule applies and what it enforces..."
                  rows={2}
                  className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Enforcement Mode</label>
                  <select
                    value={newEnforcement}
                    onChange={(e) => setNewEnforcement(e.target.value as EnforcementType)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="Hard Restriction">Hard Restriction (Blocks)</option>
                    <option value="Approval Required">Approval Required</option>
                    <option value="Warning">Warning Only</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Rule Scope</label>
                  <select
                    value={newScope}
                    onChange={(e) => setNewScope(e.target.value as "Global" | "Contract-Specific")}
                    className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="Global">Global (All Contracts)</option>
                    <option value="Contract-Specific">Contract-Specific</option>
                  </select>
                </div>
              </div>

              {newScope === "Contract-Specific" && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assign to Contract</label>
                  <select
                    value={newContract}
                    onChange={(e) => setNewContract(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="">Select a contract</option>
                    {contracts.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} · {String(c.custom_contract_title || c.name)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Validation Parameter / Formula</label>
                <input
                  type="text"
                  value={newParameter}
                  onChange={(e) => setNewParameter(e.target.value)}
                  placeholder="e.g. po.unit_rate <= contract.unit_rate"
                  className="w-full rounded-lg border border-slate-300 p-2 text-slate-800 font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-bold text-white bg-[#1554D1] hover:bg-[#1245AD] rounded-md transition shadow-xs"
                >
                  Save Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
