(() => {
  "use strict";
  const byId = id => document.getElementById(id);

  const board = byId("advisors");
  const boardTitle = byId("board-title");
  const boardDivider = document.querySelector(".board-divider");
  const footer = document.querySelector("body > footer");
  const hero = byId("graph-lab");
  const sections = [
    ["graph-lab", ".pitch", {last: "#experiments"}],
    ["experiments", "#experiments", {tabs: ".mode-tabs [role=tab]"}],
    ["project", "#project > .frame", {heading: "#directions-title"}],
    ["puzzles-as-graphs", "#puzzles-as-graphs > .frame", {heading: "#views-title", tabs: ".example-tabs [role=tab]"}],
    ["gallery", ".gallery-intro", {heading: "#gallery-title", last: ".gallery-lab"}],
    ["research", "#research > .frame", {heading: "#research-title"}],
    ["community", ".community-panel"],
    ["advisors", "#advisors", {last: "body > footer"}]
  ].map(([id, first, {last = first, tabs, heading} = {}]) => ({
    first: document.querySelector(first),
    last: document.querySelector(last),
    heading: heading ? document.querySelector(heading) : null,
    targets: [byId(id), ...(tabs ? document.querySelectorAll(tabs) : [])]
  }));
  const anchors = new Map(sections.flatMap(({targets}) => targets.map(target => [target.id, target])));
  // Keep previously shared section links working.
  anchors.set("project-directions", anchors.get("project"));
  anchors.set("graph-views", anchors.get("puzzles-as-graphs"));
  anchors.set("board", board);
  const root = document.documentElement;
  const header = document.querySelector(".topbar");
  // The visible heading starts just below the top of its text box.
  const headingInset = heading => parseFloat(getComputedStyle(heading).fontSize) * 0.11;
  function measureAnchors() {
    board.style.setProperty("--footer-height", footer.getBoundingClientRect().height + "px");
    // Use the space above the title as part of the gap below the divider.
    const boardStartSpace = boardTitle.getBoundingClientRect().top - board.getBoundingClientRect().top + headingInset(boardTitle);
    boardDivider.style.setProperty("--board-start-space", boardStartSpace + "px");
    const headerHeight = header.getBoundingClientRect().height;
    const pageInset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const viewportHeight = root.clientHeight - headerHeight;
    for (const {first, last, heading, targets} of sections) {
      const start = first.getBoundingClientRect();
      const end = last.getBoundingClientRect();
      const contentBottom = Math.max(start.bottom, end.bottom);
      if (targets[0] === hero) {
        // Extend the space after the first screen without moving its centered content.
        const endSpace = hero.getBoundingClientRect().bottom - contentBottom;
        hero.style.setProperty("--hero-end-space", endSpace + "px");
      }
      const contentTop = Math.min(start.top, end.top) + (heading ? headingInset(heading) : 0);
      const contentHeight = contentBottom - contentTop;
      const room = viewportHeight - contentHeight;
      const desiredTop = headerHeight + (room >= 0 ? room / 2 : 14);
      for (const target of targets) {
        // Native scrolling aligns the fragment, which can sit outside the content bounds.
        const contentOffset = contentTop - target.getBoundingClientRect().top;
        target.style.scrollMarginTop = (desiredTop - contentOffset - pageInset) + "px";
      }
    }
  }
  const anchorSize = new ResizeObserver(measureAnchors);
  anchorSize.observe(header);
  for (const {first, last} of sections) {
    anchorSize.observe(first);
    anchorSize.observe(last);
  }
  window.addEventListener("resize", measureAnchors);
  measureAnchors();

  function alignSectionHash() {
    const hash = location.hash;
    const target = anchors.get(hash.slice(1));
    if (!target) return;
    // Let linked tabs and history traversal settle before measuring the destination.
    requestAnimationFrame(() => {
      if (location.hash !== hash) return;
      const canonicalHash = "#" + target.id;
      if (hash !== canonicalHash) history.replaceState(history.state, "", canonicalHash);
      measureAnchors();
      target.scrollIntoView({block: "start"});
    });
  }
  window.addEventListener("hashchange", alignSectionHash);
  document.addEventListener("DOMContentLoaded", alignSectionHash, {once: true});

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
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const trigger = event.target.closest("a[data-dialog]");
    if (!trigger) {
      const link = event.target.closest('a[href^="#"]');
      if (link && anchors.has(link.hash.slice(1))) {
        measureAnchors();
        if (link.hash === location.hash) alignSectionHash();
      }
      return;
    }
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
  }
  window.addEventListener("hashchange", followHash);
  followHash();
})();
