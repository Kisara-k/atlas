import { Select as KitSelect } from "../theme-kit/ui/Combobox";

export interface SelectOption {
  value: string;
  label: string;
  count?: number;
}

/** Options for `[value, count]` pairs, as the facets return them. */
export const countOptions = (pairs: [string, number][]): SelectOption[] =>
  pairs.map(([value, count]) => ({ value, label: value, count }));

/**
 * theme-kit's dropdown for filters. With `all`, an empty value means no choice and any other value
 * marks the control as set.
 */
export function Select({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  all?: string;
}) {
  const items = options.map((o) => ({
    value: o.value,
    label: o.count === undefined ? o.label : `${o.label} (${o.count})`,
  }));
  if (value && !options.some((o) => o.value === value)) items.push({ value, label: value });
  if (all !== undefined) items.unshift({ value: "", label: all });
  return (
    <KitSelect
      aria-label={label}
      className={`filter ${all !== undefined && value !== "" ? "set" : ""}`}
      value={value}
      onChange={onChange}
      options={items}
    />
  );
}
