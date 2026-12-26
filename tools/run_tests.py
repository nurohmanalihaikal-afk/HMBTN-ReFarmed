#!/usr/bin/env python3
"""Build and run the runtime unit tests (GTE, GPU, SPU, memory-card file system).
They test the hardware/BIOS reimplementation only and need no game files.

usage: python tools/run_tests.py
"""
import glob, os, platform, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RT = os.path.join(ROOT, 'runtime')
OUT = os.path.join(ROOT, 'build', 'tests')

if platform.system() == 'Windows':
    CC = [os.path.join(ROOT, 'deps', 'llvm-mingw', 'bin', 'clang.exe')]
    EXE = '.exe'
else:
    CC = os.environ.get('CC', 'cc').split()
    EXE = ''

# test -> runtime sources it needs (None = the whole runtime except main + frontend)
TESTS = {
    'gte_test': ['gte.c'],
    'gpu_test': ['gpu.c', 'gpu_replay.c', 'gpu_replay2.c', 'gpu_replay3.c',
                 'gpu_band1.c', 'gpu_band2.c', 'gpu_band3.c', 'gpu_band4.c', 'gpu_view2.c',
                 'gpu_view2_band1.c', 'gpu_view2_band2.c', 'gpu_view2_band3.c', 'gpu_view2_band4.c',
                 'gpu_view2_replay1.c', 'gpu_view2_replay2.c', 'gpu_view2_replay3.c', 'workers.c', 'cpu_place.c',
                 'texpack.c', 'cdpak.c'],
    'spu_test': ['spu.c'],
    'memcard_fs_test': None,
    'machine_thread_test': ['machine_thread.c'],
    'farm_snapshot_test': ['farm_snapshot.c'],
    'player_snapshot_test': ['player_snapshot.c'],
    'remote_players_test': ['remote_players.c'],
    'remote_anim_cache_test': ['remote_anim_cache.c'],
}


def sdl_dyn_missing():
    """SDL functions platform_sdl.c calls that runtime/sdl_dyn.h doesn't load: on Linux, where SDL2 is
    loaded with dlopen, each one is an undefined reference when the game is linked"""
    import re
    dyn = open(os.path.join(RT, 'sdl_dyn.h'), encoding='utf-8').read()
    loaded = set(re.findall(r'X\((SDL_\w+)\)', dyn)) & set(re.findall(r'#define (SDL_\w+) dyn_\1\b', dyn))
    called = set(re.findall(r'\b(SDL_\w+)\s*\(', open(os.path.join(RT, 'platform_sdl.c'), encoding='utf-8').read()))
    return sorted(f for f in called - loaded if not f[4:].isupper() and f != 'SDL_zero')   # macros



def touch_layout_consistent():
    """Ensure rendered shoulder buttons and their hitboxes share one geometry helper."""
    import re
    src = open(os.path.join(RT, 'platform_sdl.c'), encoding='utf-8').read()
    helper = re.search(r'static void touch_shoulder_rects\([^)]*\)\s*\{(.*?)\n\}', src, re.S)
    if not helper:
        return 'shared shoulder geometry helper is missing'
    body = helper.group(1)
    required = ('right_top = h / 5', 'out[2] =', 'out[3] =')
    if any(token not in body for token in required):
        return 'right shoulder geometry no longer places R1/R2 below the HUD'
    if len(re.findall(r'touch_shoulder_rects\s*\(', src)) < 3:
        return 'drawing and hit testing must both call touch_shoulder_rects'
    return ''


def memcard_durable_write():
    """Require memory-card bytes to reach stable storage before replacing the previous save."""
    src = open(os.path.join(RT, 'memcard.c'), encoding='utf-8').read()
    start = src.find('void memcard_flush(void)')
    end = src.find('/* The save/load screens', start)
    body = src[start:end]
    required = ('fflush(f)', '_commit(_fileno(f))', 'fsync(fileno(f))',
                'sync_error != 0', 'fclose(f)', 'rename(tmp, card_path[s])')
    if start < 0 or end < 0 or any(token not in body for token in required):
        return 'memory-card flush must flush, sync, close, then replace the old image'
    if not (body.find('fflush(f)') < body.find('fclose(f)') <
            body.find('sync_error != 0') < body.find('rename(tmp, card_path[s])')):
        return 'memory-card replacement must happen only after a successful durable write'
    if '#ifndef _WIN32' not in body or 'fsync(dir_fd)' not in body:
        return 'POSIX memory-card replacement must sync its containing directory'
    if not (body.find('rename(tmp, card_path[s])') < body.find('fsync(dir_fd)') <
            body.find('card_dirty[s] = false')):
        return 'memory-card dirty state must clear only after directory sync'
    if ('MoveFileExA(tmp, card_path[s], MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)'
            not in body):
        return 'Windows memory-card replacement must preserve the old image on failure'
    data_fn = re.search(r'uint8_t \*memcard_data\(int slot\)\s*\{(.*?)\n\}', src, re.S)
    dirty_fn = re.search(r'void memcard_mark_dirty\(int slot\)\s*\{(.*?)\n\}', src, re.S)
    if not data_fn or 'slot < 0 || slot >= 2' not in data_fn.group(1):
        return 'memory-card data access must reject invalid slot indices'
    if not dirty_fn or 'slot < 0 || slot >= 2' not in dirty_fn.group(1):
        return 'memory-card dirty marking must reject invalid slot indices'
    return ''




