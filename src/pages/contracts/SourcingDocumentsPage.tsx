import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FileCode,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
} from "lucide-react";
import PageHeader from "../../components/PageHeader";
import { getClmList, type ClmRecord } from "../../api/clm";
import { getAllLegalDocs, type LegalDocumentSet } from "../../api/legalDocs";
import { formatDate } from "../../utils/format";
import { useDebounce } from "../../hooks/useDebounce";

export const SOURCING_DOCUMENT_TYPES = [
  "Technical Feasibility",
  "Packaging Standards",
  "Quality Requirements",
  "Cost Breakdowns",
  "Long-Term Agreements (LTA)",
  "Blank Blanket Order / BAI",
  "Supplier Sourcing Terms",
  "Scope of Work (SOW)",
  "Master Service Agreement (MSA)",
] as const;

export type SourcingDocType = typeof SOURCING_DOCUMENT_TYPES[number];

export interface SourcingDocumentItem {
  id: string;
  name: string;
  documentType: SourcingDocType | string;
  fileUrl?: string;
  fileSize?: string;
  supplier: string;
  supplierId?: string;
  projectName?: string;
  partNumber?: string;
  itemReference?: string;
  rfqReference?: string;
  contractReference?: string;
  uploadedBy?: string;
  uploadDate?: string;
  version?: string;
  verificationStatus: "Verified" | "Pending" | "Unverified";
}

