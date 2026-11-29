(() => {
  "use strict";
  const byId = id => document.getElementById(id);

  const community = byId("community");
  const panel = community.querySelector(".community-panel");
  const header = document.querySelector(".topbar");
  function measureCommunityAnchor() {
    const panelBox = panel.getBoundingClientRect();
    const headerHeight = header.getBoundingClientRect().height;
    const room = document.documentElement.clientHeight - headerHeight - panelBox.height;
    const panelTop = headerHeight + (room >= 0 ? room / 2 : 14);
    // The fragment targets the containing section, before its top padding.
    const sectionPadding = panelBox.top - community.getBoundingClientRect().top;
    const pageInset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    community.style.scrollMarginTop = (panelTop - sectionPadding - pageInset) + "px";
  }
  const anchorSize = new ResizeObserver(measureCommunityAnchor);
  anchorSize.observe(panel);
  anchorSize.observe(header);
  window.addEventListener("resize", measureCommunityAnchor);
  measureCommunityAnchor();

  const dialog = byId("resources");
  const resources = window.CayleyResources;
  let opener;
  function showResources(key, trigger) {
    if (!Object.hasOwn(resources, key)) return;
    const group = resources[key];
    opener = trigger?.closest("#project-menu") ? document.querySelector(".mobile-toggle") : trigger;
    byId("dialog-title").textContent = group.title;
    const links = group.links.map(([label, href]) => {
      const link = document.createElement("a");
      link.className = "resource-row";
      link.href = href;
      link.textContent = label;
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("class", "icon");
      icon.setAttribute("aria-hidden", "true");
      const use = document.createElementNS(icon.namespaceURI, "use");
      use.setAttribute("href", "#i-external");
      icon.append(use);
      link.append(icon);
      return link;
    });
    byId("dialog-body").replaceChildren(...links);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector(".close").focus({ preventScroll: true });
  }
  document.addEventListener("click", event => {
    const trigger = event.target.closest("a[data-dialog]");
    if (!trigger || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showResources(trigger.dataset.dialog, trigger);
  });
  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (Object.hasOwn(resources, location.hash.slice(1))) history.replaceState(null, "", location.pathname + location.search);
    opener?.focus({ preventScroll: true });
  });
  function followHash() {
    const key = location.hash.slice(1);
    if (Object.hasOwn(resources, key)) showResources(key);
    if (key === "community") {
      // History traversal may restore an old manual scroll position after
      // fragment navigation. Resolve the fragment against the current layout.
      requestAnimationFrame(() => {
        if (location.hash !== "#community") return;
        measureCommunityAnchor();
        community.scrollIntoView({block: "start"});
      });
    }
  }
  window.addEventListener("hashchange", followHash);
  followHash();
})();
