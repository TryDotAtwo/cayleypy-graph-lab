(() => {
  "use strict";

  const root = document.documentElement;
  const browser = window.matchMedia("(prefers-color-scheme: dark)");
  const key = "cayleypy-theme";
  const override = value => value === "light" || value === "dark" ? value : "system";
  function readMode() {
    try { return override(window.localStorage.getItem(key)); } catch { return "system"; }
  }
  let mode = readMode();
  let syncPicker;

  function applyTheme() {
    const theme = mode === "system" ? (browser.matches ? "dark" : "light") : mode;
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content", theme === "dark" ? "#18191d" : "#faf9f5"
    );
    if (changed) window.dispatchEvent(new Event("cayley-themechange"));
  }

  applyTheme();
  browser.addEventListener("change", applyTheme);
  window.addEventListener("storage", event => {
    if (event.key !== key && event.key !== null) return;
    mode = readMode();
    applyTheme();
    syncPicker?.();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.getElementById("theme-toggle");
    const menu = document.getElementById("theme-options");
    if (!toggle || !menu) return;

    const picker = toggle.parentElement;
    const options = Array.from(menu.querySelectorAll("[data-theme-choice]"));
    const paths = {system: "#i-screen", light: "#i-sun", dark: "#i-moon"};

    function syncControls() {
      toggle.setAttribute("aria-label", "Theme: " + mode);
      toggle.setAttribute("title", "Theme: " + mode);
      toggle.querySelector("use").setAttribute("href", paths[mode]);
      options.forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.themeChoice === mode));
      });
    }

    function setOpen(open) {
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      if (open) options.find(button => button.dataset.themeChoice === mode)?.focus();
    }

    toggle.addEventListener("click", () => setOpen(menu.hidden));
    menu.addEventListener("click", event => {
      const option = event.target.closest("[data-theme-choice]");
      if (!option) return;
      mode = option.dataset.themeChoice;
      try {
        if (mode === "system") window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, mode);
      } catch {}
      applyTheme();
      syncControls();
      setOpen(false);
      toggle.focus();
    });
    picker.addEventListener("keydown", event => {
      if (event.key === "Escape" && !menu.hidden) {
        event.preventDefault();
        setOpen(false);
        toggle.focus();
      }
    });
    function dismissOutside(event) {
      if (!menu.hidden && !picker.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    syncPicker = syncControls;
    syncControls();
  });
})();