def buildorder_machine_state():
    """Keep build-order C globals paired with RAM in save states and machine snapshots."""
    build = open(os.path.join(RT, 'buildorder.c'), encoding='utf-8').read()
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    required = ('&phase', '&n_lines', '&work', '&work_text', 'lines, sizeof lines',
                '&gh_price_orig', '&gh_price_set', 'shop_orig, sizeof shop_orig',
                '&shop_saved, sizeof shop_saved', '&shop_generic, sizeof shop_generic')
    start = build.find('void buildorder_machine(MachineAdd add)')
    end = build.find('\n}', start)
    body = build[start:end]
    if start < 0 or end < 0 or any(token not in body for token in required):
        return 'build-order snapshot must register every persistent menu/offer variable'
    if 'buildorder_machine(add);' not in machine[machine.find('void machine_parts'):]:
        return 'machine snapshots must include build-order extension state'
    return ''



def friends_machine_state():
    """Keep pending birthday text callbacks paired with the saved machine state."""
    friends = open(os.path.join(RT, 'friends.c'), encoding='utf-8').read()
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    start = friends.find('void friends_machine(MachineAdd add)')
    end = friends.find('\n}', start)
    body = friends[start:end]
    required = ('top, sizeof top', 'sel, sizeof sel', 'here, sizeof here',
                'face_loaded, sizeof face_loaded', 'bday_n, sizeof bday_n',
                'bday_alone, sizeof bday_alone', 'bday_names, sizeof bday_names')
    durable_names = ('static char bday_names[3][8][32]',
                     'snprintf(bday_names[k][i], sizeof bday_names[k][i], "%s", names[i])')
    if (start < 0 or end < 0 or any(token not in body for token in required)
            or any(token not in friends for token in durable_names)):
        return 'pending birthday text state must be registered without raw pointers'
    if 'friends_machine(add);' not in machine[machine.find('void machine_parts'):]:
        return 'machine snapshots must include pending birthday text state'
    return ''


