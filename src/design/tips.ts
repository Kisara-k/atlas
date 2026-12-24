// The hover box with laid-out content, which theme-kit's text tooltip (`data-tooltip`) does not have.
// A control with a `data-tip` attribute shows the `.tip-source` element beside it: after a short hover
// or on keyboard focus, below the control (above when there is no room), until a click, scroll or Escape.

const SHOW_AFTER = 150;

export function installTips(): () => void {
  const box = document.createElement("div");
  box.className = "tip";
  box.setAttribute("popover", "manual");
  box.setAttribute("role", "tooltip");
  document.body.append(box);

  let target: HTMLElement | null = null;
  let timer = 0;

  const hide = () => {
    window.clearTimeout(timer);
    target = null;
    if (box.matches(":popover-open")) box.hidePopover();
  };

  const show = (el: HTMLElement) => {
    const source = el.parentElement?.querySelector<HTMLElement>(":scope > .tip-source");
    if (!source || !el.isConnected) return;
    box.replaceChildren(...[...source.childNodes].map((n) => n.cloneNode(true)));
    if (!box.matches(":popover-open")) box.showPopover();
    const at = el.getBoundingClientRect();
    const size = box.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, at.left + at.width / 2 - size.width / 2),
      window.innerWidth - size.width - 8,
    );
    const below = at.bottom + 7;
    const top = below + size.height > window.innerHeight - 8 ? at.top - size.height - 7 : below;
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
  };

  const enter = (el: HTMLElement, wait: number) => {
    if (el === target) return;
    const moving = target !== null && box.matches(":popover-open");
    window.clearTimeout(timer);
    target = el;
    if (moving) show(el);
    else timer = window.setTimeout(() => target === el && show(el), wait);
  };

  const tipOf = (node: EventTarget | null) =>
    node instanceof Element ? node.closest<HTMLElement>("[data-tip]") : null;

  const over = (e: PointerEvent) => {
    const el = tipOf(e.target);
    if (el) enter(el, SHOW_AFTER);
    else if (target) hide();
  };
  const focus = (e: FocusEvent) => {
    const el = tipOf(e.target);
    if (el && el.matches(":focus-visible")) enter(el, 0);
  };
  const key = (e: KeyboardEvent) => e.key === "Escape" && hide();

  document.addEventListener("pointerover", over);
  document.addEventListener("focusin", focus);
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("scroll", hide, true);
  document.addEventListener("keydown", key);
  window.addEventListener("blur", hide);
  return () => {
    document.removeEventListener("pointerover", over);
    document.removeEventListener("focusin", focus);
    document.removeEventListener("focusout", hide);
    document.removeEventListener("pointerdown", hide, true);
    document.removeEventListener("scroll", hide, true);
    document.removeEventListener("keydown", key);
    window.removeEventListener("blur", hide);
    box.remove();
  };
}
