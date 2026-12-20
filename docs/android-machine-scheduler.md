# Android second-machine scheduler

Status: the POSIX worker implementation is compiled into Android, but runtime activation remains gated pending device validation. Do not enable `HMBTN_POSIX_MACHINE_WORKER_EXPERIMENTAL` in a production build yet.

## Corrected SDL ownership audit

The earlier explanation that the second-machine worker necessarily calls `platform_frame()` was incorrect.

The actual VBlank sequence in `runtime/sched.c` is:

1. Run `gpu_vblank()`, `bios_vblank()`, and `spu_catch_up()` for the active machine.
2. Call `machine_vblank()`.
3. Call `platform_frame()` only when `machine_vblank()` returns zero.

When machine 1 reaches VBlank, `runtime/machine.c` saves its state, restores machine 0, switches back to the first thread, and returns 1. Therefore the second-machine worker does not run the normal SDL event, input, window-rendering, or presentation path. Those operations remain on the application thread.

There is one worker-side audio path to account for:

- `spu_catch_up()` can call `platform_audio_push()` when `g_machine == g_heard`.
- In the netplay guest configuration, `g_heard` selects machine 1, so the worker may queue the guest's farmer-two audio.
- In the host configuration, machine 0 owns audio output. In local split mode, the second machine's effects are mixed through the internal ring instead of being queued directly.
- The Android target uses SDL2 and does not define `HMBTN_VULKAN`. SDL2 documents `SDL_QueueAudio()` as thread-safe ([SDL2 API reference](https://wiki.libsdl.org/SDL2/SDL_QueueAudio)). The audio producer selection also prevents both machine threads from pushing through the shared resampler state in the same emulated frame.

The fatal-error path was also adjusted: a POSIX worker no longer attempts to show an SDL video message box. The main thread explicitly stops and joins the machine worker before netplay, audio, and SDL teardown.

## Renderer and shared-state boundaries

- Android's current native target uses the CPU GPU renderer; Vulkan queue ownership is not part of this build.
- GPU save/load paths call `BAND_SYNC()` before copying renderer state, so outstanding GPU band jobs must finish at machine-state boundaries.
- Frame interpolation uses copied `InterpJob` data and separate replay GPU instances; it must remain covered by runtime tests because interpolation workers can overlap normal emulation.
- Exactly one machine may execute emulated game code at a time. The condition-variable handoff must publish the complete state swap before waking the other thread.
- The parked machine's native stack is its continuation. It must not be detached, recreated, or restarted when a door transition resumes it.

## POSIX worker lifecycle

`runtime/machine_thread.c` uses a persistent 16 MiB pthread stack and predicate-loop condition waits. The public lifecycle now includes:

- `machine_thread_start()`: create the worker once.
- `machine_thread_switch()`: cooperatively yield between the two machine stacks.
- `machine_thread_shutdown()`: wake and join the worker before platform teardown.
- `machine_thread_is_worker()`: identify the worker for paths that must not call SDL video APIs.

The unit test covers repeated VBlank handoffs, parking and resuming the same native stack, normal worker completion, and shutdown while the worker is parked.

## Why activation is still gated

The source audit removes the assumed need for a general SDL main-thread bridge, but it does not prove the full game runtime is safe. The remaining gates are:

1. Run the runtime unit tests and SDL frontend compile in CI.
2. Run the Android NDK build for both configured ABIs.
3. Test `--mirror` on an Android device and verify deterministic state parity.
4. Test split/door park-resume and rejoin on-device, including app backgrounding and shutdown.
5. Verify the guest audio path and confirm that no two machine identities execute game code simultaneously.

Only after those checks should the non-Windows activation guard be removed. A successful compile or unit test is not proof that the second machine works in live gameplay.

## Architecture constraints

The two machines share process globals and exchange emulated state through `save()` and `load()`. Replacing the Windows Fiber path with concurrent game loops would race those globals and corrupt emulated state. The POSIX implementation must preserve the existing cooperative schedule and the Windows Fiber implementation must remain unchanged.

Explicit non-goals:

- Do not replace the TCP netplay protocol.
- Do not claim MMO shard support from this local two-machine scheduler.
- Do not change the `main` branch while working on `android-port-from-main`.
