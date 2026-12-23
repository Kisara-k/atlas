import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  count?: number;
}

/** Options for `[value, count]` pairs, as the facets return them. */
export const countOptions = (pairs: [string, number][]): SelectOption[] =>
  pairs.map(([value, count]) => ({ value, label: value, count }));

/**
 * The app's single-choice dropdown, used instead of a native select. With `all`, an empty value
 * means no choice and any other value marks the control as set.
 */
export function Select({
  label,
  value,
  onChange,
  options,
  all,
  prefix,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  all?: string;
  prefix?: string;
  className?: string;
}) {
  const items = all === undefined ? options : [{ value: "", label: all }, ...options];
  const current = items.find((o) => o.value === value)?.label ?? value;
  const set = all !== undefined && value !== "";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={`select menu-trigger ${set ? "set" : ""} ${className}`}
        aria-label={`${label}: ${current}`}
      >
        {prefix && <span className="select-prefix">{prefix}</span>}
        <span className="menu-trigger-label">{current}</span>
        <ChevronDown size={12} aria-hidden className="chev" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="start" sideOffset={4} collisionPadding={8} loop>
          <DropdownMenu.RadioGroup value={value} onValueChange={onChange}>
            {items.map((o) => (
              <DropdownMenu.RadioItem key={o.value} value={o.value} className="menu-item">
                <span className="menu-icon">
                  <DropdownMenu.ItemIndicator>
                    <Check size={14} />
                  </DropdownMenu.ItemIndicator>
                </span>
                <span className="menu-label">{o.label}</span>
                {o.count !== undefined && <span className="menu-hint">{o.count}</span>}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