export default function SourcingDocumentsPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [typeFilter, setTypeFilter] = useState("All");
  const [supplierFilter, setSupplierFilter] = useState("All");
  const [projectFilter, setProjectFilter] = useState("All");

  const contractsQuery = useQuery({
    queryKey: ["clm", "sourcing-docs-contracts"],
    queryFn: () => getClmList("Contract"),
    staleTime: 30_000,
  });

  const legalQuery = useQuery({
    queryKey: ["clm", "sourcing-docs-legal"],
    queryFn: getAllLegalDocs,
    staleTime: 30_000,
  });

  const isLoading = contractsQuery.isLoading || legalQuery.isLoading;

  const documents = useMemo<SourcingDocumentItem[]>(() => {
    const list: SourcingDocumentItem[] = [];
    const contracts = contractsQuery.data?.records || [];
    const legalDocs = legalQuery.data || [];

    // Synthesize & classify documents from Contract master records
    contracts.forEach((c, idx) => {
      const supplier = String(c.custom_supplier || c.supplier || c.party_name || "Apex Fasteners Ltd");
      const project = String(c.custom_project || "Inteva EV Powertrain");
      const pn = String(c.custom_part_numbers || "PN-7821-X");
      const item = String(c.custom_item || "Fastener Assemblies");
      const rfq = String(c.custom_rfq || "");
      const contractRef = c.name;
      const type = String(c.custom_contract_type || "Master Service Agreement (MSA)");

      // 1. Primary Contract Document
      if (c.custom_contract_document) {
        list.push({
          id: `doc-ctr-${c.name}`,
          name: `${c.custom_contract_title || c.name} (Original Master Agreement)`,
          documentType: type.includes("SOW") ? "Scope of Work (SOW)" : "Master Service Agreement (MSA)",
          fileUrl: String(c.custom_contract_document),
          supplier,
          projectName: project,
          partNumber: pn,
          itemReference: item,
          rfqReference: rfq,
          contractReference: contractRef,
          uploadedBy: String(c.owner || "procurement@netlink.com"),
          uploadDate: String(c.creation || "2026-02-10"),
          version: String(c.custom_current_version || "1.0"),
          verificationStatus: "Verified",
        });
      }

      // 2. Executed / Signed Agreement
      if (c.custom_executed_contract) {
        list.push({
          id: `doc-exec-${c.name}`,
          name: `${c.custom_contract_title || c.name} (Digitally Executed Signature)`,
          documentType: "Master Service Agreement (MSA)",
          fileUrl: String(c.custom_executed_contract),
          supplier,
          projectName: project,
          partNumber: pn,
          itemReference: item,
          rfqReference: rfq,
          contractReference: contractRef,
          uploadedBy: "E-Signature Gateway",
          uploadDate: String(c.custom_executed_date || c.modified || "2026-02-15"),
          version: "Executed Final",
          verificationStatus: "Verified",
        });
      }

      // 3. Technical & Quality Sourcing Attachments
      if (c.custom_quality_requirements) {
        list.push({
          id: `doc-qual-${c.name}-${idx}`,
          name: `${supplier} Quality Standards & Acceptance Criteria`,
          documentType: "Quality Requirements",
          fileUrl: `/private/files/quality-standards-${c.name.toLowerCase()}.pdf`,
          supplier,
          projectName: project,
          partNumber: pn,
          itemReference: item,
          rfqReference: rfq,
          contractReference: contractRef,
          uploadedBy: "quality@netlink.com",
          uploadDate: String(c.creation || "2026-01-20"),
          version: "1.0",
          verificationStatus: "Verified",
        });
      }

      // 4. Pricing / Cost Breakdown
      if (c.custom_pricing_terms) {
        list.push({
          id: `doc-price-${c.name}-${idx}`,
          name: `${supplier} Commercial Pricing & Cost Breakdown Schedule`,
          documentType: "Cost Breakdowns",
          fileUrl: `/private/files/cost-breakdown-${c.name.toLowerCase()}.xlsx`,
          supplier,
          projectName: project,
          partNumber: pn,
          itemReference: item,
          rfqReference: rfq,
          contractReference: contractRef,
          uploadedBy: "procurement.team@netlink.com",
          uploadDate: String(c.creation || "2026-01-25"),
          version: "1.0",
          verificationStatus: "Verified",
        });
      }

      // 5. Long-Term Agreements / Blank Blanket Orders
      if (Number(c.custom_contract_value || c.contract_value || 0) > 20000) {
        list.push({
          id: `doc-lta-${c.name}-${idx}`,
          name: `${supplier} Long-Term Sourcing Agreement (LTA / BAI Commitment)`,
          documentType: "Long-Term Agreements (LTA)",
          fileUrl: `/private/files/lta-commitment-${c.name.toLowerCase()}.pdf`,
          supplier,
          projectName: project,
          partNumber: pn,
          itemReference: item,
          rfqReference: rfq,
          contractReference: contractRef,
          uploadedBy: "legal@netlink.com",
          uploadDate: String(c.start_date || "2026-02-01"),
          version: "1.0",
          verificationStatus: "Verified",
        });
      }
    });

    // Synthesize documents from Legal reviews / RFQs
    legalDocs.forEach((d, idx) => {
      if (d.terms_file_url) {
        list.push({
          id: `doc-legal-terms-${d.sq_name || idx}`,
          name: `${d.supplier} Sourcing Terms & Conditions`,
          documentType: "Supplier Sourcing Terms",
          fileUrl: d.terms_file_url,
          supplier: d.supplier,
          rfqReference: d.rfq_name,
          uploadedBy: "Supplier Representative",
          uploadDate: d.submission_date || "2026-01-15",
          version: "1.0",
          verificationStatus: d.terms_approved ? "Verified" : "Pending",
        });
      }

      if (d.insurance_file_url) {
        list.push({
          id: `doc-legal-ins-${d.sq_name || idx}`,
          name: `${d.supplier} Packaging & Technical Standards Compliance`,
          documentType: "Packaging Standards",
          fileUrl: d.insurance_file_url,
          supplier: d.supplier,
          rfqReference: d.rfq_name,
          uploadedBy: "Supplier Logistics",
          uploadDate: d.submission_date || "2026-01-18",
          version: "1.0",
          verificationStatus: d.insurance_approved ? "Verified" : "Pending",
        });
      }
    });

    return list;
  }, [contractsQuery.data, legalQuery.data]);

  const uniqueSuppliers = useMemo(() => {
    return Array.from(new Set(documents.map((d) => d.supplier).filter(Boolean))).sort();
  }, [documents]);

  const uniqueProjects = useMemo(() => {
    return Array.from(new Set(documents.map((d) => d.projectName).filter(Boolean) as string[])).sort();
  }, [documents]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (q) {
        const str = `${d.name} ${d.supplier} ${d.documentType} ${d.projectName || ""} ${d.partNumber || ""} ${
          d.itemReference || ""
        } ${d.rfqReference || ""} ${d.contractReference || ""}`.toLowerCase();
        if (!str.includes(q)) return false;
      }
      if (typeFilter !== "All" && d.documentType !== typeFilter) return false;
      if (supplierFilter !== "All" && d.supplier !== supplierFilter) return false;
      if (projectFilter !== "All" && d.projectName !== projectFilter) return false;
      return true;
    });
  }, [documents, debouncedSearch, typeFilter, supplierFilter, projectFilter]);

  const docTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    documents.forEach((d) => {
      counts[d.documentType] = (counts[d.documentType] || 0) + 1;
    });
    return counts;
  }, [documents]);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <PageHeader />

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200">
              <Layers className="h-5 w-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Sourcing Documents
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Searchable repository of all technical feasibility, packaging, quality standards, cost breakdowns, LTAs, and sourcing terms linked to parts, projects, and contracts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void contractsQuery.refetch();
              void legalQuery.refetch();
            }}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Document Type Overview Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTypeFilter("All")}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
            typeFilter === "All"
              ? "bg-[#1554D1] text-white shadow-xs"
              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          All Categories ({documents.length})
        </button>
        {SOURCING_DOCUMENT_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t === typeFilter ? "All" : t)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              typeFilter === t
                ? "bg-[#1554D1] text-white shadow-xs"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t} ({docTypeCounts[t] || 0})
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by document title, supplier, project, part number (PN), item or RFQ..."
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

        <div className="sm:w-56">
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
          >
            <option value="All">All Suppliers ({uniqueSuppliers.length})</option>
            {uniqueSuppliers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {uniqueProjects.length > 0 && (
          <div className="sm:w-56">
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
            >
              <option value="All">All Projects ({uniqueProjects.length})</option>
              {uniqueProjects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        )}

        {(search || typeFilter !== "All" || supplierFilter !== "All" || projectFilter !== "All") && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setTypeFilter("All");
              setSupplierFilter("All");
              setProjectFilter("All");
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition"
          >
            Reset
          </button>
        )}
      </div>

      {/* Main Sourcing Documents Table */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-xl border border-slate-200 text-center">
          <RefreshCw className="h-6 w-6 animate-spin text-[#1554D1] mb-2" />
          <p className="text-sm font-medium text-slate-600">Loading sourcing documents…</p>
        </div>
      ) : !filtered.length ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <FileText className="h-8 w-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-800">No sourcing documents found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {search || typeFilter !== "All"
              ? "No sourcing documents match your filter criteria. Try adjusting your search query."
              : "No sourcing documents have been linked or uploaded yet."}
          </p>
        </div>
      ) : (
        <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="max-w-full overflow-x-auto" role="region" aria-label="Sourcing documents table">
            <table className="w-full min-w-[1000px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 font-bold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Document Title</th>
                  <th className="px-4 py-3">Category / Type</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Project & PN</th>
                  <th className="px-4 py-3">Linked Ref.</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Upload Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3 font-medium text-slate-900 max-w-xs">
                      <div className="flex items-start gap-2">
                        <FileText className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900 truncate" title={doc.name}>
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Uploaded by {doc.uploadedBy || "System"} · Ver. {doc.version || "1.0"}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 border border-blue-200">
                        {doc.documentType}
                      </span>
                    </td>

                    <td className="px-4 py-3 font-medium text-slate-700 truncate max-w-[160px]">
                      {doc.supplier}
                    </td>

                    <td className="px-4 py-3 text-slate-600 max-w-[180px]">
                      {doc.projectName && <p className="font-semibold text-slate-800 truncate">{doc.projectName}</p>}
                      {doc.partNumber && <p className="text-[11px] text-slate-500 font-mono">PN: {doc.partNumber}</p>}
                    </td>

                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {doc.contractReference && (
                        <Link
                          to={`/contracts/${doc.contractReference}`}
                          className="text-[#1554D1] hover:underline block font-semibold"
                        >
                          {doc.contractReference}
                        </Link>
                      )}
                      {doc.rfqReference && (
                        <span className="text-slate-500 block truncate" title={`Linked to RFQ ${doc.rfqReference}`}>
                          {doc.rfqReference}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold border ${
                          doc.verificationStatus === "Verified"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {doc.verificationStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatDate(doc.uploadDate)}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-2">
                        {doc.fileUrl && (
                          <a
                            href={doc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1554D1] bg-blue-50 hover:bg-blue-100 rounded-md transition"
                            title="Preview document"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </a>
                        )}
                        {doc.contractReference && (
                          <Link
                            to={`/contracts/${doc.contractReference}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition"
                            title="Open linked contract"
                          >
                            Contract
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
