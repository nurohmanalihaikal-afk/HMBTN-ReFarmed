#pragma once

#include <stddef.h>
#include <stdint.h>

#define BTN_FARM_MAIN_COLUMNS 45
#define BTN_FARM_MAIN_ROWS 25
#define BTN_GREENHOUSE_COLUMNS 7
#define BTN_GREENHOUSE_ROWS 38
#define BTN_FARM_FIELD_BYTES 8
#define BTN_FARM_MAX_FIELDS (BTN_FARM_MAIN_COLUMNS * BTN_FARM_MAIN_ROWS + BTN_GREENHOUSE_COLUMNS * BTN_GREENHOUSE_ROWS)

typedef struct {
    uint8_t region; /* 0 = main farm, 1 = greenhouse */
    uint8_t x;
    uint8_t row;
    uint8_t record[BTN_FARM_FIELD_BYTES];
} BtnFarmFieldRecord;

/*
 * Copy the raw field records from one emulated PS1 RAM image.
 * ram must point to the active machine's 2 MiB RAM image, not a guest address.
 * Returns the number of records, or 0 for invalid arguments.
 * The function is read-only and does not decode undocumented field bytes.
 */
size_t btn_farm_export_fields(const uint8_t *ram, size_t ram_size,
                              BtnFarmFieldRecord *out, size_t out_capacity);
