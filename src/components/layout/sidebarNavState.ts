import { getEngineerEcrNavLabel } from "../../pages/ecr/engineerEcrNavigation";
import { getEngineeringManagerEcrNavLabel } from "../../pages/ecr/engineeringManagerEcrNavigation";

export function isChildNavActive(
  pathname: string,
  search: string,
  to: string,
  label?: string,
  engineerNavigation = false,
  engineeringManagerNavigation = false,
): boolean {
  const [toPath, toQuery = ""] = to.split("?");
  const current = new URLSearchParams(search);

  if (engineerNavigation && (toPath === "/ecr" || toPath === "/ecr/new")) {
    return getEngineerEcrNavLabel(pathname, search) === label;
  }
  if (engineeringManagerNavigation && (toPath === "/ecr" || toPath === "/ecr/new")) {
    return getEngineeringManagerEcrNavLabel(pathname, search) === label;
  }

  // The ECR list normalizes several user-facing queue aliases. Keep the
  // corresponding role-specific sidebar child active for those equivalent
  // URLs instead of comparing raw query strings only.
  if (pathname === "/ecr") {
    const currentFilter = (current.get("filter") || "")
      .trim()
      .toLowerCase()
      .replaceAll("_", "-");
    const queueAliases: Record<string, string[]> = {
      "My ECRs": ["", "mine"],
      "Engineering Review": ["engineering", "eng-review", "pending", "pending-approval"],
      "Procurement Review": ["procurement-review", "procurement"],
      "RFQ Pending": ["rfq-pending", "create-rfq", "rfq-required"],
      "Business Case Reviews": ["procurement-bc-review"],
      "Procurement Decisions": ["procurement-decision"],
      "All ECRs": ["", "all"],
    };
    if (label && queueAliases[label]?.includes(currentFilter)) return true;
  }

  // Business Intake: Business Cases is active on repository list, detail/edit/new page, or legacy needs paths
  if (toPath === "/intake/business-cases") {
    if (
      pathname === "/intake/business-cases" ||
      pathname.startsWith("/intake/business-cases/") ||
      pathname === "/intake/business-needs" ||
      pathname.startsWith("/intake/business-needs/")
    ) {
      return true;
    }
  }

<<<<<<< HEAD
  const dedicatedContractSubroutes = [
    "/contracts/dashboard",
    "/contracts/requests",
    "/contracts/obligations",
    "/contracts/rules",
    "/contracts/esignatures",
    "/contracts/esignature",
    "/contracts/expiring",
    "/contracts/audit",
    "/contracts/ai-assistant",
    "/contracts/sourcing-documents",
    "/contracts/settings",
  ];

  // Dashboard: active on /contracts/dashboard or /contracts?tab=dashboard
  if (toPath === "/contracts/dashboard") {
    return (
      pathname === "/contracts/dashboard" ||
      (pathname === "/contracts" && current.get("tab") === "dashboard")
    );
  }

  // Requests: active on /contracts/requests, /contract-requests, and their detail/new pages
  if (toPath === "/contracts/requests" || toPath === "/contract-requests") {
    return (
      pathname === "/contracts/requests" ||
      pathname.startsWith("/contracts/requests/") ||
      pathname === "/contract-requests" ||
      pathname.startsWith("/contract-requests/")
    );
  }

  // Obligations: active on /contracts/obligations or /contracts/rules
  if (toPath === "/contracts/obligations") {
    return pathname === "/contracts/obligations" || pathname === "/contracts/rules";
  }

  // Repository (/contracts): active on /contracts (unless ?tab=dashboard), /contracts/repository, /contracts/new, or /contracts/:name
  if (toPath === "/contracts") {
    if (pathname === "/contracts") {
      return current.get("tab") !== "dashboard";
    }
    if (pathname === "/contracts/repository") return true;
    if (
      dedicatedContractSubroutes.some(
        (sub) => pathname === sub || pathname.startsWith(`${sub}/`),
      )
    ) {
      return false;
    }
    return pathname.startsWith("/contracts/");
  }

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  if (pathname !== toPath) return false;

  if (toQuery) {
    const expected = new URLSearchParams(toQuery);
    for (const [key, value] of expected.entries()) {
      if (current.get(key) !== value) return false;
    }
    return true;
  }

  if (toPath === "/suppliers" && current.get("tab") === "performance") {
    return false;
  }

  // `/ecr` is the unfiltered "all/my ECRs" child. Role queue links share
  // the same path with a filter, so only the matching queue should be active.
  if (toPath === "/ecr" && current.has("filter") && current.get("filter") !== "all") return false;

  return true;
}
