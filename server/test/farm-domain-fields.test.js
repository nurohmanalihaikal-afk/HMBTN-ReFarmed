"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateFarmState, emptyFarmState } = require("../src/farm-domain");

test("field snapshots preserve exactly eight guest-memory bytes", () => {
  const state = emptyFarmState();
  state.fields.push({ region: "farm", x: 44, row: 24, recordHex: "6701670100000000" });
  state.fields.push({ region: "greenhouse", x: 6, row: 37, recordHex: "6701670100000000" });
  assert.equal(validateFarmState(state), state);
});

test("field snapshots reject malformed bytes and coordinates outside BTN grids", () => {
  const malformed = emptyFarmState();
  malformed.fields.push({ region: "farm", x: 0, row: 0, recordHex: "6701" });
  assert.throws(() => validateFarmState(malformed), /exactly 8 bytes/);
  const outside = emptyFarmState();
  outside.fields.push({ region: "greenhouse", x: 7, row: 0, recordHex: "6701670100000000" });
  assert.throws(() => validateFarmState(outside), { message: "fields[0].x is out of range" });
});

test("field snapshots reject duplicate grid coordinates", () => {
  const state = emptyFarmState();
  const field = { region: "farm", x: 2, row: 3, recordHex: "6701670100000000" };
  state.fields = [field, { ...field }];
  assert.throws(() => validateFarmState(state), /Duplicate field coordinate/);
});
