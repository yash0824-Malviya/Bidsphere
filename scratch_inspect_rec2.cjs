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

async function inspectRecord2() {
  const res2 = await axios.get(`${baseUrl}/api/resource/Material Request/MAT-MR-2026-00143`, { headers });
  console.log(JSON.stringify(res2.data.data, null, 2));
}

inspectRecord2();

