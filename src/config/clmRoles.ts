/** CLM entry points; record access and reviewer assignments are enforced by the API. */
export const CLM_INTERNAL_ROLES = ["admin", "procurement", "procurement_team", "finance", "finance_executive", "legal", "engineer", "engineering", "quality", "program_manager"];
export function canAccessClmPath(role: string, path: string): boolean {
  path = path.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  if (!CLM_INTERNAL_ROLES.includes(role)) return false;
  if (path === "/contracts/settings") return ["admin", "legal", "procurement"].includes(role);
<<<<<<< HEAD
  if (path === "/contracts/new" || path === "/contract-requests/new") return ["admin", "legal", "procurement_team", "procurement"].includes(role);
  if (
    path === "/contract-requests" ||
    path.startsWith("/contract-requests/") ||
    path === "/contracts/requests" ||
    path.startsWith("/contracts/requests/")
  ) return ["admin", "legal", "procurement_team", "procurement"].includes(role);
=======
  if (path === "/contracts/new" || path === "/contract-requests/new") return ["admin", "procurement_team", "procurement"].includes(role);
  if (path === "/contract-requests" || path.startsWith("/contract-requests/")) return ["admin", "procurement_team", "procurement"].includes(role);
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  return path === "/contracts" || path.startsWith("/contracts/");
}
