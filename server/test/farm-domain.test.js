"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateFarmState, emptyFarmState } = require("../src/farm-domain");

test("empty farm has a complete versioned baseline", () => {
  const state = emptyFarmState();
  assert.equal(validateFarmState(state), state);
  assert.equal(state.calendar.day, 1);
  assert.deepEqual(state.plots, []);
  assert.deepEqual(state.animals, []);
});

test("valid crop plots, animal care and separate inventory containers are accepted", () => {
  const state = emptyFarmState();
  state.plots.push({
    id: "plot-12-8", x: 12, z: 8, seedItemId: 44,
    growthStage: 2, watered: true, plantedDay: 14
  });
  state.animals.push({
    id: "cow-1", kind: "cow", affection: 50,
    fed: true, talked: false, productReady: false
  });
  state.inventory.push({
    container: "backpack", slot: 0, itemId: 44, quantity: 8
  });
  state.inventory.push({
    container: "fridge", slot: 0, itemId: 91, quantity: 2
  });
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

test("farm rejects duplicate plots, invalid crop stages and duplicate animal identities", () => {
  const state = emptyFarmState();
  const plot = { id: "p1", x: 0, z: 0, seedItemId: 1, growthStage: 2, watered: false, plantedDay: 1 };
  state.plots = [plot, { ...plot }];
  assert.throws(() => validateFarmState(state), /duplicated/);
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

test("farm rejects out-of-range money and oversized collections", () => {
  const state = emptyFarmState();
  state.money = -1;
  assert.throws(() => validateFarmState(state), /money/);
  const many = emptyFarmState();
  many.plots = Array.from({ length: 1025 }, (_, i) => ({
    id: "p" + i, x: 0, z: 0, seedItemId: 1, growthStage: 0, watered: false, plantedDay: 0
  }));
  assert.throws(() => validateFarmState(many), /1024/);
});
