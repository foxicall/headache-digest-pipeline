"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { compile, validate, validateAliases } = require("../assets/drug-info.js");

const psilocybin = {
  name: "psilocybin",
  aliases: ["賽洛西賓"],
  mechanism: "轉化為 psilocin，後者作用於 5-HT2A 受體。",
  sources: [{url: "https://pubmed.ncbi.nlm.nih.gov/30685771/", label: "Reference"}],
};

test("archive drug aliases and visible titles share exact drug lookups", () => {
  const steroid = {...psilocybin, name: "prednisolone", aliases: ["潑尼松龍"]};
  const drugs = compile(validate([psilocybin, steroid]), validateAliases({
    "西洛西賓": "psilocybin", "甲基潑尼松龍": "methylprednisolone",
  }));
  assert.equal(drugs.normalize("接受賽洛西賓，並使用甲基潑尼松龍。"), "接受 psilocybin，並使用 methylprednisolone。");
  assert.deepEqual(drugs.lookup("盲測西洛西賓或 PSILOCYBIN 的效果"), [psilocybin]);
  assert.deepEqual(drugs.lookup("Psilocybin-associated headache"), [psilocybin]);
  assert.deepEqual(drugs.lookup("antipsilocybinlike"), []);
  assert.deepEqual(drugs.lookup("接受安慰劑或甲基潑尼松龍"), []);
});

test("translation aliases preserve salt forms while mechanism lookup still matches", () => {
  const naproxen = {...psilocybin, name: "naproxen", aliases: ["萘普生鈉"]};
  const drugs = compile([naproxen], {"萘普生鈉": "naproxen sodium"});
  assert.equal(drugs.normalize("使用萘普生鈉"), "使用 naproxen sodium");
  assert.deepEqual(drugs.lookup("萘普生鈉治療"), [naproxen]);
});

test("uncitable entries and executable or credentialed source URLs are rejected", () => {
  assert.throws(() => validate([{...psilocybin, sources: []}]));
  for (const url of ["javascript:alert(1)", "https://name:pass@example.com"]) {
    assert.throws(() => validate([{...psilocybin, sources: [{url, label: "Reference"}]}]));
  }
  assert.throws(() => validateAliases({"賽洛西賓": "賽洛西賓"}));
});