def p2_machine_state():
    """Keep farmer-two persistent state registered in the machine/save-state snapshots."""
    p2 = open(os.path.join(RT, 'p2.c'), encoding='utf-8').read()
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    macro = re.search(r'#define STATE\(X\)(.*?)(?=\n#define SIZE)', p2, re.S)
    if not macro:
        return 'farmer-two state inventory is missing'
    fields = re.findall(r'X\((\w+)\)', macro.group(1))
    start = p2.find('void p2_machine(MachineAdd add)')
    end = p2.find('\n}', start)
    body = p2[start:end]
    if start < 0 or end < 0 or 'STATE(ADD)' not in body:
        return 'farmer-two state inventory must be registered by p2_machine'
    extras = ('saved', 'saved_globals', 'saved_pad', 'saved_log', 'saved_view',
              'saved_anims', 'p1_led', 'trade_vram', 'trade_vram_kept',
              'trade_vram_frame', 'su_area', 'su_x', 'su_z', 'su_pending',
              'away', 'doors_before', 'on_farm')
    for name in extras:
        if 'ADD(' + name + ')' not in body:
            return 'farmer-two machine snapshot is missing ' + name
    if len(fields) != len(set(fields)):
        return 'farmer-two state inventory contains duplicate fields'
    machine_start = machine.find('void machine_parts')
    if machine_start < 0 or 'p2_machine(add);' not in machine[machine_start:]:
        return 'machine snapshots must include farmer-two state'

    # The two independently running farmers share money additively, while the
    # larger rucksack capacity wins. Keep the baseline and both RAM writes paired.
    sync_start = machine.find('static void world_sync(uint8_t *b, int first_time) {')
    sync_end = machine.find('\n}', sync_start)
    sync = machine[sync_start:sync_end] if sync_start >= 0 and sync_end >= 0 else ''
    sync_required = (
        'if (first_time)',
        'money_seen = mb;',
        'int32_t m = money_seen + (ma - money_seen) + (mb - money_seen);',
        'memcpy(g_ram + MONEY_AT, &m, 4);',
        'memcpy(b - WORLD_LO + MONEY_AT, &m, 4);',
        'money_seen = m;',
        'if (gb > ga) memcpy(g_ram + BAG_AT, &gb, 2);',
        'else if (ga > gb) memcpy(b - WORLD_LO + BAG_AT, &ga, 2);',
    )
    if not sync or any(token not in sync for token in sync_required):
        return 'split-world sync must preserve additive money and the larger bag capacity'
    if 'memcpy(s, b, WORLD_N);' not in sync or 'memcpy(gh_seen, b - WORLD_LO + GH_ROWS_AT, GH_ROWS_N);' not in sync:
        return 'split-world sync must establish world and greenhouse baselines before merging'
    world_init_start = machine.find('static void world_init(void) {')
    world_init_end = machine.find('\n}', world_init_start)
    world_init = machine[world_init_start:world_init_end] if world_init_start >= 0 and world_init_end >= 0 else ''
    isolated = (
        '{ 0x71A00, 0x71DFC, W_SKIP }',
        '{ 0x70000, 0x70C88, W_SKIP }',
        '{ 0x70CC0, 0x70CC4, W_SKIP }',
        '{ 0x7BFF8, 0x7F7F8, W_SKIP }',
    )
    if not world_init or any(region not in world_init for region in isolated):
        return 'world merge must isolate farmer RAM, area-load data, farm state and farmer animations'

    # Save states use the same machine-part registry. Guard the complete path so
    # farmer-two state cannot silently disappear from save/load while remaining
    # present in the in-memory machine snapshot.
    savestate = open(os.path.join(RT, 'savestate.c'), encoding='utf-8').read()
    init_start = savestate.find('static int init(void)')
    init_end = savestate.find('\n}', init_start)
    init_body = savestate[init_start:init_end] if init_start >= 0 and init_end >= 0 else ''
    if not init_body or 'machine_parts(add);' not in init_body:
        return 'save-state initialization must register all machine parts'
    p2_buttons = 'add("p2_buttons", &g_p2_buttons, sizeof g_p2_buttons);'
    if p2_buttons not in init_body:
        return 'save-state snapshots must preserve farmer-two controller input'
    if not (init_body.find('machine_parts(add);') < init_body.find(p2_buttons) < init_body.find('malloc(total)')):
        return 'farmer-two state and input must be registered before save-state allocation'

    # The generic save/load loops must copy every registered part, including p2.*
    # and p2_buttons, in both directions; registration alone is not enough.
    snap_start = savestate.find('static void snap(uint8_t *b)')
    snap_end = savestate.find('\n}', snap_start)
    snap_body = savestate[snap_start:snap_end] if snap_start >= 0 and snap_end >= 0 else ''
    if not snap_body or 'for (int i = 0; i < nparts; i++)' not in snap_body or 'memcpy(b + part[i].off, part[i].p, part[i].n)' not in snap_body:
        return 'save snapshots must copy every registered machine part'
    unsnap_start = savestate.find('static void unsnap(const uint8_t *b)')
    unsnap_end = savestate.find('\n}', unsnap_start)
    unsnap_body = savestate[unsnap_start:unsnap_end] if unsnap_start >= 0 and unsnap_end >= 0 else ''
    if not unsnap_body or 'for (int i = 0; i < nparts; i++)' not in unsnap_body or 'memcpy(part[i].p, b + part[i].off, part[i].n)' not in unsnap_body:
        return 'load snapshots must restore every registered machine part'
    return ''


def marks_machine_state():
    """Keep the daily horse-care reminder in machine/save-state snapshots."""
    marks = open(os.path.join(RT, 'marks.c'), encoding='utf-8').read()
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    start = marks.find('void marks_machine(MachineAdd add)')
    end = marks.find('\n}', start)
    body = marks[start:end]
    if start < 0 or end < 0 or 'add("marks_horse_day", &horse_day, sizeof horse_day)' not in body:
        return 'horse-care daily reminder must be registered as machine state'
    if 'marks_machine(add);' not in machine[machine.find('void machine_parts'):]:
        return 'machine snapshots must include horse-care daily reminder'
    return ''


def interaction_machine_state():
    """Keep pending fridge and outfit interactions paired with their machine/save state."""
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    specs = (
        ('fridge.c', 'fridge_machine', ('advert_text', 'offer_text', 'zack_on', 'advert_seen_day'),
         'fridge_machine(add);'),
        ('outfit.c', 'outfit_machine', ('shop', 'pick', 'field_at', 'pad_was'),
         'outfit_machine(add);'),
    )
    for filename, function, variables, call in specs:
        src = open(os.path.join(RT, filename), encoding='utf-8').read()
        start = src.find('void ' + function + '(MachineAdd add)')
        end = src.find('\n}', start)
        body = src[start:end]
        if start < 0 or end < 0 or any('&' + name not in body for name in variables):
            return filename + ' interaction state must be registered for snapshots'
        if call not in machine[machine.find('void machine_parts'):]:
            return filename + ' interaction state must be included in machine snapshots'
    return ''


