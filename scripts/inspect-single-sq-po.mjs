import fetch from "node-fetch";

const ERP_URL = "http://80.225.204.210:8090";
const HEADERS = {
  Authorization: "token d38c611ab48e170:9aac303194dc746",
  "Content-Type": "application/json",
};

async function main() {
  // 1. Get 3 Supplier Quotation names
  const sqList = await (await fetch(`${ERP_URL}/api/resource/Supplier Quotation?limit_page_length=5`, { headers: HEADERS })).json();
  console.log("SQ sample names:", sqList.data?.map(x => x.name));

  if (sqList.data?.[0]) {
    const singleSQ = await (await fetch(`${ERP_URL}/api/resource/Supplier Quotation/${sqList.data[0].name}`, { headers: HEADERS })).json();
    console.log("Sample SQ keys:", Object.keys(singleSQ.data || {}));
    console.log("Sample SQ items:", singleSQ.data?.items);
    console.log("Sample SQ custom fields:", Object.keys(singleSQ.data || {}).filter(k => k.startsWith("custom_")));
  }

  // 2. Check Purchase Orders
  const poList = await (await fetch(`${ERP_URL}/api/resource/Purchase Order?limit_page_length=5`, { headers: HEADERS })).json();
  console.log("\nPO sample names:", poList.data?.map(x => x.name));
  if (poList.data?.[0]) {
    const singlePO = await (await fetch(`${ERP_URL}/api/resource/Purchase Order/${poList.data[0].name}`, { headers: HEADERS })).json();
    console.log("Sample PO keys:", Object.keys(singlePO.data || {}));
    console.log("Sample PO items:", singlePO.data?.items);
    console.log("Sample PO custom fields:", Object.keys(singlePO.data || {}).filter(k => k.startsWith("custom_")));
  }

  // 3. Check how PUR-RFQ-2026-00135 or other RFQs relate to SQ or PO
  // Let's search for RFQ 135 in Supplier Quotations
  const sq135 = await (await fetch(`${ERP_URL}/api/resource/Supplier Quotation?filters=[["items.request_for_quotation","=","PUR-RFQ-2026-00135"]]`, { headers: HEADERS })).json();
  console.log("\nSQ for PUR-RFQ-2026-00135 via items.request_for_quotation:", sq135);

  // Let's also check for PUR-RFQ-2026-00133
  const sq133 = await (await fetch(`${ERP_URL}/api/resource/Supplier Quotation?filters=[["items.request_for_quotation","=","PUR-RFQ-2026-00133"]]`, { headers: HEADERS })).json();
  console.log("SQ for PUR-RFQ-2026-00133 via items.request_for_quotation:", sq133);
}

main().catch(console.error);

