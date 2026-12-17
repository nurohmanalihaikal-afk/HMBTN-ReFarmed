"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateFarmState, emptyFarmState } = require("../src/farm-domain");

test("empty farm has a complete versioned baseline", () => {
  const state = emptyFarmState();
  assert.equal(validateFarmState(state), state);
  assert.equal(state.calendar.day, 1);
  assert.deepEqual(state.fields, []);
  assert.deepEqual(state.animals, []);
});

test("raw BTN field records, animal care and separate inventory containers are accepted", () => {
  const state = emptyFarmState();
  state.fields.push({ region: "farm", x: 12, row: 8, recordHex: "6701670100000000" });
  state.fields.push({ region: "greenhouse", x: 6, row: 37, recordHex: "6701670100000000" });
  state.animals.push({ id: "cow-1", kind: "cow", affection: 50, fed: true, talked: false, productReady: false });
  state.inventory.push({ container: "backpack", slot: 0, itemId: 44, quantity: 8 });
  state.inventory.push({ container: "fridge", slot: 0, itemId: 91, quantity: 2 });
  assert.equal(validateFarmState(state), state);
});

test("farm rejects unsupported versions, invalid calendar and unknown buildings", () => {
  const state = emptyFarmState();
  state.schemaVersion = 2;
  assert.throws(() => validateFarmState(state), /schemaVersion/);
  const badDate = emptyFarmState();
  badDate.calendar.day = 31;
  assert.throws(() => validateFarmState(badDate), /calendar.day/);
  const badBuilding = emptyFarmState();
  badBuilding.buildings.secret_room = true;
  assert.throws(() => validateFarmState(badBuilding), /Unknown building/);
});

test("farm rejects duplicate field coordinates and duplicate animal identities", () => {
  const state = emptyFarmState();
  const field = { region: "farm", x: 0, row: 0, recordHex: "6701670100000000" };
  state.fields = [field, { ...field }];
  assert.throws(() => validateFarmState(state), /Duplicate field coordinate/);
  const animals = emptyFarmState();
  const cow = { id: "animal1", kind: "cow", affection: 10, fed: true, talked: true };
  animals.animals = [cow, { ...cow }];
  assert.throws(() => validateFarmState(animals), /duplicated/);
});

test("farm rejects invalid inventory quantities and duplicate container slots", () => {
  const state = emptyFarmState();
  state.inventory = [{ container: "backpack", slot: 0, itemId: 0, quantity: 2 }];
  assert.throws(() => validateFarmState(state), /both zero/);
  const duplicate = emptyFarmState();
  duplicate.inventory = [
    { container: "backpack", slot: 0, itemId: 1, quantity: 1 },
    { container: "backpack", slot: 0, itemId: 2, quantity: 1 }
  ];
  assert.throws(() => validateFarmState(duplicate), /Duplicate inventory slot/);
});

test("farm rejects out-of-range money and oversized field collections", () => {
  const state = emptyFarmState();
  state.money = -1;
  assert.throws(() => validateFarmState(state), /money/);
  const many = emptyFarmState();
  many.fields = Array.from({ length: 1392 }, (_, i) => ({
    region: "farm", x: i % 45, row: Math.floor(i / 45), recordHex: "6701670100000000"
  }));
  assert.throws(() => validateFarmState(many), /1391/);
});
