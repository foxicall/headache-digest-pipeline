"use strict";

(function (root) {
  const nonempty = value => typeof value === "string" && Boolean(value.trim());
  const hasHan = value => /[\u3400-\u9fff]/u.test(value);
  const englishName = value => nonempty(value) && /[A-Za-z]/.test(value) && /^[\x20-\x7E]+$/.test(value);
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function sourceAllowed(source) {
    if (!nonempty(source?.label) || !nonempty(source.url)) return false;
    try {
      const url = new URL(source.url);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }

  function validate(data) {
    if (!Array.isArray(data) || !data.length) throw new Error("Invalid drug mechanism catalog");
    const names = new Set();
    for (const entry of data) {
      if (!englishName(entry?.name) || !Array.isArray(entry.aliases) || !entry.aliases.every(nonempty) ||
          !nonempty(entry.mechanism) || (entry.target !== undefined && !nonempty(entry.target)) ||
          !Array.isArray(entry.sources) || !entry.sources.length || !entry.sources.every(sourceAllowed)) {
        throw new Error("Invalid drug mechanism entry");
      }
      const name = entry.name.toLowerCase();
      if (names.has(name)) throw new Error("Duplicate drug mechanism entry");
      names.add(name);
    }
    return data;
  }

  function validateAliases(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        !Object.entries(data).every(([alias, name]) => hasHan(alias) && englishName(name))) {
      throw new Error("Invalid drug name aliases");
    }
    return data;
  }

  function compile(mechanisms, aliases) {
    const substitutions = new Map(Object.entries(aliases));
    const matchers = mechanisms.map(drug => {
      const terms = [drug.name, ...drug.aliases];
      const localized = terms.filter(hasHan);
      const english = terms.filter(term => !hasHan(term));
      for (const alias of localized) {
        if (!substitutions.has(alias)) substitutions.set(alias, drug.name);
      }
      const wordMatch = new RegExp(
        `(?:^|[^a-z0-9])(?:${english.map(escapeRegex).join("|")})(?=$|[^a-z0-9])`, "i",
      );
      return { drug, localized, wordMatch };
    });
    const terms = [...substitutions.keys()].sort((a, b) => b.length - a.length);
    const pattern = terms.length > 0 ? new RegExp(terms.map(escapeRegex).join("|"), "g") : null;
    const pad = char => char && /[\u3400-\u9fffA-Za-z0-9]/.test(char) ? " " : "";

    function normalize(text) {
      return pattern ? text.replace(pattern, (alias, index) => {
        const name = substitutions.get(alias);
        return pad(text[index - 1]) + name + pad(text[index + alias.length]);
      }) : text;
    }

    function lookup(text) {
      const normalized = normalize(text);
      const matchedAliases = new Set(pattern ? text.match(pattern) : []);
      return matchers
        .filter(({ localized, wordMatch }) =>
          wordMatch.test(normalized) || localized.some(alias => matchedAliases.has(alias)))
        .map(({ drug }) => drug);
    }
    return { normalize, lookup };
  }

  async function fetchVerified(path, validator) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(path, { cache: "no-store", signal: controller.signal });
      if (!response.ok) return null;
      return validator(await response.json());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  let entries = [];
  let aliases = {};
  let catalog = compile(entries, aliases);
  let pending;

  async function load() {
    if (entries.length && Object.keys(aliases).length) return;
    pending ||= Promise.all([
      entries.length ? entries : fetchVerified("./data/drug_mechanisms.json", validate),
      Object.keys(aliases).length ? aliases : fetchVerified("./data/drug_name_aliases.json", validateAliases),
    ]).then(([mechanisms, nameAliases]) => {
      entries = mechanisms || entries;
      aliases = nameAliases || aliases;
      catalog = compile(entries, aliases);
      pending = null;
    });
    return pending;
  }

  const api = {
    validate, validateAliases, compile, load,
    lookup: text => catalog.lookup(text),
    normalize: text => catalog.normalize(text),
    hasMechanisms: () => Boolean(entries.length),
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DigestDrugInfo = api;
})(globalThis);