def savestate_durable_write():
    """Require save-state replacement to preserve the previous slot until a synced temp is ready."""
    src = open(os.path.join(RT, 'savestate.c'), encoding='utf-8').read()
    start = src.find('static int write_state(')
    end = src.find('\n/* the state in slot s', start)
    body = src[start:end]
    required = ('fflush(f)', '_commit(_fileno(f))', 'fsync(fileno(f))',
                'fclose(f)', 'MoveFileExA(tmp, path, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)',
                'rename(tmp, path)', 'fsync(dir_fd)')
    if start < 0 or end < 0 or any(token not in body for token in required):
        return 'save-state writes must sync the temporary file before replacing the slot'
    if not (body.find('fflush(f)') < body.find('fclose(f)') <
            body.find('rename(tmp, path)')):
        return 'save-state replacement must follow flush and close'
    if 'remove(path)' in body:
        return 'save-state replacement must not delete the previous slot first'
    if not (body.find('rename(tmp, path)') < body.find('fsync(dir_fd)')):
        return 'POSIX save-state replacement must sync its containing directory'
    read_start = src.find('static int read_state(')
    read_end = src.find('/* ------------------------------------------------------------------ asked', read_start)
    read_body = src[read_start:read_end]
    if read_start < 0 or read_end < 0 or 'fgetc(f)' not in read_body or 'ferror(f)' not in read_body:
        return 'save-state loading must reject trailing data and read errors'
    if 'fclose(f) != 0' not in read_body:
        return 'save-state loading must check the file close result'
    if r"slash[1] = '\0';" not in body or r"else *slash = '\0';" not in body:
        return 'save-state directory path must use single-byte NUL terminators'
    if not (read_body.find('fread(buf, 1, total, f)') < read_body.find('fgetc(f)') <
            read_body.find('fclose(f)') < read_body.find('memcmp(buf')):
        return 'save-state file validation must finish before comparing legacy code'
    return ''


def shipbin_menu_indices():
    """Reject malformed menu slots/pages before resolving a cabinet entry."""
    src = open(os.path.join(RT, 'shipbin.c'), encoding='utf-8').read()
    start = src.find('int ship_bin_refuses(')
    end = src.find('\nint ship_bin_move(', start)
    body = src[start:end]
    guards = ('slot[k] < 0', 'slot[k] > 16', 'page[k] < 0', 'page[k] >= (BIN_PLACES / 8)')
    if start < 0 or end < 0 or any(token not in body for token in guards):
        return 'shipping-bin menu must reject negative pages and slots outside 0-16'
    if not (body.find('page[k] < 0') < body.find('page[k] * 8') < body.find('call(c, MENU_PLACE')):
        return 'shipping-bin page validation must precede MENU_PLACE lookup'
    return ''



def fridge_cook_tab_bounds():
    """Reject signed/corrupt cooking-tab indices before selecting expanded-fridge storage."""
    src = open(os.path.join(RT, 'fridge.c'), encoding='utf-8').read()
    start = src.find('uint32_t fridge_cook_tab_ok(')
    end = src.find('\nuint32_t fridge_cook_last_tab(', start)
    body = src[start:end]
    if start < 0 or end < 0 or '(uint8_t)MEM_R8(COOK_TAB) < 1u + 2u * 8u' not in body:
        return 'expanded-fridge cooking tabs must accept only indices 0-16'
    if 'g_view2_run || !big()' not in body:
        return 'expanded-fridge cooking tabs must stay disabled in view2 mode'
    page_start = src.find('uint32_t fridge_menu_page(')
    page_end = src.find('\n/* a place', page_start)
    page = src[page_start:page_end]
    if page_start < 0 or page_end < 0 or 'g_view2_run || !big()' not in page:
        return 'expanded-fridge menu page remapping must stay disabled in view2 mode'
    cook_start = src.find('uint32_t fridge_cook_addr(')
    cook_end = src.find('\n/* -- TV Shopping -- */', cook_start)
    cook = src[cook_start:cook_end]
    if cook_start < 0 or cook_end < 0 or '!g_view2_run && big()' not in cook:
        return 'expanded-fridge cooking address remapping must stay disabled in view2 mode'
    return ''


def greenhouse_index_bounds():
    """Keep greenhouse row/column validation ahead of field-table address calculations."""
    src = open(os.path.join(RT, 'greenhouse.c'), encoding='utf-8').read()

    def body(name, next_name):
        start = src.find(name)
        end = src.find(next_name, start)
        return src[start:end] if start >= 0 and end >= 0 else ''

    world = body('int gh_world_field(', '\n/* 800D806C')
    if not world or not ('if (col < 0 || row < 0)' in world):
        return 'wide-greenhouse world lookup must reject negative field coordinates'
    if not (world.find('row >= (w == 2 ? GH_ROWS : 7)') < world.find('prim_slot(col, GH_ROWS + row)')):
        return 'wide-greenhouse world lookup must bound rows before prim_slot'
    field_ok = body('int gh_field_ok(', '\n/* 800C5134')
    if not field_ok or 'col < 0 || col >= GH_COLS' not in field_ok or 'row >= rows_now()' not in field_ok:
        return 'wide-greenhouse tool field lookup must reject out-of-range coordinates'
    paint = body('uint32_t gh_paint_slot(', '\nstatic void empty_fields')
    if not paint or 'x < 0 || x >= GH_COLS' not in paint or 'y >= rows_now()' not in paint:
        return 'greenhouse floor-polygon lookup must reject out-of-range coordinates'
    tool = body('void gh_tool_target(', '\n/* 800D812C')
    if not tool or 'br < 0 || br >= rows_now()' not in tool:
        return 'greenhouse tool target must validate its base row and column'
    bed = body('int gh_bed_pos(', '\n/* the things drawn')
    if not bed or 'x < 0 || x >= GH_COLS' not in bed or 'y >= rows_now()' not in bed:
        return 'greenhouse bed position must validate both coordinates'
    draw = body('void gh_draw_pos(', '\n/* 8011E1E8')
    if not draw or 'x < 0 || x >= GH_COLS' not in draw or 'y >= rows_now()' not in draw:
        return 'greenhouse draw position must validate both coordinates'
    return ''


