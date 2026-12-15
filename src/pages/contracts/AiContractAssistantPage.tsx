import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  FileCheck,
  FileText,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import toast from "react-hot-toast";
import PageHeader from "../../components/PageHeader";
import { getClmList, type ClmRecord } from "../../api/clm";
import {
  askContractQuestion,
  extractContractClauses,
  extractContractSummary,
  analyzeContractRisks,
  saveVerifiedClause,
  type ContractClauseItem,
  type ContractRiskItem,
  type ContractSummaryData,
} from "../../api/aiContractAssistant";
import { useAuthStore } from "../../store/authStore";

export default function AiContractAssistantPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const selectedContractName = searchParams.get("contract") || "";
  const [activeTab, setActiveTab] = useState<"summary" | "qa" | "clauses" | "risks">("summary");

  // Q&A state
  const [inputQuestion, setInputQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([
    {
      role: "assistant",
      content:
        "Hello! I am your AI Contract Assistant. Ask me anything about payment terms, penalties, SLAs, renewal deadlines, or liability clauses for this contract.",
    },
  ]);
  const [isAsking, setIsAsking] = useState(false);

  // Edit clause modal / inline state
  const [editingClauseId, setEditingClauseId] = useState<string | null>(null);
  const [editingClauseText, setEditingClauseText] = useState("");

  const contractsQuery = useQuery({
    queryKey: ["clm", "ai-assistant-contracts"],
    queryFn: () => getClmList("Contract"),
    staleTime: 30_000,
  });

  const contracts = contractsQuery.data?.records || [];

  const selectedContract = useMemo(() => {
    if (!selectedContractName && contracts.length > 0) return contracts[0];
    return contracts.find((c) => c.name === selectedContractName) || contracts[0];
  }, [contracts, selectedContractName]);

  const summary = useMemo<ContractSummaryData | null>(() => {
    if (!selectedContract) return null;
    return extractContractSummary(selectedContract);
  }, [selectedContract]);

  const clauses = useMemo<ContractClauseItem[]>(() => {
    if (!selectedContract) return [];
    return extractContractClauses(selectedContract);
  }, [selectedContract]);

  const risks = useMemo<ContractRiskItem[]>(() => {
    if (!selectedContract) return [];
    return analyzeContractRisks(selectedContract);
  }, [selectedContract]);

  const handleSendQuestion = async (qToSend?: string) => {
    const q = (qToSend || inputQuestion).trim();
    if (!q || !selectedContract) return;

    setInputQuestion("");
    setChatHistory((prev) => [...prev, { role: "user", content: q }]);
    setIsAsking(true);

    try {
      const answer = await askContractQuestion(selectedContract, q, chatHistory);
      setChatHistory((prev) => [...prev, { role: "assistant", content: answer }]);
    } catch (err) {
      toast.error("Failed to get AI answer. Please try again.");
    } finally {
      setIsAsking(false);
    }
  };

  const handleVerifyClause = async (clause: ContractClauseItem) => {
    if (!selectedContract) return;
    const verifier = user?.name || user?.email || "Legal Manager";
    const textToSave = editingClauseId === clause.id ? editingClauseText : clause.text;

    try {
      await saveVerifiedClause(selectedContract.name, clause.id, textToSave, verifier);
      toast.success(`Clause "${clause.category}" verified successfully.`);
      setEditingClauseId(null);
      void queryClient.invalidateQueries({ queryKey: ["clm"] });
    } catch {
      toast.error("Failed to save verification.");
    }
  };

  const quickQuestions = [
    "What are the payment terms?",
    "What is the penalty for delay?",
    "Does this contract have auto-renewal?",
    "What are the quality specifications and PPM defect limits?",
    "What are the termination requirements for convenience?",
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <PageHeader />

      {/* Header with Contract Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-700 ring-1 ring-purple-200">
              <Sparkles className="h-5 w-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              AI Contract Assistant
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Automated clause extraction, human verification, natural language query, and risk gap analysis.
          </p>
        </div>

        {contracts.length > 0 && (
          <div className="flex items-center gap-2 sm:shrink-0">
            <span className="text-xs font-semibold text-slate-500">Contract:</span>
            <select
              value={selectedContract?.name || ""}
              onChange={(e) => {
                const next = new URLSearchParams(searchParams);
                next.set("contract", e.target.value);
                setSearchParams(next);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-2xs focus:border-purple-500 focus:outline-none"
            >
              {contracts.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} · {String(c.custom_contract_title || c.name)} ({String(c.custom_supplier || c.supplier || "Supplier")})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!selectedContract ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200">
          <Bot className="h-10 w-10 text-slate-300 mx-auto" />
          <h3 className="mt-2 text-sm font-semibold text-slate-800">No Contracts Available</h3>
          <p className="text-xs text-slate-500 mt-1">Create or import contracts to analyze them with AI.</p>
        </div>
      ) : (
        <>
          {/* Active Contract Info Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#1554D1]">{selectedContract.name}</span>
                <span className="text-slate-400">·</span>
                <span className="text-xs font-bold text-slate-900">
                  {String(selectedContract.custom_contract_title || selectedContract.name)}
                </span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 border border-blue-200">
                  {summary?.contractType}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Supplier: <span className="font-semibold text-slate-700">{summary?.supplier}</span> · Effective:{" "}
                <span className="font-medium text-slate-700">
                  {summary?.startDate} to {summary?.endDate}
                </span>
              </p>
            </div>
            <Link
              to={`/contracts/${selectedContract.name}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1554D1] hover:underline shrink-0"
            >
              View Full Contract Record <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Assistant Feature Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab("summary")}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 cursor-pointer ${
                activeTab === "summary"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Contract Summary
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("qa")}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 cursor-pointer ${
                activeTab === "qa"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Contract Q&A Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("clauses")}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 cursor-pointer ${
                activeTab === "clauses"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              Clause Extraction ({clauses.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("risks")}
              className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 cursor-pointer ${
                activeTab === "risks"
                  ? "border-purple-600 text-purple-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Risk Analysis ({risks.length})
            </button>
          </div>

          {/* TAB 1: SUMMARY */}
          {activeTab === "summary" && summary && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <span className="text-xs font-semibold text-slate-500">Contract Value</span>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {summary.currency} {summary.totalValue.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Agreed commercial commitment</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <span className="text-xs font-semibold text-slate-500">Payment Terms</span>
                  <p className="mt-1 text-xs font-bold text-slate-900 leading-snug">{summary.paymentTerms}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Invoice settlement schedule</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <span className="text-xs font-semibold text-slate-500">Late Delivery Penalties</span>
                  <p className="mt-1 text-xs font-bold text-slate-900 leading-snug">{summary.penalties}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Liquidated damages</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <span className="text-xs font-semibold text-slate-500">Service Level Commitments</span>
                  <p className="mt-1 text-xs font-bold text-slate-900 leading-snug">{summary.slas}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Target delivery & defect rate</p>
                </div>
              </div>

              {/* Key Obligations Checklist */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Key Operational Obligations Extracted by AI
                </h3>
                <div className="divide-y divide-slate-100">
                  {summary.keyObligations.map((ob, idx) => (
                    <div key={idx} className="py-2.5 flex items-start gap-2.5 text-xs text-slate-700">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-700">
                        {idx + 1}
                      </span>
                      <p className="font-medium pt-0.5">{ob}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INTERACTIVE Q&A */}
          {activeTab === "qa" && (
            <div className="flex flex-col h-[520px] rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
              {/* Messages viewport */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3.5 bg-slate-50/50">
                {chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
                  >
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                        msg.role === "user" ? "bg-blue-600 text-white" : "bg-purple-100 text-purple-700"
                      }`}
                    >
                      {msg.role === "user" ? "You" : <Bot className="h-4 w-4" />}
                    </div>
                    <div
                      className={`max-w-[80%] rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "bg-[#1554D1] text-white whitespace-pre-wrap"
                          : "bg-white text-slate-800 border border-slate-200 shadow-2xs whitespace-pre-wrap"
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))}
                {isAsking && (
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-700 text-xs">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="rounded-xl px-4 py-2.5 text-xs bg-white text-slate-500 border border-slate-200 shadow-2xs flex items-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-600" />
                      Analyzing contract terms…
                    </div>
                  </div>
                )}
              </div>

              {/* Quick suggestion chips */}
              <div className="p-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center gap-1.5 overflow-x-auto">
                <span className="text-[11px] font-semibold text-slate-400 pl-1">Suggested:</span>
                {quickQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isAsking}
                    onClick={() => void handleSendQuestion(q)}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 transition shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {/* Input row */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendQuestion();
                }}
                className="flex items-center gap-2 p-3 bg-white border-t border-slate-200"
              >
                <input
                  type="text"
                  value={inputQuestion}
                  onChange={(e) => setInputQuestion(e.target.value)}
                  placeholder="Ask a question about this contract (e.g. payment terms, renewal, penalties)..."
                  disabled={isAsking}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-purple-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isAsking || !inputQuestion.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-700 transition disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Ask
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: CLAUSES & HUMAN VERIFICATION */}
          {activeTab === "clauses" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Extracted Clauses & Legal Verification</h3>
                  <p className="text-xs text-slate-500">
                    Clauses auto-extracted by AI must be confirmed or amended by the Legal Manager before being locked into the verified contract profile.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    {clauses.filter((c) => c.verificationStatus === "Verified").length} Verified
                  </span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
                    {clauses.filter((c) => c.verificationStatus === "Unverified").length} Unverified
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-2xs">
                {clauses.map((clause) => {
                  const isEditing = editingClauseId === clause.id;
                  const isVerified = clause.verificationStatus === "Verified";

                  return (
                    <div key={clause.id} className="p-4 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-900">{clause.title}</span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
                            {clause.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold border ${
                              isVerified
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            {isVerified ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                            {clause.verificationStatus}
                          </span>
                          {clause.verifiedBy && (
                            <span className="text-[11px] text-slate-500">
                              by {clause.verifiedBy} ({clause.verifiedAt?.slice(0, 10)})
                            </span>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            value={editingClauseText}
                            onChange={(e) => setEditingClauseText(e.target.value)}
                            rows={3}
                            className="w-full rounded-lg border border-purple-300 p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingClauseId(null)}
                              className="px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-md"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleVerifyClause(clause)}
                              className="px-3 py-1 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-md transition"
                            >
                              Confirm & Verify Clause
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-4 pt-1">
                          <p className="text-xs text-slate-700 leading-relaxed font-mono whitespace-pre-wrap flex-1">
                            {clause.text}
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClauseId(clause.id);
                                setEditingClauseText(clause.text);
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition cursor-pointer"
                            >
                              Modify
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleVerifyClause(clause)}
                              className="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition cursor-pointer"
                            >
                              {isVerified ? "Re-verify" : "Verify Clause"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: RISK GAP ANALYSIS */}
          {activeTab === "risks" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Contract Risk & Gap Analysis</h3>
                  <p className="text-xs text-slate-500">
                    Automated scan for missing mandatory clauses, excessive liability exposure, and ambiguous renewal terms.
                  </p>
                </div>
              </div>

              {!risks.length ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                  <h4 className="mt-2 text-sm font-semibold text-slate-900">No Critical Risks Detected</h4>
                  <p className="text-xs text-slate-500 mt-0.5">All essential clauses and protection policies appear compliant.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {risks.map((risk) => (
                    <div
                      key={risk.id}
                      className={`rounded-xl border p-4 shadow-2xs space-y-2.5 bg-white ${
                        risk.severity === "Critical"
                          ? "border-rose-300 ring-1 ring-rose-200"
                          : risk.severity === "High"
                          ? "border-orange-300"
                          : "border-amber-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-900">{risk.category}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border ${
                            risk.severity === "Critical"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : risk.severity === "High"
                              ? "bg-orange-50 text-orange-700 border-orange-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          {risk.severity} Risk
                        </span>
                      </div>

                      <div className="text-xs text-slate-700 space-y-1">
                        <p>
                          <span className="font-semibold text-slate-900">Finding:</span> {risk.finding}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Impact:</span> {risk.impact}
                        </p>
                      </div>

                      <div className="bg-slate-50 rounded-lg p-2.5 text-xs text-slate-800 border border-slate-200">
                        <span className="font-bold text-blue-700">Recommendation:</span> {risk.recommendation}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
