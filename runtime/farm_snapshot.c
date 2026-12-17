#include "farm_snapshot.h"

#include <string.h>
#include <pthread.h>

#define RAM_SIZE 0x200000u
#define RAM_MASK 0x1FFFFFu
#define MAIN_FARM_BASE 0x71DFCu
#define GREENHOUSE_BASE 0x74124u
#define GREENHOUSE_EXT_BASE 0x9B9F0u
#define GREENHOUSE_WIDE_BASE 0x9C400u

static int copy_grid(const uint8_t *ram, size_t ram_size,
                     BtnFarmFieldRecord *out, size_t capacity,
                     uint8_t region, uint8_t columns, uint8_t first_row,
                     uint8_t rows, uint32_t base) {
    size_t needed = (size_t)columns * rows;
    if (needed > capacity) return 0;
    if ((size_t)(base & RAM_MASK) + needed * BTN_FARM_FIELD_BYTES > ram_size)
        return 0;

    for (uint8_t row = 0; row < rows; row++) {
        for (uint8_t x = 0; x < columns; x++) {
            size_t index = (size_t)row * columns + x;
            size_t offset = (size_t)(base & RAM_MASK) + index * BTN_FARM_FIELD_BYTES;
            BtnFarmFieldRecord *field = &out[index];
            field->region = region;
            field->x = x;
            field->row = (uint8_t)(first_row + row);
            memcpy(field->record, ram + offset, BTN_FARM_FIELD_BYTES);
        }
    }
    return (int)needed;
}

size_t btn_farm_export_fields(const uint8_t *ram, size_t ram_size,
                              BtnFarmFieldRecord *out, size_t out_capacity) {
    const size_t main_count = BTN_FARM_MAIN_COLUMNS * BTN_FARM_MAIN_ROWS;
    const size_t greenhouse_count = BTN_GREENHOUSE_COLUMNS * BTN_GREENHOUSE_ROWS;
    if (!ram || !out || ram_size < RAM_SIZE ||
        out_capacity < main_count + greenhouse_count)
        return 0;

    if (copy_grid(ram, ram_size, out, out_capacity, 0,
                  BTN_FARM_MAIN_COLUMNS, 0, BTN_FARM_MAIN_ROWS,
                  MAIN_FARM_BASE) != (int)main_count)
        return 0;

    size_t n = main_count;
    if (copy_grid(ram, ram_size, out + n, out_capacity - n, 1,
                  BTN_GREENHOUSE_COLUMNS, 0, 7,
                  GREENHOUSE_BASE) != 49)
        return 0;
    n += 49;
    if (copy_grid(ram, ram_size, out + n, out_capacity - n, 1,
                  BTN_GREENHOUSE_COLUMNS, 7, 12,
                  GREENHOUSE_EXT_BASE) != 84)
        return 0;
    n += 84;
    if (copy_grid(ram, ram_size, out + n, out_capacity - n, 1,
                  BTN_GREENHOUSE_COLUMNS, 19, 19,
                  GREENHOUSE_WIDE_BASE) != 133)
        return 0;
    return n + 133;
}


static pthread_mutex_t snapshot_mutex = PTHREAD_MUTEX_INITIALIZER;
static BtnFarmFieldRecord published_fields[BTN_FARM_MAX_FIELDS];
static size_t published_count;
static uint64_t published_generation;

size_t btn_farm_snapshot_publish(const uint8_t *ram, size_t ram_size) {
    pthread_mutex_lock(&snapshot_mutex);
    size_t count = btn_farm_export_fields(ram, ram_size, published_fields,
                                          BTN_FARM_MAX_FIELDS);
    published_count = count;
    if (count) published_generation++;
    pthread_mutex_unlock(&snapshot_mutex);
    return count;
}

size_t btn_farm_snapshot_read(BtnFarmFieldRecord *out, size_t out_capacity,
                              uint64_t *generation) {
    if (!out || out_capacity < BTN_FARM_MAX_FIELDS) return 0;
    pthread_mutex_lock(&snapshot_mutex);
    size_t count = published_count;
    if (count) {
        memcpy(out, published_fields, count * sizeof *out);
        if (generation) *generation = published_generation;
    }
    pthread_mutex_unlock(&snapshot_mutex);
    return count;
}