def android_installer_recovery_safe():
    """Ensure an installed PAK is verified before its recovery backup can be discarded."""
    src = open(os.path.join(ROOT, 'android', 'app', 'src', 'main', 'java',
                            'org', 'hmbtn', 'refarmed', 'HMBTNActivity.java'),
               encoding='utf-8').read()
    expected = src.find('byte[] expectedHash = expected.digest();')
    verified = src.find('if (target.isFile() && MessageDigest.isEqual(expectedHash, sha256(target)))')
    backup_delete = src.find('if (backup.exists() && !backup.delete())')
    recovery = src.find('if (!target.isFile() && backup.isFile() && !backup.renameTo(target))')
    retry_recovery = src.find('if (backup.isFile()) {', verified + 1)
    if min(expected, verified, backup_delete, recovery, retry_recovery) < 0:
        return 'PAK verification or backup-recovery guard is missing'
    if not (expected < recovery < verified < backup_delete < retry_recovery):
        return 'backup cleanup must follow hash verification; recovery must precede replacement'
    return ''


def android_installer_fails_closed():
    """Do not allow SDL/native gameplay to resume after bundled PAK installation fails."""
    src = open(os.path.join(ROOT, 'android', 'app', 'src', 'main', 'java',
                            'org', 'hmbtn', 'refarmed', 'HMBTNActivity.java'),
               encoding='utf-8').read()
    start = src.find('super.onCreate(savedInstanceState);')
    guard = src.find('if (!gameDataReady)', start)
    finish = src.find('finish();', guard)
    resume_setup = src.find('setRequestedOrientation(', start)
    if min(start, guard, finish, resume_setup) < 0:
        return 'startup must check gameDataReady and finish on installation failure'
    if not (start < guard < finish < resume_setup):
        return 'game-data failure guard must run before Android activity setup can resume SDL'
    return ''


def fetch_fallback():
    """fetch_deps.py tries the next source when one is down or sends the wrong file, and fails cleanly
    when all do (fake downloads, nothing leaves this PC); '' when it does"""
    import contextlib, hashlib, io, shutil, tempfile, zipfile
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    import fetch_deps as f
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr('t-1/a.txt', 'a')
    good = buf.getvalue()
    tried = []

    def fake(url, path):
        tried.append(url)
        if 'dead' in url:
            raise OSError('mirror down')
        with open(path, 'wb') as out:
            out.write(b'wrong' if 'bad' in url else good)
    saved = f.download, f.DEPS, f.ZIG_LINUX, f.sources, sys.argv
    dest = tempfile.mkdtemp()
    try:
        f.download, sys.argv = fake, ['fetch_deps.py', '--linux', '--dest', dest]
        dep = dict(name='t', top='t-1', linux=True, url='https://x/t-1.zip', sha256=hashlib.sha256(good).hexdigest())
        f.DEPS, f.ZIG_LINUX = [dep], dep         # (Windows takes DEPS, Linux and macOS ZIG_LINUX)
        f.sources = lambda url: ['https://dead/t', 'https://bad/t', url]
        with contextlib.redirect_stdout(io.StringIO()):
            f.main()
            if tried != ['https://dead/t', 'https://bad/t', 'https://x/t-1.zip'] or os.listdir(dest) != ['t']:
                return 'did not fall back: %s' % tried
            shutil.rmtree(os.path.join(dest, 't'))
            f.sources = lambda url: ['https://dead/t', 'https://bad/t']
            try:
                f.main()
                return 'no error when every source failed'
            except SystemExit:
                pass
        return '' if os.listdir(dest) == [] else 'left %s behind' % os.listdir(dest)
    finally:
        f.download, f.DEPS, f.ZIG_LINUX, f.sources, sys.argv = saved
        shutil.rmtree(dest, ignore_errors=True)




