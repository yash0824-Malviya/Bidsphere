import { Navigate } from "react-router-dom";
import type { AppRole } from "../../config/roles";

interface Props {
  role?: Exclude<AppRole, "warehouse" | "legal" | "department" | "manufacturing">;
  greetingName?: string;
}

/**
 * Consolidated Admin Dashboard.
 *
 * Redirects directly to the canonical BidSphere Admin Portal Dashboard
 * at `/admin/dashboard` to eliminate duplicate implementations.
 */
export default function AdminDashboard(_props: Props) {
  return <Navigate to="/admin/dashboard" replace />;
}
