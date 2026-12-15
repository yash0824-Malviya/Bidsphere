/**
 * Utility for resolving Material Request requester display names.
 *
 * Background:
 * In BidSphere, Material Requests are created through integration credentials
 * (Admin API token), so ERPNext assigns `owner: "Administrator"` by default.
 * The true human requester is persisted in `custom_requested_by`.
 * When reading or displaying requests, "Administrator" must never be displayed
 * as the department requester.
 */

export function resolveRequesterDisplayName(
  customRequestedBy?: string | null,
  owner?: string | null,
  fallback = "Department User",
): string {
  const custom = (customRequestedBy || "").trim();
  if (custom && custom.toLowerCase() !== "administrator" && custom.toLowerCase() !== "system") {
    if (custom.toLowerCase() === "department@netlink.com") return "Department User";
    return custom;
  }

  const own = (owner || "").trim();
  if (own && own.toLowerCase() !== "administrator" && own.toLowerCase() !== "system") {
    if (own.toLowerCase() === "department@netlink.com") return "Department User";
    return own;
  }

  return fallback;
}
