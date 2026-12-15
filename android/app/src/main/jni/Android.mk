APP_LOCAL_PATH := $(call my-dir)
LOCAL_PATH := $(APP_LOCAL_PATH)
SDL_PATH := $(APP_LOCAL_PATH)/../../../../SDL
include $(SDL_PATH)/Android.mk

# SDL's makefile changes LOCAL_PATH; restore this app's JNI directory.
LOCAL_PATH := $(APP_LOCAL_PATH)
include $(CLEAR_VARS)
LOCAL_MODULE := main

ROOT_PATH := $(LOCAL_PATH)/../../../../..
RUNTIME_PATH := $(ROOT_PATH)/runtime
GENERATED_PATH := $(ROOT_PATH)/generated

RUNTIME_C := $(wildcard $(RUNTIME_PATH)/*.c)
GENERATED_C := $(wildcard $(GENERATED_PATH)/*.c)
LOCAL_SRC_FILES := $(patsubst $(LOCAL_PATH)/%,%,$(RUNTIME_C) $(GENERATED_C))

LOCAL_C_INCLUDES := $(SDL_PATH)/include $(RUNTIME_PATH) $(GENERATED_PATH)
LOCAL_CFLAGS := -std=gnu11 -O2 -fno-strict-aliasing -fwrapv -DHMBTN_ANDROID
LOCAL_LDLIBS := -llog -landroid -lGLESv1_CM -lGLESv2 -lOpenSLES -lm
LOCAL_SHARED_LIBRARIES := SDL2

include $(BUILD_SHARED_LIBRARY)
