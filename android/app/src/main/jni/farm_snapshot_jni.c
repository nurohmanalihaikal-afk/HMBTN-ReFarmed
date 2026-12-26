#include <jni.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>

#include "farm_snapshot.h"
#include "player_snapshot.h"
#include "remote_players.h"

extern void outfit_set_local(int outfit);
extern void owner_gm_set_enabled(int enabled);
extern void p2_set_local_name(const char *name, int is_owner);

#define SNAPSHOT_HEADER_BYTES 12u
#define SNAPSHOT_RECORD_BYTES 11u

JNIEXPORT jbyteArray JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeReadFarmSnapshot(JNIEnv *env, jclass clazz) {
    (void)clazz;
    BtnFarmFieldRecord *fields = malloc(sizeof(*fields) * BTN_FARM_MAX_FIELDS);
    if (!fields) return NULL;

    uint64_t generation = 0;
    size_t count = btn_farm_snapshot_read(fields, BTN_FARM_MAX_FIELDS, &generation);
    if (!count || count > BTN_FARM_MAX_FIELDS) {
        free(fields);
        return NULL;
    }

    size_t payload_size = SNAPSHOT_HEADER_BYTES + count * SNAPSHOT_RECORD_BYTES;
    if (payload_size > (size_t)INT32_MAX) {
        free(fields);
        return NULL;
    }

    jbyteArray result = (*env)->NewByteArray(env, (jsize)payload_size);
    if (!result) {
        free(fields);
        return NULL;
    }

    uint8_t *payload = malloc(payload_size);
    if (!payload) {
        free(fields);
        return NULL;
    }

    payload[0] = (uint8_t)count;
    payload[1] = (uint8_t)(count >> 8);
    payload[2] = (uint8_t)(count >> 16);
    payload[3] = (uint8_t)(count >> 24);
    for (int i = 0; i < 8; i++) payload[4 + i] = (uint8_t)(generation >> (i * 8));

    size_t offset = SNAPSHOT_HEADER_BYTES;
    for (size_t i = 0; i < count; i++) {
        payload[offset++] = fields[i].region;
        payload[offset++] = fields[i].x;
        payload[offset++] = fields[i].row;
        for (size_t k = 0; k < BTN_FARM_FIELD_BYTES; k++)
            payload[offset++] = fields[i].record[k];
    }

    (*env)->SetByteArrayRegion(env, result, 0, (jsize)payload_size, (const jbyte *)payload);
    free(payload);
    free(fields);
    return result;
}

/* Returns [mapId, worldX, worldZ] from the latest synchronized game-frame sample. */
JNIEXPORT jintArray JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeReadPlayerPosition(JNIEnv *env, jclass clazz) {
    (void)clazz;
    BtnPlayerPosition position;
    if (!btn_player_position_read(&position)) return NULL;
    jint values[3] = {(jint)position.map_id, (jint)position.x, (jint)position.z};
    jintArray result = (*env)->NewIntArray(env, 3);
    if (!result) return NULL;
    (*env)->SetIntArrayRegion(env, result, 0, 3, values);
    return result;
}

JNIEXPORT void JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeSetRemotePlayers(JNIEnv *env, jclass clazz, jbyteArray data) {
    (void)clazz;
    if (!data) {
        btn_remote_players_publish(NULL, 0);
        return;
    }
    jsize size = (*env)->GetArrayLength(env, data);
    if (size < 2 || size > 2 + BTN_REMOTE_PLAYERS_MAX * 68) return;
    jbyte *bytes = (*env)->GetByteArrayElements(env, data, NULL);
    if (!bytes) return;
    btn_remote_players_publish((const uint8_t *)bytes, (size_t)size);
    (*env)->ReleaseByteArrayElements(env, data, bytes, JNI_ABORT);
}

JNIEXPORT void JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeSetLocalOutfit(JNIEnv *env, jclass clazz, jint outfit) {
    (void)env;
    (void)clazz;
    if (outfit < 0 || outfit > 11 || outfit == 7) return;
    outfit_set_local((int)outfit);
}

JNIEXPORT void JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeSetOwnerPrivileges(JNIEnv *env, jclass clazz, jboolean enabled) {
    (void)env;
    (void)clazz;
    owner_gm_set_enabled(enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeSetLocalName(JNIEnv *env, jclass clazz, jstring name, jboolean is_owner) {
    (void)clazz;
    const char *utf = name ? (*env)->GetStringUTFChars(env, name, NULL) : NULL;
    p2_set_local_name(utf, is_owner == JNI_TRUE);
    if (utf) (*env)->ReleaseStringUTFChars(env, name, utf);
}


/* Enable texture capture at runtime without changing the user's graphics defaults. */
extern void config_user_dir(char *out, size_t n);
extern void texpack_dump_to(const char *dir);
extern void texpack_dump3d_to(const char *dir);

JNIEXPORT void JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeStartTextureDump(JNIEnv *env, jclass clazz) {
    (void)env;
    (void)clazz;
    char userdir[1200], dump2d[1400], dump3d[1400];
    config_user_dir(userdir, sizeof userdir);
    snprintf(dump2d, sizeof dump2d, "%stextures/dump", userdir);
    snprintf(dump3d, sizeof dump3d, "%stextures/dump/3d", userdir);
    texpack_dump_to(dump2d);
    texpack_dump3d_to(dump3d);
}

JNIEXPORT jstring JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeGetTextureDumpPath(JNIEnv *env, jclass clazz) {
    (void)clazz;
    char userdir[1200], dump[1400];
    config_user_dir(userdir, sizeof userdir);
    snprintf(dump, sizeof dump, "%stextures/dump", userdir);
    return (*env)->NewStringUTF(env, dump);
}
