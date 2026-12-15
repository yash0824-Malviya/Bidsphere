const axios = require('axios');
const fs = require('fs');

const envFile = fs.readFileSync('.env', 'utf8');
const env = {};
envFile.split('\n').forEach(line => {
  const [k, ...v] = line.split('=');
  if (k && v.length) env[k.trim()] = v.join('=').trim();
});

const baseUrl = env.VITE_ERP_URL || 'http://80.225.204.210:8090';
const apiKey = env.ERP_API_KEY;
const apiSecret = env.ERP_API_SECRET;

const headers = {
  'Authorization': `token ${apiKey}:${apiSecret}`,
  'Content-Type': 'application/json'
};

async function inspectRecords() {
  console.log('Connecting to ERPNext at', baseUrl);

  // 1. Inspect MAT-MR-2026-00142
  try {
    const res1 = await axios.get(`${baseUrl}/api/resource/Material Request/MAT-MR-2026-00142`, { headers });
    console.log('\n================ RECORD 1: MAT-MR-2026-00142 ================');
    console.log(JSON.stringify(res1.data.data, null, 2));
  } catch (err) {
    console.error('Error fetching MAT-MR-2026-00142:', err.response?.data || err.message);
  }

  // 2. Inspect MAT-MR-2026-00143
  try {
    const res2 = await axios.get(`${baseUrl}/api/resource/Material Request/MAT-MR-2026-00143`, { headers });
    console.log('\n================ RECORD 2: MAT-MR-2026-00143 ================');
    console.log(JSON.stringify(res2.data.data, null, 2));
  } catch (err) {
    console.error('Error fetching MAT-MR-2026-00143:', err.response?.data || err.message);
  }

  // 3. Inspect Version / Audit log for both
  try {
    const vRes1 = await axios.get(`${baseUrl}/api/resource/Version?filters=[["ref_doctype","=","Material Request"],["docname","in",["MAT-MR-2026-00142","MAT-MR-2026-00143"]]]&fields=["name","owner","creation","docname","data"]`, { headers });
    console.log('\n================ VERSIONS / AUDIT LOG ================');
    console.log(JSON.stringify(vRes1.data.data, null, 2));
  } catch (err) {
    console.log('No version records found or error:', err.message);
  }

  // 4. Query recent Material Requests created today
  try {
    const recents = await axios.get(`${baseUrl}/api/resource/Material Request?fields=["name","creation","modified","owner","custom_department","material_request_type","status","docstatus","custom_bidsphere_status"]&limit_page_length=20&order_by=creation desc`, { headers });
    console.log('\n================ RECENT MATERIAL REQUESTS ================');
    console.log(JSON.stringify(recents.data.data, null, 2));
  } catch (err) {
    console.error('Error fetching recent MRs:', err.message);
  }
}

inspectRecords();