def android_indonesian_pack_pipeline():
    """Ensure the documented Indonesian Android build stages the translated PAK before Gradle."""
    script = open(os.path.join(ROOT, 'android', 'build-android-id.sh'), encoding='utf-8').read()
    readme = open(os.path.join(ROOT, 'android', 'README.md'), encoding='utf-8').read()
    required = (
        'python3 build.py --clean --lang id --pak',
        'PAK="build/HarvestMoonBTN.pak"',
        'if [[ ! -s "$PAK" ]]',
        'ASSET="android/app/src/main/assets/HarvestMoonBTN.pak"',
        'cp "$PAK" "$ASSET"',
        'cmp -s "$PAK" "$ASSET"',
        'gradle --no-daemon assembleDebug',
        'if [[ ! -s "$APK" ]]',
    )
    positions = [script.find(token) for token in required]
    if any(p < 0 for p in positions) or positions != sorted(positions):
        return 'Indonesian PAK must be generated, checked, staged, compared and packaged before APK acceptance'
    if 'bash android/build-android-id.sh' not in readme or 'Gradle alone' not in readme:
        return 'Android README must direct users to the complete Indonesian asset-staging build script'
    return ''


def posix_machine_scheduler():
    """Audit POSIX handoffs, SDL ownership, worker audio and explicit teardown."""
    machine = open(os.path.join(RT, 'machine.c'), encoding='utf-8').read()
    worker = open(os.path.join(RT, 'machine_thread.c'), encoding='utf-8').read()
    worker_h = open(os.path.join(RT, 'machine_thread.h'), encoding='utf-8').read()
    sched = open(os.path.join(RT, 'sched.c'), encoding='utf-8').read()
    main_src = open(os.path.join(RT, 'main.c'), encoding='utf-8').read()
    android_mk = open(os.path.join(ROOT, 'android', 'app', 'src', 'main', 'jni', 'Android.mk'),
                      encoding='utf-8').read()
    test = open(os.path.join(RT, 'tests', 'machine_thread_test.c'), encoding='utf-8').read()

    required_machine = (
        '#include "machine_thread.h"',
        'machine_thread_start(second_main)',
        'machine_thread_switch(1)',
        'machine_thread_switch(0)',
        'machine_thread_finished()',
        'chain_matches = n > chain_n',
        'HMBTN_POSIX_MACHINE_WORKER_EXPERIMENTAL',
        'POSIX backend disabled pending Android runtime validation',
    )
    if any(token not in machine for token in required_machine):
        return 'machine.c must retain the experimental gate and cooperative POSIX stack handoffs'

    required_worker = (
        'pthread_create(&worker, &attr, worker_main, NULL)',
        'pthread_cond_wait(&changed, &lock)',
        'pthread_join(worker, NULL)',
        'pthread_attr_setstacksize(&attr, 16u * 1024u * 1024u)',
        'void machine_thread_shutdown(void)',
        'int machine_thread_is_worker(void)',
    )
    if any(token not in worker for token in required_worker):
        return 'POSIX worker must preserve its stack, predicate waits, join and worker identity'
    if any(token not in worker_h for token in ('machine_thread_shutdown', 'machine_thread_is_worker')):
        return 'worker lifecycle functions must be declared'

    # platform_frame is reached only after machine_vblank returns zero. The
    # second-machine branch must switch to machine zero and return one first.
    if 'if (!machine_vblank()) platform_frame();' not in sched:
        return 'SDL platform_frame must remain conditional on the active machine handoff'
    second = machine[machine.find('int machine_vblank(void)'):]
    if not ('g_machine = 0;' in second and 'switch_to_first();' in second and 'return 1;' in second):
        return 'the second machine must restore machine zero before returning past the SDL frame gate'
    audio = sched[sched.find('void spu_catch_up(void)'):sched.find('void spu_irq_callback')]
    if 'g_machine == g_heard' not in audio or 'platform_audio_push(spu_buf, chunk)' not in audio:
        return 'worker-side audio ownership must remain selected by g_machine and g_heard'

    if 'machine_thread_shutdown();' not in main_src or not (
        main_src.find('machine_thread_shutdown();') < main_src.rfind('platform_shutdown();')
    ):
        return 'the POSIX worker must be joined before SDL teardown'
    if 'if (!machine_thread_is_worker())' not in main_src:
        return 'fatal worker errors must not show an SDL video message box from the worker'
    if '$(wildcard $(RUNTIME_PATH)/*.c)' not in android_mk or '-funwind-tables' not in android_mk:
        return 'Android NDK build must include the scheduler and retain unwind tables'
    if 'HMBTN_VULKAN' in android_mk:
        return 'the Android scheduler audit assumes the current CPU renderer target'

    for token in ('first VBlank yield', 'repeated VBlank yield', 'farm-frame park',
                  'door transition resumes', 'machine_thread_shutdown()'):
        if token not in test:
            return 'machine-thread unit test must cover repeated handoff, park/resume and shutdown'
    if 'machine_thread_finished()' not in test or 'machine_thread_is_worker()' not in test:
        return 'machine-thread test must check worker completion and identity'
    return ''


