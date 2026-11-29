(() => {
  "use strict";

  const menu = document.getElementById("project-menu");
  const toggle = document.querySelector(".mobile-toggle");

  function setOpen(open) {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector("a").focus({preventScroll: true});
  }

  toggle.addEventListener("click", () => setOpen(menu.hidden));
  function dismissOutside(event) {
    if (!menu.hidden && !event.target.closest("#project-menu,.mobile-toggle")) setOpen(false);
  }
  document.addEventListener("pointerdown", dismissOutside);
  document.addEventListener("focusin", dismissOutside);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || menu.hidden) return;
    setOpen(false);
    toggle.focus();
  });
  menu.addEventListener("click", event => {
    if (event.target.closest("a")) setOpen(false);
  });
  window.matchMedia("(max-width: 1080px)").addEventListener("change", event => {
    if (!event.matches) setOpen(false);
  });
})();
