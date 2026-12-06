"use strict";

(function (root) {
  const domains = {
    acute: "急性治療",
    prevention: "預防治療",
    moh: "藥物過度使用性頭痛",
    cluster: "TACs／叢集性頭痛",
    special: "特殊族群",
  };
  const societies = {
    IHS: "IHS · 國際頭痛學會",
    AHS: "AHS · 美國頭痛學會",
    EHF: "EHF · 歐洲頭痛聯盟",
    THS: "THS · 台灣頭痛學會",
    JHS: "JHS · 日本頭痛學會",
    EAN: "EAN · 歐洲神經學學會",
  };
  const trialFields = {
    methods: "Methods · 研究方法",
    inclusion_criteria: "Inclusion Criteria · 納入條件",
    exclusion_criteria: "Exclusion Criteria · 排除條件",
    number_of_inclusion: "Number of Inclusion · 納入人數",
    moa: "Target · 靶點",
    conclusion: "Conclusion · 研究結論",
    pitfalls_and_limitations: "Pitfalls & Limitations · 研究限制",
  };
  const listFields = new Set(["inclusion_criteria", "exclusion_criteria", "pitfalls_and_limitations"]);
  const text = value => typeof value === "string" && Boolean(value.trim());
  const https = value => {
    if (!text(value)) return false;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  };
  const year = value => Number.isInteger(value) && value >= 1900;
  const unique = (rows, key) => new Set(rows.map(row => row[key])).size === rows.length;
  const allText = (value, keys) => keys.every(key => text(value[key]));

  function validate(data) {
    const valid = data?.schema_version === 1 && /^\d{4}-\d{2}-\d{2}$/.test(data.reviewed_on) &&
      Array.isArray(data.guidelines) && data.guidelines.length &&
      data.guidelines.every(g => g && year(g.year) && Object.hasOwn(societies, g.society) &&
        Object.hasOwn(domains, g.domain) && https(g.url) && allText(g, [
          "id", "title", "conclusion", "first_line", "second_line", "evidence", "precautions", "citation", "locator",
        ])) && unique(data.guidelines, "id") &&
      Array.isArray(data.trials) && data.trials.length &&
      data.trials.every(t => t && year(t.year) && /^\d+$/.test(t.pmid) &&
        /^NCT\d{8}$/.test(t.registry_id) && /^10\.\d{4,9}\/\S+$/.test(t.doi) &&
        allText(t, ["name", "title", "phase", "intervention", "category", "journal",
          "study_design", "primary_endpoint_result", "citation", "source_depth"]) &&
        t.structured_summary && Object.keys(t.structured_summary).length === Object.keys(trialFields).length &&
        Object.keys(trialFields).every(key => {
          const value = t.structured_summary[key];
          return listFields.has(key) ? Array.isArray(value) && value.length && value.every(text) : text(value);
        })) && unique(data.trials, "pmid");
    if (!valid) throw new Error("臨床資料庫格式有誤。");
    return data;
  }

  const searchTerms = query => query.normalize("NFKC").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  function matches(row, terms) {
    const haystack = [...Object.values(row), ...Object.values(row.structured_summary || {}).flat(),
      domains[row.domain], societies[row.society]].join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
  }

  const api = { validate, matches, searchTerms };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DigestClinicalLibrary = api;
  if (typeof document === "undefined") return;

  const byId = id => document.getElementById(id);
  if (!byId("clinical-search")) return;
  const { node, card, fields, appendMechanisms, sources } = root.DigestEvidence;
  const search = byId("clinical-search");
  const society = byId("society-filter");
  const domain = byId("domain-filter");
  const category = byId("trial-filter");
  const status = byId("clinical-load-status");
  const retry = byId("clinical-retry");
  const comparison = byId("guidelines").closest("details");
  let data;
  const pageSizes = { guideline: 3, trial: 6 };
  const limits = { ...pageSizes };

  function guidelineCard(g) {
    const { details, body } = card({
      title: g.title,
      metadata: [g.society, g.year, domains[g.domain]],
      conclusion: g.conclusion,
      metrics: [["第一線選項", g.first_line], ["證據與分級", g.evidence]],
    });
    body.append(fields([
      ["後續選項", g.second_line],
      ["禁忌與注意事項", g.precautions],
      ["原始指引與定位", g.citation + "\n" + g.locator],
    ]), sources([["原始指引 ↗", g.url]], g.citation));
    return details;
  }

  function trialCard(t) {
    const s = t.structured_summary;
    const { details, body } = card({
      title: `${t.name} · ${t.intervention}`,
      metadata: [t.journal, t.year, `${t.phase} · ${t.study_design}`],
      conclusion: s.conclusion,
      metrics: [["Target / MOA", s.moa], ["樣本數 N", s.number_of_inclusion]],
    });
    const detailsList = fields([
      ["原文標題", t.title],
      ["Primary Endpoint · 主要終點", t.primary_endpoint_result],
      ...Object.entries(trialFields)
        .filter(([key]) => key !== "moa")
        .map(([key, label]) => [label, s[key]]),
      ["資料來源", t.source_depth],
    ]);
    appendMechanisms(detailsList, root.DigestDrugInfo.lookup(t.intervention), "依試驗的介入藥物查對藥理來源。");
    body.append(detailsList, sources([
      ["PubMed ↗", `https://pubmed.ncbi.nlm.nih.gov/${t.pmid}/`],
      ["DOI ↗", `https://doi.org/${encodeURI(t.doi)}`],
      ["試驗登錄 ↗", `https://clinicaltrials.gov/study/${t.registry_id}`],
    ], t.citation));
    return details;
  }

  function render() {
    if (!data) return;
    const terms = searchTerms(search.value);
    const guidelines = data.guidelines.filter(g =>
      (!society.value || g.society === society.value) && (!domain.value || g.domain === domain.value) && matches(g, terms));
    const trials = data.trials.filter(t => (!category.value || t.category === category.value) && matches(t, terms));
    showResults("guideline", guidelines, guidelineCard, "則指引摘要");
    showResults("trial", trials, trialCard, "項試驗");
  }

  function showResults(kind, rows, buildCard, unit) {
    const count = Math.min(limits[kind], rows.length);
    byId(`clinical-${kind}-count`).textContent = `${rows.length} ${unit}`;
    byId(`clinical-${kind}s`).replaceChildren(...(count ? rows.slice(0, count).map(buildCard) :
      [node("p", "state-panel", "找不到符合條件的資料。")]));
    byId(`clinical-${kind}-more`).hidden = count >= rows.length;
  }

  function addOptions(select, options) {
    select.replaceChildren(select.options[0], ...options.map(([value, label]) => new Option(label, value)));
  }

  async function load() {
    status.textContent = "正在讀取臨床資料庫…";
    retry.hidden = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const [response] = await Promise.all([
        fetch("./data/clinical_library.json", { cache: "no-store", signal: controller.signal }),
        root.DigestDrugInfo.load(),
      ]);
      if (!response.ok) throw new Error("Clinical library unavailable");
      data = validate(await response.json());
      addOptions(society, Object.entries(societies));
      addOptions(domain, Object.entries(domains));
      addOptions(category, [...new Set(data.trials.map(trial => trial.category))].map(value => [value, value]));
      const offline = response.headers.get("X-Digest-Cache") === "offline";
      status.textContent = `資料查核 ${data.reviewed_on}${offline ? " · 離線副本" : ""}`;
      render();
    } catch {
      status.textContent = "暫時無法讀取臨床資料庫。";
      retry.hidden = false;
    } finally {
      clearTimeout(timeout);
    }
  }

  function openComparisonLink() {
    if (root.location.hash === "#guidelines") {
      comparison.open = true;
      byId("guidelines").scrollIntoView();
    }
  }

  let comparisonMounted = false;
  function mountComparison() {
    if (comparison.open && !comparisonMounted) {
      comparisonMounted = true;
      root.DigestGuidelines.mount();
    }
  }

  for (const control of [search, society, domain, category]) {
    control.addEventListener("input", () => {
      Object.assign(limits, pageSizes);
      render();
    });
  }
  for (const kind of Object.keys(pageSizes)) {
    byId(`clinical-${kind}-more`).addEventListener("click", () => {
      const previous = limits[kind];
      limits[kind] += pageSizes[kind];
      render();
      byId(`clinical-${kind}s`).children[previous]?.querySelector("summary")?.focus();
    });
  }
  retry.addEventListener("click", load);
  comparison.addEventListener("toggle", mountComparison);
  root.addEventListener("hashchange", openComparisonLink);
  openComparisonLink();
  mountComparison();
  root.DigestEvidence.registerWorker().then(load).then(openComparisonLink);
})(globalThis);
