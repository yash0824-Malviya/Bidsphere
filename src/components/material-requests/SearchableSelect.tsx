import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Loader2, Search } from "lucide-react";

export interface SearchableOption {
  /** Unique value / key for the option. */
  value: string;
  /** Primary display text. */
  label: string;
  /** Secondary line (e.g. item name). */
  sublabel?: string;
  /** Tertiary line (e.g. description). */
  detail?: string;
  /** When true the option is shown but not selectable. */
  disabled?: boolean;
}

interface Props {
  options: SearchableOption[];
  /** Currently selected value ("" when none). */
  selectedValue?: string;
  /** Alias for selectedValue. */
  value?: string;
  /**
   * Human label for the current selection — displayed when the field is not
   * being actively searched. Lets callers show a selection even before the
   * option list has loaded (e.g. when hydrating an edit form).
   */
  selectedLabel?: string;
  onSelect?: (option: SearchableOption) => void;
  /** Alias for onSelect passing selected option value. */
  onChange?: (value: string) => void;
  /** Fired when the user clears the text while a value was selected. */
  onClear?: () => void;
  disabled?: boolean;
  loading?: boolean;
  error?: boolean;
  invalid?: boolean;
  placeholder?: string;
  disabledPlaceholder?: string;
  loadingPlaceholder?: string;
  ariaLabel?: string;
  emptyText?: string;
  errorText?: string;
  /** Override input sizing/styling (e.g. enterprise 44px fields). */
  inputClassName?: string;
}

const inputCls = (invalid: boolean, disabled: boolean) =>
  [
    "h-10 w-full rounded-lg border bg-white pl-8 pr-9 text-sm shadow-sm transition",
    "focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20",
    invalid ? "border-danger-400" : "border-neutral-300",
    disabled
      ? "cursor-not-allowed bg-neutral-50 text-neutral-400"
      : "text-neutral-900",
  ].join(" ");

/**
 * Accessible, portal-rendered searchable dropdown. Live data is supplied by the
 * caller via `options` — this component owns only the search text, open state,
 * keyboard navigation and positioning. It renders explicit loading / empty /
 * error states so callers never have to.
 */
