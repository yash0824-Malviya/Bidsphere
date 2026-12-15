import fetch from "node-fetch";

const ERP_URL = "http://80.225.204.210:8090";
const HEADERS = {
  Authorization: "token d38c611ab48e170:9aac303194dc746",
  "Content-Type": "application/json",
};

async function main() {
  // Fetch all 38 Purchase Orders
  const poRes = await fetch(`${ERP_URL}/api/resource/Purchase Order?fields=["name","status","docstatus","supplier","grand_total","transaction_date","modified"]&limit_page_length=100`, { headers: HEADERS });
  const poData = await poRes.json();
  const pos = poData.data || [];
  console.log(`Fetched ${pos.length} Purchase Orders`);

  // For each PO, fetch its items to check supplier_quotation or material_request
  const sqSet = new Set();
  const poDetails = [];

  for (const p of pos) {
    const r = await fetch(`${ERP_URL}/api/resource/Purchase Order/${p.name}`, { headers: HEADERS });
    const d = await r.json();
    if (d.data) {
      const items = d.data.items || [];
      const sqs = items.map(i => i.supplier_quotation).filter(Boolean);
      const mrs = items.map(i => i.material_request).filter(Boolean);
      sqs.forEach(s => sqSet.add(s));
      poDetails.push({
        name: p.name,
        status: p.status,
        docstatus: p.docstatus,
        supplier: p.supplier,
        sqs,
        mrs,
        remarks: d.data.remarks
      });
    }
  }

  console.log(`Found ${sqSet.size} unique Supplier Quotations linked to POs:`, [...sqSet]);

  // Now for those SQs, find their RFQs!
  const rfqToPo = new Map();
  for (const sqName of sqSet) {
    const r = await fetch(`${ERP_URL}/api/resource/Supplier Quotation/${sqName}`, { headers: HEADERS });
    const d = await r.json();
    if (d.data) {
      const items = d.data.items || [];
      const rfqs = items.map(i => i.request_for_quotation).filter(Boolean);
      for (const rfq of rfqs) {
        if (!rfqToPo.has(rfq)) rfqToPo.set(rfq, []);
        rfqToPo.get(rfq).push(sqName);
      }
    }
  }

  console.log("\nRFQs linked to POs via Supplier Quotation chain:");
  for (const [rfq, sqs] of rfqToPo) {
    console.log(`  RFQ: ${rfq} -> SQs: ${sqs.join(", ")}`);
  }

  // Also check if any PO remarks or custom fields have RFQ names
  console.log("\nChecking PO remarks for RFQ references:");
  for (const po of poDetails) {
    if (po.remarks && po.remarks.includes("RFQ")) {
      console.log(`  PO ${po.name} mentions: ${po.remarks}`);
    }
  }

  // Also check PUR-RFQ-2026-00133 and PUR-RFQ-2026-00129 specifically
  console.log("\nCheck 133 and 129 in RFQ-to-PO map:");
  console.log("  PUR-RFQ-2026-00133 linked to PO?:", rfqToPo.has("PUR-RFQ-2026-00133"), rfqToPo.get("PUR-RFQ-2026-00133"));
  console.log("  PUR-RFQ-2026-00129 linked to PO?:", rfqToPo.has("PUR-RFQ-2026-00129"), rfqToPo.get("PUR-RFQ-2026-00129"));
}

main().catch(console.error);

