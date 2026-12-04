"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const library = require("../assets/clinical-library.js");
const data = require("../data/clinical_library.json");

test("the curated library has valid native guideline fields and exact trial summaries", () => {
  assert.equal(library.validate(data), data);
  for (const mutate of [
    copy => { copy.guidelines[0].url = "javascript:alert(1)"; },
    copy => { copy.trials[0].registry_id = "NCT000"; },
    copy => { copy.trials[1].pmid = copy.trials[0].pmid; },
    copy => { copy.trials[0].structured_summary.participants_feature = "unexpected"; },
    copy => { delete copy.trials[0].structured_summary.moa; },
  ]) {
    const copy = structuredClone(data);
    mutate(copy);
    assert.throws(() => library.validate(copy));
  }
});

test("search distinguishes acute and preventive rimegepant and accepts fullwidth terms", () => {
  const matches = query => data.trials.filter(trial => library.matches(trial, library.searchTerms(query)));
  assert.deepEqual(matches("ｂｈｖ３０００-３０３ RIMEGEPANT").map(t => t.registry_id), ["NCT03461757"]);
  assert.deepEqual(matches("BHV3000-305 rimegepant 隔日").map(t => t.registry_id), ["NCT03732638"]);
  assert.deepEqual(matches("eptinezumab 慢性").map(t => t.name), ["PROMISE-2", "DELIVER"]);
});
