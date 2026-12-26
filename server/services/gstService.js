const { ENV } = require('../config/env');
const { getDb } = require('../config/prisma');

const GST_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '25': 'Daman & Diu', '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala',
  '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory'
};

const PAN_ENTITY_TYPES = {
  P: 'Proprietorship',
  C: 'Private / Public Limited Company',
  H: 'Hindu Undivided Family (HUF)',
  F: 'Partnership Firm / LLP',
  A: 'Association of Persons (AOP)',
  T: 'Trust',
  B: 'Body of Individuals (BOI)',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government Entity'
};

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function verifyGstinChecksum(gstin) {
  let factor = 2;
  let sum = 0;
  const mod = 36;
  for (let i = gstin.length - 2; i >= 0; i--) {
    const codePoint = GSTIN_CHARS.indexOf(gstin[i]);
    if (codePoint === -1) return false;
    let digit = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    digit = Math.floor(digit / mod) + (digit % mod);
    sum += digit;
  }
  const checkCodePoint = (mod - (sum % mod)) % mod;
  return GSTIN_CHARS[checkCodePoint] === gstin[14];
}

function buildAddressString(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr.trim();
  return [addr.flno, addr.bno, addr.bnm, addr.st, addr.loc, addr.dst, addr.stcd, addr.pncd]
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .join(', ');
}

function extractLiveFields(json) {
  if (!json) return null;
  const d = json.taxpayerInfo || json.data || json.result || json;
  if (!d || typeof d !== 'object') return null;

  const legalName = d.lgnm || d.legalName || d.legal_name || '';
  const tradeName = d.tradeNam || d.tradeName || d.trade_name || legalName;
  if (!legalName && !tradeName) return null;

  const addrObj = d.pradr?.addr || d.pradr || d.address || {};
  const address = typeof d.pradr?.adr === 'string'
    ? d.pradr.adr
    : buildAddressString(addrObj);
  const city = addrObj.dst || addrObj.loc || addrObj.city || '';
  const state = addrObj.stcd || addrObj.state || '';
  const pinMatch = String(address || '').match(/\b([1-9][0-9]{5})\b/);
  const pincode = String(addrObj.pncd || addrObj.pincode || addrObj.pin || (pinMatch ? pinMatch[1] : '') || '').trim();
  const gstStatus = d.sts || d.status || 'Active';

  return { legalName, tradeName, address, pincode, city, state, gstStatus };
}

async function lookupGstinDetails(rawGstin) {
  const gstin = String(rawGstin || '').trim().toUpperCase();
  const pattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

  if (!pattern.test(gstin)) {
    throw new Error('Invalid GSTIN format. Expected 15 characters (e.g., 24AABCM4821K1Z5).');
  }

  const checksumValid = verifyGstinChecksum(gstin);
  const stateCode = gstin.slice(0, 2);
  const state = GST_STATES[stateCode] || 'Unknown State';
  const pan = gstin.slice(2, 12);
  const entityCode = pan[3];
  const entityType = PAN_ENTITY_TYPES[entityCode] || 'Business Entity';

  const baseResult = {
    valid: true,
    checksumValid,
    gstin,
    pan,
    stateCode,
    state,
    entityType,
    legalName: '',
    tradeName: '',
    pincode: '',
    city: '',
    address: '',
    gstStatus: checksumValid ? 'Valid Format & Checksum' : 'Valid Format (Checksum mismatch)',
    requiresApiKey: false,
    source: 'gstin_parser',
    message: ''
  };

  const db = getDb();
  const settings = typeof db.getSettings === 'function' ? db.getSettings() : {};
  const apiKey = (settings.gst_api_key || ENV.GST_API_KEY || '').trim();
  const provider = settings.gst_api_provider || 'gstincheck';
  const customUrl = (settings.gst_api_url || ENV.GST_API_URL || '').trim();

  if (!apiKey && !customUrl) {
    return {
      ...baseResult,
      requiresApiKey: true,
      message: `Valid GSTIN (${state} · ${entityType}). PAN & State auto-filled. Add a free GST API Key in Settings to auto-fill Company Name & Address.`
    };
  }

  let url = '';
  let headers = {};
  if (customUrl) {
    url = customUrl.replace('{gstin}', encodeURIComponent(gstin)).replace('{key}', encodeURIComponent(apiKey));
  } else if (provider === 'appyflow') {
    url = `https://appyflow.in/api/verifyGST?gstNo=${encodeURIComponent(gstin)}&key_secret=${encodeURIComponent(apiKey)}`;
  } else if (provider === 'gstinapi') {
    url = `https://api.gstinapi.in/v1/gstin/${encodeURIComponent(gstin)}`;
    headers = { 'x-api-key': apiKey };
  } else {
    // gstincheck.co.in default
    url = `https://sheet.gstincheck.co.in/check/${encodeURIComponent(apiKey)}/${encodeURIComponent(gstin)}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timer);

    const json = await resp.json().catch(() => null);
    const live = extractLiveFields(json);
    if (live) {
      return {
        ...baseResult,
        legalName: live.legalName,
        tradeName: live.tradeName,
        address: live.address,
        pincode: live.pincode || baseResult.pincode,
        city: live.city || baseResult.city,
        state: live.state || baseResult.state,
        gstStatus: live.gstStatus,
        requiresApiKey: false,
        source: 'live_gst_api',
        message: `Live GST Details fetched: ${live.tradeName || live.legalName}`
      };
    }

    const apiMsg = json?.message || json?.error || `HTTP ${resp.status}`;
    return {
      ...baseResult,
      message: `GSTIN valid (${state}), but live lookup returned: ${apiMsg}`
    };
  } catch (err) {
    return {
      ...baseResult,
      message: `GSTIN valid (${state} · ${entityType}). Live GST API unreachable: ${err.message}`
    };
  }
}

module.exports = { lookupGstinDetails, verifyGstinChecksum, GST_STATES };
