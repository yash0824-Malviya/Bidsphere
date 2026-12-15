import { useState, useMemo, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronDown, Loader2, Search, X } from "lucide-react";
import { fetchActiveDepartments, type DepartmentRecord } from "../../api/departmentService";

interface DepartmentSelectProps {
  value: string;
  onChange: (departmentName: string, deptCode: string) => void;
  disabled?: boolean;
  error?: boolean;
  placeholder?: string;
  className?: string;
}

export default function DepartmentSelect({
  value,
  onChange,
  disabled = false,
  error = false,
  placeholder = "Select department",
  className = "",
}: DepartmentSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { data: departments = [], isLoading } = useQuery<DepartmentRecord[]>({
    queryKey: ["active-departments"],
    queryFn: fetchActiveDepartments,
    staleTime: 60_000,
  });

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const filteredDepts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.department_name.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q)
    );
  }, [departments, searchTerm]);

  const selectedDept = useMemo(() => {
    return departments.find(
      (d) => d.name.toLowerCase() === value.toLowerCase() || d.department_name.toLowerCase() === value.toLowerCase()
    );
  }, [departments, value]);

  function handleSelect(dept: DepartmentRecord) {
    onChange(dept.department_name || dept.name, dept.code);
    setOpen(false);
    setSearchTerm("");
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange("", "");
  }

  return (
    <div ref={dropdownRef} className={`relative ${className}`}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className={`flex h-10 w-full items-center justify-between rounded-lg border bg-white px-3 text-sm shadow-sm transition cursor-pointer select-none ${
          disabled
            ? "cursor-not-allowed bg-neutral-100 text-neutral-400 border-neutral-200"
            : error
            ? "border-red-400 focus:border-red-500"
            : "border-neutral-300 hover:border-neutral-400 focus:border-primary-500"
        }`}
      >
        <div className="flex items-center gap-2 truncate flex-1 min-w-0">
          <Building2 className="h-4 w-4 text-neutral-400 flex-shrink-0" />
          {selectedDept ? (
            <div className="flex items-center gap-2 truncate">
              <span className="font-medium text-neutral-900 truncate">
                {selectedDept.department_name}
              </span>
              <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-neutral-600">
                {selectedDept.code}
              </span>
            </div>
          ) : value ? (
            <span className="font-medium text-neutral-900 truncate">{value}</span>
          ) : (
            <span className="text-neutral-400">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
          ) : (
            <ChevronDown className={`h-4 w-4 text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`} />
          )}
        </div>
      </div>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 max-h-60 w-full overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-lg animate-in fade-in-50 duration-100">
          <div className="border-b border-neutral-100 p-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-neutral-400" />
              <input
                autoFocus
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search departments..."
                className="h-8 w-full rounded-md border border-neutral-200 pl-8 pr-3 text-xs focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto p-1">
            {filteredDepts.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-neutral-500">
                No active departments found.
              </div>
            ) : (
              filteredDepts.map((d) => {
                const isSelected = selectedDept?.name === d.name;
                return (
                  <div
                    key={d.name}
                    onClick={() => handleSelect(d)}
                    className={`flex items-center justify-between rounded-md px-3 py-2 text-xs cursor-pointer transition ${
                      isSelected
                        ? "bg-indigo-50 font-semibold text-indigo-900"
                        : "text-neutral-700 hover:bg-neutral-50"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="truncate">{d.department_name}</span>
                    </div>
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-mono text-neutral-600">
                      {d.code}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