export default function SearchableSelect({
  options,
  selectedValue,
  value,
  selectedLabel,
  onSelect,
  onChange,
  onClear,
  disabled = false,
  loading = false,
  error = false,
  invalid = false,
  placeholder = "Type to search",
  disabledPlaceholder,
  loadingPlaceholder = "Loading…",
  ariaLabel,
  emptyText = "No results.",
  errorText = "Couldn't load data. Please retry.",
  inputClassName,
}: Props) {
  const [search, setSearch] = useState(selectedLabel ?? "");
  const [isSearching, setIsSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const effectiveValue = value ?? selectedValue ?? "";

  // Reflect external selection changes (select / clear / hydrate) in the input.
  useEffect(() => {
    const matched = options.find((o) => o.value === effectiveValue);
    setSearch(selectedLabel ?? matched?.label ?? effectiveValue ?? "");
    setIsSearching(false);
  }, [effectiveValue, selectedLabel, options]);

  const filtered = useMemo(() => {
    if (!isSearching) return options;
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter((opt) =>
      [opt.label, opt.sublabel, opt.detail]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(query)),
    );
  }, [search, options, isSearching]);

  const highlightedIndex =
    filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const input = inputRef.current;
      if (!input) return;
      const rect = input.getBoundingClientRect();
      const dropdownWidth = Math.max(rect.width, 340);
      const viewportWidth = window.innerWidth;
      const left = Math.max(8, Math.min(rect.left, viewportWidth - dropdownWidth - 16));
      setDropdownStyle({
        top: rect.bottom + 6,
        left,
        width: dropdownWidth,
      });
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        anchorRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setIsSearching(false);
      const matched = options.find((o) => o.value === effectiveValue);
      setSearch(selectedLabel ?? matched?.label ?? effectiveValue ?? "");
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open, effectiveValue, options, selectedLabel]);

  useEffect(() => {
    if (!open || !dropdownRef.current) return;
    const el = dropdownRef.current.querySelector<HTMLElement>(
      `[data-index="${highlightedIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, open]);

  function handleOpen() {
    if (disabled) return;
    setOpen(true);
    if (effectiveValue) {
      const idx = options.findIndex((o) => o.value === effectiveValue);
      if (idx >= 0) setActiveIndex(idx);
    }
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    setIsSearching(true);
    setOpen(true);
    setActiveIndex(0);
    if (!value.trim() && selectedValue) onClear?.();
  }

  function handleSelect(option: SearchableOption) {
    if (option.disabled) return;
    onSelect?.(option);
    onChange?.(option.value);
    setSearch(option.label);
    setIsSearching(false);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open && ["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) {
      handleOpen();
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((c) => (c + 1 >= filtered.length ? 0 : c + 1));
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((c) => (c - 1 < 0 ? filtered.length - 1 : c - 1));
      }
      return;
    }
    if (event.key === "Enter") {
      if (!open || filtered.length === 0) return;
      event.preventDefault();
      const opt = filtered[highlightedIndex] ?? filtered[0];
      if (opt) handleSelect(opt);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      setIsSearching(false);
    }
  }

  const resolvedPlaceholder = disabled
    ? (disabledPlaceholder ?? placeholder)
    : loading
      ? loadingPlaceholder
      : placeholder;

  const dropdown =
    open && dropdownStyle
      ? createPortal(
        <div
          ref={dropdownRef}
          className="z-[1000] overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl"
          style={{
            position: "fixed",
            top: dropdownStyle.top,
            left: dropdownStyle.left,
            width: dropdownStyle.width,
            maxHeight: 300,
          }}
          role="listbox"
          aria-label={ariaLabel}
        >
          <div className="max-h-[300px] overflow-y-auto py-1">
            {loading ? (
              <div className="flex items-center justify-center gap-2 px-3 py-6 text-xs text-neutral-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                {loadingPlaceholder}
              </div>
            ) : error ? (
              <div className="flex items-center justify-center gap-2 px-3 py-6 text-center text-xs text-danger-600">
                <AlertTriangle className="h-4 w-4" />
                {errorText}
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-neutral-500">
                {emptyText}
              </div>
            ) : (
              <ul>
                {filtered.map((opt, index) => {
                  const isActive = index === highlightedIndex;
                  const isSelected = opt.value === effectiveValue;
                  return (
                    <li key={opt.value}>
                      <button
                        type="button"
                        data-index={index}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => handleSelect(opt)}
                        className={[
                          "flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left transition",
                          opt.disabled
                            ? "cursor-not-allowed opacity-50"
                            : isActive || isSelected
                              ? "bg-primary-50 text-primary-900"
                              : "hover:bg-neutral-50 text-neutral-900",
                        ].join(" ")}
                        role="option"
                        aria-selected={isSelected}
                      >
                        <span className="break-words whitespace-normal text-sm font-semibold leading-snug">
                          {opt.label}
                        </span>
                        {opt.sublabel && opt.sublabel !== opt.label && (
                          <span className="break-words whitespace-normal text-xs text-neutral-500">
                            {opt.sublabel}
                          </span>
                        )}
                        {opt.detail && opt.detail !== opt.sublabel && (
                          <span className="break-words whitespace-normal text-[11px] text-neutral-400">
                            {opt.detail}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>,
        document.body,
      )
      : null;

  return (
    <div ref={anchorRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
        <input
          ref={inputRef}
          type="text"
          value={search}
          disabled={disabled}
          onChange={(e) => handleSearchChange(e.target.value)}
          onFocus={(e) => {
            handleOpen();
            e.target.select();
          }}
          onKeyDown={handleKeyDown}
          aria-invalid={invalid}
          aria-expanded={open}
          aria-autocomplete="list"
          className={inputClassName ?? inputCls(invalid, disabled)}
          placeholder={resolvedPlaceholder}
        />
        {loading ? (
          <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-neutral-400" />
        ) : (
          <ChevronDown
            onClick={() => {
              if (!disabled) {
                if (open) {
                  setOpen(false);
                  setIsSearching(false);
                } else {
                  handleOpen();
                  inputRef.current?.select();
                }
              }
            }}
            className="cursor-pointer absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 transition"
          />
        )}
      </div>
      {dropdown}
    </div>
  );
}
