"use strict";

const MAX_STATE_BYTES = 256 * 1024;
const MAX_PLOTS = 1024;
const MAX_ANIMALS = 32;
const MAX_INVENTORY_SLOTS = 256;
const BUILDINGS = new Set(["coop", "kitchen", "barn", "big_house", "greenhouse"]);

function fail(message) {
  const error = new Error(message);
  error.code = "INVALID_FARM_STATE";
  throw error;
}

function integer(value, min, max, field) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(field + " is out of range");
}

function plainObject(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype) fail(field + " must be an object");
}

function validateFarmState(state) {
  plainObject(state, "farmState");
  if (state.schemaVersion !== 1) fail("Unsupported farm schemaVersion");
  integer(state.calendar?.year, 1, 9999, "calendar.year");
  integer(state.calendar?.season, 0, 3, "calendar.season");
  integer(state.calendar?.day, 1, 30, "calendar.day");

  plainObject(state.buildings, "buildings");
  for (const key of Object.keys(state.buildings)) {
    if (!BUILDINGS.has(key)) fail("Unknown building: " + key);
    if (typeof state.buildings[key] !== "boolean") fail("buildings." + key + " must be boolean");
  }

  if (!Array.isArray(state.plots) || state.plots.length > MAX_PLOTS) fail("plots must be an array of at most 1024 entries");
  const plotIds = new Set();
  for (const [index, plot] of state.plots.entries()) {
    plainObject(plot, "plots[" + index + "]");
    if (typeof plot.id !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(plot.id) || plotIds.has(plot.id)) {
      fail("plots[" + index + "].id is invalid or duplicated");
    }
    plotIds.add(plot.id);
    integer(plot.x, -256, 256, "plots[" + index + "].x");
    integer(plot.z, -256, 256, "plots[" + index + "].z");
    integer(plot.seedItemId, 1, 65535, "plots[" + index + "].seedItemId");
    integer(plot.growthStage, 0, 15, "plots[" + index + "].growthStage");
    if (typeof plot.watered !== "boolean") fail("plots[" + index + "].watered must be boolean");
    integer(plot.plantedDay, 0, 3650000, "plots[" + index + "].plantedDay");
  }

  if (!Array.isArray(state.animals) || state.animals.length > MAX_ANIMALS) fail("animals must be an array of at most 32 entries");
  const animalIds = new Set();
  for (const [index, animal] of state.animals.entries()) {
    plainObject(animal, "animals[" + index + "]");
    if (typeof animal.id !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(animal.id) || animalIds.has(animal.id)) {
      fail("animals[" + index + "].id is invalid or duplicated");
    }
    animalIds.add(animal.id);
    if (!["chicken", "cow", "sheep", "horse", "dog"].includes(animal.kind)) fail("animals[" + index + "].kind is invalid");
    integer(animal.affection, 0, 1000, "animals[" + index + "].affection");
    if (typeof animal.fed !== "boolean" || typeof animal.talked !== "boolean") fail("animal care flags must be boolean");
    if (animal.productReady !== undefined && typeof animal.productReady !== "boolean") fail("productReady must be boolean");
  }

  if (!Array.isArray(state.inventory) || state.inventory.length > MAX_INVENTORY_SLOTS) fail("inventory must be an array of at most 256 slots");
  const slotIds = new Set();
  for (const [index, slot] of state.inventory.entries()) {
    plainObject(slot, "inventory[" + index + "]");
    if (typeof slot.container !== "string" || !["backpack", "tool_chest", "cabinet", "fridge"].includes(slot.container)) {
      fail("inventory[" + index + "].container is invalid");
    }
    integer(slot.slot, 0, 255, "inventory[" + index + "].slot");
    const key = slot.container + ":" + slot.slot;
    if (slotIds.has(key)) fail("Duplicate inventory slot " + key);
    slotIds.add(key);
    integer(slot.itemId, 0, 65535, "inventory[" + index + "].itemId");
    integer(slot.quantity, 0, 999, "inventory[" + index + "].quantity");
    if ((slot.itemId === 0) !== (slot.quantity === 0)) fail("Empty inventory slots must have itemId and quantity both zero");
  }

  integer(state.money, 0, 2147483647, "money");
  if (state.farmName !== undefined &&
      (typeof state.farmName !== "string" || state.farmName.length > 14 || /[\u0000-\u001f\u007f]/.test(state.farmName))) {
    fail("farmName is invalid");
  }
  const bytes = Buffer.byteLength(JSON.stringify(state), "utf8");
  if (bytes > MAX_STATE_BYTES) fail("Farm save exceeds 256 KiB");
  return state;
}

function emptyFarmState() {
  return {
    schemaVersion: 1,
    calendar: { year: 1, season: 0, day: 1 },
    farmName: "",
    money: 0,
    buildings: { coop: false, kitchen: false, barn: false, big_house: false, greenhouse: false },
    plots: [],
    animals: [],
    inventory: []
  };
}

module.exports = { validateFarmState, emptyFarmState, MAX_STATE_BYTES };
