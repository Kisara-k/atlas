import { useId, useState, type RefObject } from "react";

const showOnMount = (el: HTMLElement | null) => el?.showPopover();

/** The "+ tag" field with known tags suggested in the app's own menu instead of a datalist. */
export function TagInput({
  known,
  onAdd,
  ref,
}: {
  known: string[];
  onAdd: (tag: string) => void;
  ref: RefObject<HTMLInputElement | null>;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();

  const typed = draft.trim().replace(/^#/, "");
  const found = known.filter((t) => t.toLowerCase().includes(typed.toLowerCase()));
  const shown = open && found.length > 0;

  const show = (on: boolean) => {
    setOpen(on);
    setActive(-1);
  };
  const add = (tag: string) => {
    if (tag) onAdd(tag);
    setDraft("");
    show(false);
  };

  return (
    <>
      <input
        ref={ref}
        className="tag-input"
        placeholder="+ tag"
        aria-label="Add a personal tag"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={draft}
        size={Math.max(5, draft.length + 1)}
        onChange={(e) => {
          setDraft(e.target.value);
          show(true);
        }}
        onClick={() => show(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add((e.key === "Enter" && shown && found[active]) || typed);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!shown) show(true);
            else if (e.key === "ArrowDown") setActive((active + 1) % found.length);
            else setActive(active <= 0 ? found.length - 1 : active - 1);
          } else if (e.key === "Escape") {
            if (shown) show(false);
            else setDraft("");
          }
        }}
        onBlur={() => add(typed)}
      />
      {shown && (
        <div
          id={listId}
          role="listbox"
          aria-label="Known tags"
          className="menu tag-suggestions"
          popover="manual"
          ref={showOnMount}
          // Keeps the field focused, so its blur does not add the half-typed text first.
          onMouseDown={(e) => e.preventDefault()}
        >
          {found.map((t, i) => (
            <div
              key={t}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              data-highlighted={i === active ? "" : undefined}
              className="menu-item"
              ref={i === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onPointerMove={() => i !== active && setActive(i)}
              onClick={() => add(t)}
            >
              <span className="menu-label">#{t}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
