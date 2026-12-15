/**
 * Automatic Procurement Category Code Generation.
 * Format: CATEGORY_PREFIX-SEQUENCE
 * 
 * Examples:
 * - Production → PRD-001
 * - Engineering → ENG-001
 * - Packaging → PAC-001
 * - Tooling → TOO-001
 * - Raw Material → RAW-001
 * - Electrical Equipment → ELE-001
 * - Mechanical Equipment → MEC-001
 * - Safety Equipment → SAF-001
 */

const KNOWN_CATEGORY_PREFIXES: Record<string, string> = {
  production: "PRD",
  engineering: "ENG",
  packaging: "PAC",
  tooling: "TOO",
  "raw material": "RAW",
  "raw materials": "RAW",
  raw: "RAW",
  "electrical equipment": "ELE",
  electrical: "ELE",
  "mechanical equipment": "MEC",
  mechanical: "MEC",
  "safety equipment": "SAF",
  safety: "SAF",
  assembly: "ASM",
  "contract management": "CON",
  contracts: "CON",
  payments: "PAY",
  payment: "PAY",
  recruitment: "REC",
  "maintenance materials": "MNT",
  maintenance: "MNT",
  "building materials": "BLD",
  building: "BLD",
  "office supplies": "OFF",
};

const KNOWN_DEPARTMENT_CODES: Record<string, string> = {
  production: "PRD",
  engineering: "ENG",
  warehouse: "WH",
  legal: "LEG",
  finance: "FIN",
  "human resources": "HR",
  hr: "HR",
  "quality assurance": "QA",
  quality: "QA",
  "it operations": "IT",
  it: "IT",
  packaging: "PKG",
  tooling: "TOOL",
  "raw material": "RAW",
  facilities: "FAC",
  maintenance: "MNT",
  administration: "ADM",
  procurement: "PROC",
};

// Kept for backward compatibility if any general component references it
export function getDepartmentCode(department: string): string {
  const norm = (department || "").trim().toLowerCase();
  if (!norm) return "GEN";
  if (KNOWN_DEPARTMENT_CODES[norm]) return KNOWN_DEPARTMENT_CODES[norm];
  const words = norm.replace(/[^a-z0-9\s]/gi, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return words.map((w) => w[0].toUpperCase()).join("").slice(0, 4);
  }
  const single = words[0] || "GEN";
  return single.slice(0, Math.min(4, Math.max(3, single.length))).toUpperCase();
}

/**
 * Resolves a 3-letter Category Prefix from category name.
 * e.g. Production -> PRD, Packaging -> PAC, Tooling -> TOO, Raw Material -> RAW
 */
export function getCategoryPrefix(categoryName: string): string {
  const norm = (categoryName || "").trim().toLowerCase();
  if (!norm) return "CAT";

  if (KNOWN_CATEGORY_PREFIXES[norm]) {
    return KNOWN_CATEGORY_PREFIXES[norm];
  }

  // Check multi-word phrase
  const words = norm
    .replace(/[^a-z0-9\s]/gi, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "CAT";

  const fullKey = words.join(" ");
  if (KNOWN_CATEGORY_PREFIXES[fullKey]) {
    return KNOWN_CATEGORY_PREFIXES[fullKey];
  }

  const primaryWord = words[0];
  if (KNOWN_CATEGORY_PREFIXES[primaryWord]) {
    return KNOWN_CATEGORY_PREFIXES[primaryWord];
  }

  // Derive 3 uppercase letters from first word or initials
  if (words.length > 1 && words[0].length < 3) {
    const initials = words.map((w) => w[0].toUpperCase()).join("");
    if (initials.length >= 3) return initials.slice(0, 3);
  }

  const clean = primaryWord.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (clean.length >= 3) return clean.slice(0, 3);
  return clean.padEnd(3, "X");
}

/**
 * Calculates next available sequential category code: PREFIX-SEQUENCE
 * e.g. PRD-001, PRD-002, PAC-001, TOO-001, RAW-001, ELE-001
 * 
 * Supports both signatures:
 * generateCategoryCode(categoryName, existingCategoryCodes)
 * generateCategoryCode(dept, categoryName, existingCategoryCodes) [for backward compatibility]
 */
export function generateCategoryCode(
  categoryNameOrDept: string,
  categoryNameOrExisting?: string | string[],
  maybeExisting?: string[]
): string {
  let categoryName = "";
  let existingCodes: string[] = [];

  if (Array.isArray(categoryNameOrExisting)) {
    categoryName = categoryNameOrDept || "";
    existingCodes = categoryNameOrExisting;
  } else if (typeof categoryNameOrExisting === "string") {
    categoryName = categoryNameOrExisting || categoryNameOrDept || "";
    existingCodes = maybeExisting || [];
  } else {
    categoryName = categoryNameOrDept || "";
    existingCodes = [];
  }

  const catPrefix = getCategoryPrefix(categoryName);
  const prefix = `${catPrefix}-`;

  let maxSeq = 0;
  for (const rawCode of existingCodes) {
    if (!rawCode) continue;
    const code = rawCode.trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const remainder = code.slice(prefix.length);
      const num = parseInt(remainder, 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(3, "0");
  return `${prefix}${seqStr}`;
}
