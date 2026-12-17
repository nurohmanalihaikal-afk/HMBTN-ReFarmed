# Android second-machine scheduler design

Status: design only. The current second-machine scheduler is Windows-only; do not enable split mode on Android until the implementation and runtime tests exist.

## Why a direct API substitution is unsafe

`runtime/machine.c` does more than switch at vertical blank:

- The second machine is booted lazily, on the first handoff from the first machine.
- It yields at both `machine_vblank()` and `machine_farm_frame()`.
- In split mode, the second machine can park at its farm-frame hook while the first continues alone.
- A later door transition can resume the parked second machine from the saved native call stack.
- The two machines share process globals and exchange their emulated machine state through `save()` and `load()`.

Replacing `SwitchToFiber` with a single mutex/condition wait at vblank would break the farm-frame park/resume path. Running both game loops concurrently would race on shared globals and corrupt the emulated state.

## Implementation status (2026-12-17)

A POSIX worker-thread prototype exists in `runtime/machine_thread.c` and is exercised by a dedicated cooperative-handoff unit test. The code is compiled into the Android native target, and the build retains unwind tables for stack inspection.

**Runtime activation is intentionally gated off on non-Windows platforms.** The game calls `platform_frame()` from its emulation path; that function polls SDL events, reads controllers, updates audio/UI state, renders and presents windows. Running the second machine on a pthread would execute those SDL operations from the worker thread. Windows Fibers do not have this problem because both machines share the UI thread. The POSIX worker must remain experimental until a main-thread platform-frame bridge is implemented and tested. Do not enable `HMBTN_POSIX_MACHINE_WORKER_EXPERIMENTAL` in production builds.

The Android Java build is not proof of native scheduler correctness. Required gates remain: native NDK build, SDL main-thread ownership tests, deterministic park/resume and state-hash parity, Android device tests, and only then runtime activation. The server prototype is also separate from the local two-machine scheduler and is not an MMO deployment.

## Proposed Android backend

Use a dedicated POSIX worker thread as the second machine's persistent native stack. Keep the existing Windows Fiber backend unchanged.

The worker must be cooperative: exactly one machine may execute game code at a time. A mutex/condition-variable handoff must establish the state-swap boundary and provide the required happens-before relationship.

### Handoff states

1. **Unstarted**: no worker is running. The first machine runs normally.
2. **Start requested**: the first machine reaches the same first handoff point currently used to enter the second fiber. Create the worker and let it call `boot_fn()` exactly once.
3. **Second running**: the first machine has saved its state and loaded the second machine's state. The worker owns execution.
4. **Yield to first**: at the second machine's vblank, save the second state, load the first state, set `g_machine = 0`, signal the first thread, and wait.
5. **First running**: the first thread has resumed with its own state restored. At its next vblank it saves its state, restores the second state, and signals the worker.
6. **Farm-frame parked**: when the second machine reaches the park hook, it saves its state, restores the first state, signals the first thread, and waits on its own stack. The first machine must be allowed to continue without waking the worker on ordinary vblanks.
7. **Farm-frame resume**: only the existing split/door transition that currently switches back into the second fiber may wake the parked worker. It must resume at the exact suspended call site.
8. **Shutdown**: signal the worker's shutdown condition and join it before destroying shared scheduler state. Do not detach the worker.

### Required invariants

- No two threads execute emulated game code simultaneously.
- Every state swap is completed before the other thread is signalled.
- Every condition wait is in a predicate loop; spurious wakeups must not advance a machine.
- The worker must never call SDL window/event APIs or perform first-window rendering.
- The second GPU route and audio ownership rules must remain unchanged.
- Quit, connection loss, failed thread creation, and fatal errors must not leave the first thread waiting forever.
- The second worker must not be restarted after a parked-stack suspension; its native stack is the continuation.
- Keep the existing Windows Fiber path intact until the POSIX backend has equivalent behavioral coverage.

## Implementation sequence

1. Introduce a small internal scheduler interface with explicit `start`, `yield_to_first`, `resume_second`, and `shutdown` operations. Keep platform APIs out of the game-state logic.
2. Implement the POSIX worker backend behind a platform guard. Initially compile it without enabling Android split mode.
3. Add deterministic scheduler tests for first boot, repeated vblank handoffs, farm-frame park, door resume, join, and shutdown.
4. Add instrumentation that fails fast if both machine identities enter game execution simultaneously.
5. Run Android compile and device tests, then compare state hashes against the Windows Fiber implementation on the same deterministic input sequence.
6. Only after parity, remove the non-Windows split-mode disable guard.

## Explicit non-goals for this step

- Do not replace the existing TCP netplay protocol.
- Do not claim MMO shard support from this local two-machine scheduler.
- Do not enable split mode on Android based only on successful compilation.
- Do not alter `main` while this work is on `android-port-from-main`.
