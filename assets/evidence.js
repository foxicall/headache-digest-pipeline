"use strict";

window.DigestEvidence = (() => {
  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function bottomLine(summary) {
    if (typeof Intl.Segmenter === "function") {
      const sentences = new Intl.Segmenter("zh-Hant", { granularity: "sentence" }).segment(summary.trim());
      return sentences[Symbol.iterator]().next().value?.segment.trim() || summary;
    }
    return summary.match(/^[\s\S]*?[。！？]/)?.[0] || summary;
  }

  function card({ title, metadata, conclusion, metrics }) {
    const details = node("details", "evidence-card");
    const summary = node("summary", "evidence-surface");
    const meta = node("span", "evidence-meta");
    metadata.forEach((value, index) => meta.append(node("span", index === 0 ? "journal-tag" : "", value)));
    const heading = node("h3", "evidence-title", title);
    const indicator = node("span", "disclosure-icon");
    indicator.setAttribute("aria-hidden", "true");
    const takeaway = node("span", "evidence-takeaway", conclusion);
    summary.append(meta, heading, indicator, takeaway);
    if (metrics?.length) {
      const strip = node("dl", "vital-strip");
      for (const [label, value] of metrics) {
        const pair = node("div");
        pair.append(node("dt", "", label), node("dd", "", value));
        strip.append(pair);
      }
      summary.append(strip);
    }
    const body = node("div", "evidence-body");
    details.append(summary, body);
    return { details, body };
  }

  function fields(entries) {
    const list = node("dl", "evidence-fields");
    for (const [label, content, hint] of entries) {
      const field = node("div");
      const value = node("dd");
      if (Array.isArray(content)) {
        const items = node("ul");
        content.forEach(text => items.append(node("li", "", text)));
        value.append(items);
      } else {
        value.textContent = content;
      }
      field.append(node("dt", "", label));
      if (hint) value.append(node("p", "overview-note", hint));
      field.append(value);
      list.append(field);
    }
    return list;
  }

  function sourceLink(label, url) {
    const link = node("a", "text-action", label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function appendMechanisms(list, drugs, scope) {
    const field = node("div", "mechanism-field");
    const value = node("dd");
    if (drugs.length) {
      for (const drug of drugs) {
        const paragraph = node("p");
        paragraph.append(node("strong", "", drug.name + " "), document.createTextNode(drug.mechanism));
        const links = node("div", "evidence-links");
        drug.sources.forEach(({ url, label }) => links.append(sourceLink(label + " ↗", url)));
        value.append(paragraph, links);
      }
      value.append(node("p", "overview-note", scope));
    } else {
      value.textContent = DigestDrugInfo.hasMechanisms()
        ? "未找到可核對的藥物作用機轉。"
        : "目前無法載入藥物作用機轉資料。";
    }
    field.append(node("dt", "", "Mechanism of action · 作用機轉"), value);
    list.append(field);
  }

  function sources(links, citation) {
    const actions = node("div", "evidence-links");
    for (const [name, url] of links) actions.append(sourceLink(name, url));
    const copy = node("button", "text-action", "複製引用");
    copy.type = "button";
    const status = node("span", "copy-status");
    status.setAttribute("role", "status");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(citation);
        status.textContent = "已複製引用";
      } catch {
        status.textContent = "無法自動複製。可在下方選取引用文字。";
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
    });
    const fallback = node("textarea", "citation-fallback");
    fallback.value = citation;
    fallback.readOnly = true;
    fallback.hidden = true;
    fallback.setAttribute("aria-label", "引用文字");
    actions.append(copy, status, fallback);
    return actions;
  }

  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing) return;
    const editing = event.target.closest?.("input, select, textarea, [contenteditable]");
    const quickSearch = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
    if (!quickSearch && !(event.key === "/" && !editing && !event.altKey && !event.metaKey && !event.ctrlKey)) return;
    const search = document.querySelector("[data-search]");
    if (search) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });

  async function registerWorker() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    try {
      await navigator.serviceWorker.register("./sw.js");
      if (navigator.serviceWorker.controller) return;
      await new Promise(resolve => {
        let timer;
        function finish() {
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener("controllerchange", finish);
          resolve();
        }
        navigator.serviceWorker.addEventListener("controllerchange", finish);
        timer = setTimeout(finish, 1500);
      });
    } catch {
      // Both pages can fetch their data online without a service worker.
    }
  }

  return { node, bottomLine, card, fields, appendMechanisms, sources, registerWorker };
})();