def player_nameplate_path():
    """Keep local nameplate drawing after the verified main-farmer call returns."""
    recomp = open(os.path.join(ROOT, 'tools', 'recomp.py'), encoding='utf-8').read()
    p2 = open(os.path.join(ROOT, 'runtime', 'p2.c'), encoding='utf-8').read()
    psx = open(os.path.join(ROOT, 'runtime', 'psx_recomp.h'), encoding='utf-8').read()
    jni = open(os.path.join(ROOT, 'android', 'app', 'src', 'main', 'jni', 'farm_snapshot_jni.c'),
               encoding='utf-8').read()
    activity = open(os.path.join(ROOT, 'android', 'app', 'src', 'main', 'java', 'org',
                                 'hmbtn', 'refarmed', 'HMBTNActivity.java'), encoding='utf-8').read()

    if "MODULE_PRE_CALL_HOOKS = {'GF_FARM': {0x800C17D8: 'p2_local_anchor_reset();'}}" not in recomp:
        return 'local anchor must be reset immediately before the main farmer draw call'
    if "MODULE_POST_CALL_HOOKS = {'GF_FARM': {0x800C17D8: 'p2_local_nameplate(c);'}}" not in recomp:
        return 'local nameplate must draw only after the main farmer draw call returns'
    if "MODULE_POST_CALL_TARGETS = {'GF_FARM': {0x800C17D8: 0x800CA24C}}" not in recomp:
        return 'post-call hook must validate the exact main farmer draw target'
    emitter_start = recomp.find('class Emitter:')
    call_start = recomp.find("elif k == 'call':", emitter_start)
    call_end = recomp.find("elif k == 'callr':", call_start)
    call_emitter = recomp[call_start:call_end]
    if call_start < 0 or call_end < 0 or call_emitter.find("self.call_expr(mod, t)") < 0:
        return 'recompiler call emission is missing'
    if call_emitter.find("post_call_hook") < call_emitter.find("self.call_expr(mod, t)"):
        return 'post-call hook must execute after the callee returns'
    if 'void p2_local_anchor_reset(void);' not in psx or 'void p2_local_nameplate(CPU *c);' not in psx:
        return 'generated code must have prototypes for both local nameplate hooks'
    if 'p2_local_anchor((int16_t)x, (int16_t)y)' not in psx:
        return 'local player anchor must use the existing projected sprite coordinates'
    if 'p2_local_anchor_reset(void)' not in p2 or 'p2_local_nameplate(CPU *c)' not in p2:
        return 'local anchor lifecycle or renderer is missing'
    local_start = p2.find('void p2_local_nameplate(CPU *c)')
    local_end = p2.find('\nvoid remote_players_draw', local_start)
    if local_start < 0 or local_end < 0:
        return 'local nameplate renderer boundaries are malformed'
    local_body = p2[local_start:local_end]
    if 'memcpy(regs, c->r, sizeof regs);' not in local_body or 'memcpy(c->r, regs, sizeof regs);' not in local_body:
        return 'local nameplate must preserve the game CPU registers'
    if 'remote_players_draw(c);' not in recomp:
        return 'remote avatar rendering must remain enabled'
    if 'p2_set_local_name(utf, is_owner == JNI_TRUE);' not in jni:
        return 'JNI must retain the authenticated local display name and Owner flag'
    if 'nativeSetLocalName(displayName == null ? "Farmer" : displayName, isOwner);' not in activity:
        return 'Android activity must initialize the local display name before multiplayer roster state'
    return ''
