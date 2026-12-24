import { Plus, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useKnownTags, useStore } from "./store";

const NO_TAGS: string[] = [];
const showOnMount = (el: HTMLElement | null) => el?.showPopover();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * A tag being typed: it looks like the tag it becomes. Enter or a comma adds it and starts the next,
 * leaving the field keeps what was typed, Escape drops it, Backspace when empty removes the last tag.
 */
function TagDraft({
  known,
  onAdd,
  onRemoveLast,
  onClose,
}: {
  known: string[];
  onAdd: (tag: string) => void;
  onRemoveLast: () => void;
  onClose: (refocus: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(-1);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  // Removing the focused field can blur it, which must not add its text.
  const closed = useRef(false);
  useEffect(() => input.current?.focus(), []);

  const typed = draft.trim().replace(/^#+\s*/, "");
  const found = known.filter((t) => t.toLowerCase().includes(typed.toLowerCase()));
  const exact = known.find((t) => same(t, typed));
  const options = typed && !exact ? [...found, typed] : found;

  const edit = (text: string) => {
    setDraft(text);
    setActive(-1);
  };
  const add = (tag: string) => {
    if (tag) onAdd(tag);
    edit("");
  };
  const close = (refocus: boolean) => {
    closed.current = true;
    onClose(refocus);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const tag = (e.key === "Enter" && options[active]) || exact || typed;
      if (tag) add(tag);
      else if (e.key === "Enter") close(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Backspace" && !draft && !e.repeat) {
      onRemoveLast();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (options.length === 0) return;
      if (e.key === "ArrowDown") setActive((active + 1) % options.length);
      else setActive(active <= 0 ? options.length - 1 : active - 1);
    }
  };

  return (
    <>
      <label className="tag-pill draft">
        <span aria-hidden>#</span>
        <input
          ref={input}
          className="tag-input"
          placeholder="tag"
          aria-label="New tag"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (closed.current) return;
            add(exact ?? typed);
            close(false);
          }}
        />
      </label>
      {options.length > 0 && (
        <div
          id={listId}
          role="listbox"
          aria-label="Tags"
          className="menu tag-suggestions"
          popover="manual"
          ref={showOnMount}
          // Keeps the field focused, so its blur does not add the half-typed text first.
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((t, i) => (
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
              {i === found.length && <span className="create">Create</span>}
              <span className="tag-pill">
                <span className="tag-text">#{t}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** A project's tags, edited in place: a cross on the hovered tag, and a plus that becomes a new tag. */
export function Tags({
  id,
  adding,
  onAdding,
  large,
}: {
  id: string;
  adding: boolean;
  onAdding: (on: boolean) => void;
  large?: boolean;
}) {
  const tags = useStore((s) => s.settings.tags[id] ?? NO_TAGS);
  const setTags = useStore((s) => s.setTags);
  const known = useKnownTags().filter((t) => !tags.includes(t));
  const plus = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!adding && refocus.current) plus.current?.focus();
    refocus.current = false;
  }, [adding]);

  return (
    // Editing tags in a list row does not select the project.
    <span
      className={`tag-list ${large ? "large" : ""}`}
      role="group"
      aria-label="Personal tags"
      onClick={(e) => e.stopPropagation()}
    >
      {tags.map((t) => (
        <span key={t} className="tag-pill">
          <span className="tag-text">#{t}</span>
          <button
            type="button"
            aria-label={`Remove tag ${t}`}
            data-tip={`Remove #${t}`}
            onClick={() => {
              setTags(
                id,
                tags.filter((x) => x !== t),
              );
              plus.current?.focus();
            }}
          >
            <X size={large ? 12 : 11} aria-hidden />
          </button>
        </span>
      ))}
      {adding && (
        <TagDraft
          known={known}
          onAdd={(t) => !tags.some((x) => same(x, t)) && setTags(id, [...tags, t])}
          onRemoveLast={() => setTags(id, tags.slice(0, -1))}
          onClose={(back) => {
            refocus.current = back;
            onAdding(false);
          }}
        />
      )}
      <button
        ref={plus}
        type="button"
        className="tag-add"
        hidden={adding}
        aria-label="Add a tag"
        data-tip="Add a tag"
        onClick={() => onAdding(true)}
      >
        <Plus size={large ? 14 : 12} aria-hidden />
      </button>
    </span>
  );
}
