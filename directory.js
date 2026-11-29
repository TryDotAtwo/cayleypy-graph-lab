(() => {
  "use strict";
  const picker = document.getElementById("project-topic");
  const panels = Array.from(document.querySelectorAll("#project-topic-details [data-topic]"));
  if (!picker) return;

  function select(key) {
    if (!panels.some(panel => panel.dataset.topic === key)) return false;
    picker.value = key;
    for (const panel of panels) panel.hidden = panel.dataset.topic !== key;
    return true;
  }
  picker.addEventListener("change", () => select(picker.value));
  select(picker.value);
  window.CayleyDirectory = { select };
})();