def main():
    os.makedirs(OUT, exist_ok=True)
    everything = [f for f in sorted(glob.glob(os.path.join(RT, '*.c')))
                  if os.path.basename(f) not in ('main.c', 'platform_sdl.c', 'netplay.c')]
    failed = []
    missing = sdl_dyn_missing()
    print('%-16s %s  %s' % ('sdl_dyn', 'FAIL' if missing else 'ok  ',
                            'not in runtime/sdl_dyn.h: ' + ', '.join(missing) if missing else 'every SDL call is loaded'))
    if missing:
        failed.append('sdl_dyn')
    layout_problem = touch_layout_consistent()
    print('%-16s %s  %s' % ('touch_layout', 'FAIL' if layout_problem else 'ok  ',
                            layout_problem or 'rendering and hitboxes share shoulder geometry'))
    if layout_problem:
        failed.append('touch_layout')
    durable_problem = memcard_durable_write()
    print('%-16s %s  %s' % ('memcard_durable', 'FAIL' if durable_problem else 'ok  ',
                            durable_problem or 'card image is synced before replacement'))
    if durable_problem:
        failed.append('memcard_durable')
    interaction_state_problem = interaction_machine_state()
    print('%-16s %s  %s' % ('interaction_state', 'FAIL' if interaction_state_problem else 'ok  ',
                            interaction_state_problem or 'fridge and outfit interaction state included'))
    if interaction_state_problem:
        failed.append('interaction_state')
    friends_state_problem = friends_machine_state()
    print('%-16s %s  %s' % ('friends_state', 'FAIL' if friends_state_problem else 'ok  ',
                            friends_state_problem or 'pending birthday text state included in snapshots'))
    if friends_state_problem:
        failed.append('friends_state')
    nameplate_problem = player_nameplate_path()
    print('%-16s %s  %s' % ('local_nameplate', 'FAIL' if nameplate_problem else 'ok  ',
                            nameplate_problem or 'local label is independent of remote roster count'))
    if nameplate_problem:
        failed.append('local_nameplate')
    p2_state_problem = p2_machine_state()
    print('%-16s %s  %s' % ('p2_state', 'FAIL' if p2_state_problem else 'ok  ',
                            p2_state_problem or 'farmer-two state inventory included in machine snapshots'))
    if p2_state_problem:
        failed.append('p2_state')
    marks_state_problem = marks_machine_state()
    print('%-16s %s  %s' % ('marks_state', 'FAIL' if marks_state_problem else 'ok  ',
                            marks_state_problem or 'daily horse-care state included in snapshots'))
    if marks_state_problem:
        failed.append('marks_state')
    buildorder_state_problem = buildorder_machine_state()
    print('%-16s %s  %s' % ('buildorder_state', 'FAIL' if buildorder_state_problem else 'ok  ',
                            buildorder_state_problem or 'extension globals included in machine snapshots'))
    if buildorder_state_problem:
        failed.append('buildorder_state')
    state_problem = savestate_durable_write()
    print('%-16s %s  %s' % ('savestate_durable', 'FAIL' if state_problem else 'ok  ',
                            state_problem or 'slot replacement is synced and preserves prior state'))
    if state_problem:
        failed.append('savestate_durable')
    shipbin_problem = shipbin_menu_indices()
    print('%-16s %s  %s' % ('shipbin_indices', 'FAIL' if shipbin_problem else 'ok  ',
                            shipbin_problem or 'menu slot/page bounds checked before lookup'))
    if shipbin_problem:
        failed.append('shipbin_indices')
    greenhouse_problem = greenhouse_index_bounds()
    fridge_problem = fridge_cook_tab_bounds()
    print('%-16s %s  %s' % ('fridge_tabs', 'FAIL' if fridge_problem else 'ok  ', fridge_problem or 'cooking tab indices are bounded to 0-16'))
    if fridge_problem:
        failed.append('fridge_tabs')
    print('%-16s %s  %s' % ('greenhouse_bounds', 'FAIL' if greenhouse_problem else 'ok  ',
                            greenhouse_problem or 'field coordinates checked before address mapping'))
    if greenhouse_problem:
        failed.append('greenhouse_bounds')
    installer_problem = android_installer_recovery_safe()
    print('%-16s %s  %s' % ('android_installer', 'FAIL' if installer_problem else 'ok  ',
                            installer_problem or 'verified PAK keeps its recovery backup'))
    if installer_problem:
        failed.append('android_installer')
    startup_problem = android_installer_fails_closed()
    print('%-16s %s  %s' % ('android_startup', 'FAIL' if startup_problem else 'ok  ',
                            startup_problem or 'missing game data stops the activity'))
    if startup_problem:
        failed.append('android_startup')
    problem = fetch_fallback()
    print('%-16s %s  %s' % ('fetch_fallback', 'FAIL' if problem else 'ok  ',
                            problem or 'a dead or wrong mirror is skipped'))
    if problem:
        failed.append('fetch_fallback')
    android_id_problem = android_indonesian_pack_pipeline()
    print('%-16s %s  %s' % ('android_id_pack', 'FAIL' if android_id_problem else 'ok  ',
                            android_id_problem or 'Indonesian PAK is verified and staged before Gradle'))
    if android_id_problem:
        failed.append('android_id_pack')
    scheduler_problem = posix_machine_scheduler()
    print('%-16s %s  %s' % ('posix_scheduler', 'FAIL' if scheduler_problem else 'ok  ',
                            scheduler_problem or 'POSIX worker is wired into native Android and desktop builds'))
    if scheduler_problem:
        failed.append('posix_scheduler')
    for name, deps in TESTS.items():
        srcs = [os.path.join(RT, 'tests', name + '.c')]
        srcs += everything if deps is None else [os.path.join(RT, d) for d in deps]
        exe = os.path.join(OUT, name + EXE)
        cmd = CC + ['-std=gnu11', '-O2', '-w', '-I' + RT] + srcs + ['-o', exe]
        if platform.system() != 'Windows':
            cmd += ['-lm', '-lpthread']
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            print(r.stdout + r.stderr)
            failed.append(name + ' (build)')
            continue
        r = subprocess.run([exe] + ([OUT] if name == 'spu_test' else []), cwd=OUT, capture_output=True, text=True)
        last = (r.stdout.strip().splitlines() or [''])[-1]
        print('%-16s %s  %s' % (name, 'ok  ' if r.returncode == 0 else 'FAIL', last))
        if r.returncode:
            # Preserve individual CHECK failures in CI logs; the final summary alone
            # is insufficient to diagnose which filesystem invariant regressed.
            if r.stdout.strip():
                print(r.stdout.rstrip())
            if r.stderr.strip():
                print(r.stderr.rstrip(), file=sys.stderr)
            failed.append(name)
    if failed:
        sys.exit('failed: ' + ', '.join(failed))


if __name__ == '__main__':
    main()
