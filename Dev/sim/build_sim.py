#!/usr/bin/env python3
"""
build_sim.py -- crude C++ -> JS transpiler + bundler for the Brio Gauge browser sim.

    python sim/build_sim.py            (from Dev/; paths are relative to this file)

Inputs   include/config.h (#defines), include/theme.h + include/vehicle_profile.h (constexpr namespaces),
         every lib/<X>/<X>.h (enums, POD structs, constexpr -> globals) and every lib/<X>/<X>.cpp
         except EXCLUDE_LIBS (each becomes a JS module object named after its namespace),
         platformio.ini (SPI_FREQUENCY).
Outputs  sim/dist/firmware.js  (core + transpiled firmware; used by node selftest)
         sim/dist/index.html   (single self-contained page)

main.cpp is NOT transpiled: its loop/handleInput is hand-ported in sim/sim_main.js (keep in sync!).
Deliberately regex-y ("redneck, not proper"). Unknown stuff => WARN + keep going.
"""
import json, os, re, shutil, subprocess, sys, hashlib, datetime, glob

HERE = os.path.dirname(os.path.abspath(__file__))
DEV = os.path.dirname(HERE)
P = lambda *a: os.path.join(DEV, *a)
SRC_CONFIG = P('include', 'config.h')
SRC_VEHICLE = P('include', 'vehicle_profile.h')
SRC_THEME = P('include', 'theme.h')
SRC_FONTS = P('include', 'fonts', 'brio_fonts.h')
SRC_PIO = P('platformio.ini')
DIST = os.path.join(HERE, 'dist')
EXCLUDE_LIBS = {'CanBus', 'Sensors', 'Obd', 'Recorder', 'Console', 'Buttons', 'SettStore', 'Lcd', 'BootLog'}   # sniffer-only / real hardware (I²C, NVS)
# module load order (others are appended alphabetically)
MODULE_ORDER = ['Telemetry', 'Settings', 'Insights', 'RevLed', 'Inputs', 'Shell', 'Ui', 'Demo']
# extra JS put at the top of a module (hard-coded special cases)
MODULE_PRELUDE = {'Telemetry': 'let data_ = TelemetryData();   // TelemetryStore member data_ (hard-coded)'}
SKIP_TOPLEVEL = re.compile(r'\bU8G2|\boled\b|\bTFT_eSPI\s+tft\b|^\s*using\b|\bWire\b|\bportMUX_TYPE\b|^\s*TelemetryStore\s+Telemetry\b|^\s*extern\b')
SPECIAL_CASES = [  # applied to raw C++ before anything else
    (r'\bIRAM_ATTR\b', ''), (r'\bPROGMEM\b', ''), (r'\.c_str\(\)', ''),
    (r'\btask(?:ENTER|EXIT)_CRITICAL\s*\([^)]*\)\s*;', ''),        # Telemetry.cpp spinlock
]

WARNINGS = []
def warn(msg):
    if msg in WARNINGS: return
    WARNINGS.append(msg); print('  WARN', msg)

INT_T = r'(?:int|long|short|unsigned|signed|size_t|u?int(?:8|16|32|64)_t|byte|word|uint)'
BASE_T = r'(?:' + INT_T[3:-1] + r'|float|double|bool|char|auto|String|void)'
CLASS_T = {'TFT_eSprite', 'Adafruit_NeoPixel'}
ENUM_TYPES, STRUCT_T = set(), set()
FIELD_CHAR_SIZES = {}                    # struct char-array fields: name -> size expr

# ── lexing helpers ────────────────────────────────────────────────────────────
def strip_comments(src):
    out, i, n = [], 0, len(src)
    while i < n:
        c = src[i]
        if c in '"\'':
            j = i + 1
            while j < n and src[j] != c: j += 2 if src[j] == '\\' else 1
            out.append(src[i:j + 1]); i = j + 1
        elif src.startswith('//', i):
            j = src.find('\n', i); i = n if j < 0 else j
        elif src.startswith('/*', i):
            j = src.find('*/', i + 2); i = n if j < 0 else j + 2
        else:
            out.append(c); i += 1
    return ''.join(out)

STRS = []
def hide_strings(src):
    def rep(m):
        STRS.append(m.group(0)); return f'__S{len(STRS) - 1}__'
    return re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])+\'', rep, src)

def show_strings(src):
    for _ in range(3): src = re.sub(r'__S(\d+)__', lambda m: STRS[int(m.group(1))], src)
    return src

def match_close(s, i, o='{', c='}'):
    d = 0
    for j in range(i, len(s)):
        if s[j] == o: d += 1
        elif s[j] == c:
            d -= 1
            if d == 0: return j
    raise ValueError(f'unbalanced {o}{c}')

def split_top(s, sep=','):
    parts, d, cur = [], 0, ''
    for ch in s:
        if ch in '([{': d += 1
        elif ch in ')]}': d -= 1
        if ch == sep and d == 0: parts.append(cur); cur = ''
        else: cur += ch
    parts.append(cur)
    return parts

def find_stmt_end(s, i):
    d = 0
    for j in range(i, len(s)):
        ch = s[j]
        if ch in '([{': d += 1
        elif ch in ')]}':
            d -= 1
            if d < 0: return j
        elif ch == ';' and d == 0: return j
    return len(s)

STR_MACROS = set()

def preprocess(src, fname):
    lines, defines = [], []
    for ln in src.split('\n'):
        s = ln.strip()
        if s.startswith('#'):
            m = re.match(r'#\s*define\s+([A-Za-z_]\w*)(?!\()\s+(.+)$', s)
            if m:
                defines.append((m.group(1), m.group(2).strip()))
                if m.group(2).strip().startswith('"'): STR_MACROS.add(m.group(1))
            elif re.match(r'#\s*(if|ifdef|ifndef|else|elif)\b', s) and 'APP_SNIFFER' not in s and 'FEATURE_DEMO' not in s:
                warn(f'{fname}: preprocessor conditional ignored (both branches kept): {s}')
            lines.append('')
        else:
            lines.append(ln)
    return '\n'.join(lines), defines

def load(path):
    raw = open(path, encoding='utf-8').read()
    for a, b in SPECIAL_CASES: raw = re.sub(a, b, raw)
    return preprocess(strip_comments(raw), os.path.basename(path))

# ── expression-level rewrites ─────────────────────────────────────────────────
def lit_of(ph):
    m = re.match(r'__S(\d+)__', ph); return STRS[int(m.group(1))] if m else ph

def is_type(t): return bool(re.fullmatch(BASE_T, t)) or t in ENUM_TYPES or t in CLASS_T or t in STRUCT_T

def cast_prefix(t):
    if re.fullmatch(INT_T, t): return '~~'
    if t in ('float', 'double'): return '+'
    if t == 'bool': return '!!'
    return ''

def int_div(s, ints):
    """a / b with both operands int-typed names or int literals -> ~~(a / b) (C integer division)."""
    rx = re.compile(r'(?<![\w.\])\]])([A-Za-z_]\w*|\d+)\s*/\s*([A-Za-z_]\w*|\d+)\b(?![\w.(\[])')
    def isint(tok): return tok.isdigit() or tok in ints
    out, pos = [], 0
    for m in rx.finditer(s):
        before = s[:m.start()].rstrip()
        if not (isint(m.group(1)) and isint(m.group(2))) or (before and before[-1] in '*/%'):
            continue
        out.append(s[pos:m.start()] + f'~~({m.group(1)} / {m.group(2)})'); pos = m.end()
    out.append(s[pos:])
    return ''.join(out)

def rewrite_expr(s, own_ns, ints=frozenset(), sizes=None, struct_vars=frozenset()):
    sizes = sizes or {}
    # C string-literal adjacency ("GEAR " DOT " %s") -> JS concatenation
    if STR_MACROS:
        tok = r'(?:__S\d+__|\b(?:' + '|'.join(sorted(STR_MACROS)) + r')\b)'
        for _ in range(4): s = re.sub('(' + tok + r')\s+(?=' + tok + ')', r'\1 + ', s)
    # snprintf(target, size, fmt, ...) -> target = __snprintf(size, fmt, ...)  (truncates like C)
    s = re.sub(r'\bsnprintf\s*\(\s*([\w.\[\]]+)\s*,', r'\1 = __SNPRINTF__(', s)
    s = re.sub(r'(?<![\w.])sprintf\s*\(\s*([\w.\[\]]+)\s*,', r'\1 = __SPRINTF__(', s)
    s = s.replace('__SNPRINTF__(', '__snprintf(').replace('__SPRINTF__(', 'sprintf(')
    def sz(m):
        name = re.findall(r'[A-Za-z_]\w*', m.group(1))[-1]
        v = sizes.get(name, FIELD_CHAR_SIZES.get(name))
        if v is None: warn(f'sizeof({m.group(1)}) unknown, using 9999'); return '9999'
        return f'({v})'
    s = re.sub(r'\bsizeof\s*\(\s*([\w.\[\]]+)\s*\)', sz, s)
    s = re.sub(r'\bstrcpy\s*\(\s*(\w+)\s*,', r'\1 = String(', s)
    s = re.sub(r'\bstrcat\s*\(\s*(\w+)\s*,', r'\1 += String(', s)
    s = re.sub(r'\bstrlen\s*\(', '__strlen(', s)
    for bad in ('dtostrf', 'memset', 'memcpy', 'strncpy'):
        if re.search(r'\b' + bad + r'\b', s): warn(f'{bad}() not supported')
    # char-array idioms (hard-coded): buf[0] = x;  -> buf = String(x);   x.text[i] -> x.text.charCodeAt(i)
    for name in sizes:
        s = re.sub(r'(?<![\w.])' + name + r'\[0\]\s*=(?!=)\s*([^;]+);', name + r' = String(\1);', s)
    s = re.sub(r'\.text\[([^\]]+)\]', r'.text.charCodeAt(\1)', s)
    def charcast(m):
        lit = lit_of(m.group(1))
        try: code = ord(eval(lit))
        except Exception: code = 48; warn(f'char literal {lit} not understood')
        return f'String.fromCharCode({code} +'
    s = re.sub(r'\bchar\s*\(\s*(__S\d+__)\s*\+', charcast, s)
    # struct literals: T{} -> T()
    for t in STRUCT_T: s = re.sub(r'\b' + t + r'\s*\{\s*\}', t + '()', s)
    # struct-valued variable assignment copies: D = d; -> D = __clone(d);
    for v in struct_vars:
        s = re.sub(r'(?<![\w.])(?<!let )' + v + r'\s*=(?!=)\s*([^;]+);', lambda m: f'{v} = __clone({m.group(1).strip()});', s)
    s = int_div(s, ints)
    s = re.sub(r'static_cast\s*<\s*(?:const\s+)?(?:unsigned\s+)?(\w+)\s*>\s*', lambda m: cast_prefix(m.group(1)), s)
    s = re.sub(r'\(\s*(?:const\s+)?(?:unsigned\s+|signed\s+)?(\w+)\s*\)\s*(?=[\w(.\-+~!])',
               lambda m: cast_prefix(m.group(1)) if is_type(m.group(1)) else m.group(0), s)
    for ns in own_ns: s = re.sub(r'\b' + ns + r'::', '', s)
    s = re.sub(r'\bstd::', '', s)
    s = re.sub(r'\b(\w+)::', r'\1.', s)
    s = s.replace('->', '.')
    s = re.sub(r'(?<![\w.])((?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?)[fF]\b', r'\1', s)
    s = re.sub(r'(?<![\w.])(0[xX][0-9a-fA-F]+|\d+)(?:[uU][lL]{0,2}|[lL]{1,2}[uU]?)\b', r'\1', s)
    s = re.sub(r'\b(nullptr|NULL)\b', 'null', s)
    s = re.sub(r'\b(?:u8g2_|U8G2_|U8X8_)\w*', '0', s)
    s = re.sub(r'([(,]\s*)&(?=[A-Za-z_])', r'\1', s)
    s = re.sub(r'\[\s*[&=]?\s*\]\s*\(([^)]*)\)\s*(?:->\s*\w+\s*)?\{', lambda m: '(' + ', '.join(n for n, _ in params_info(m.group(1))) + ') => {', s)
    return s

def params_info(params):
    out = []
    for p in split_top(params):
        p = p.strip()
        if not p or p == 'void': continue
        default = ''
        if '=' in p: p, default = p.split('=', 1); default = '=' + default.strip()
        p = re.sub(r'\[[^\]]*\]', '', p).strip()
        m = re.search(r'([A-Za-z_]\w*)\s*$', p)
        if not m: warn(f'cannot parse param "{p}"'); continue
        ty = p[:m.start()]
        kind = 'int' if (re.search(r'\b' + INT_T + r'\b', ty) and '*' not in ty and '[' not in ty) else 'other'
        out.append((m.group(1) + default, kind))
    return out

# ── declarations ──────────────────────────────────────────────────────────────
def type_alt():
    extra = '|'.join(sorted(map(re.escape, ENUM_TYPES | CLASS_T | STRUCT_T)))
    return BASE_T[:-1] + ('|' + extra if extra else '') + ')'

def arr_init(dims, leaf):
    if len(dims) == 1: return f'__arr({dims[0] or 0}, {leaf})' if not leaf.startswith('()') else f'__arrOf({dims[0] or 0}, {leaf[2:]})'
    return f'__arrN([{", ".join(d or "0" for d in dims)}], {leaf})'

def rewrite_decls(s, hoist=None, fname='', kinds=None, sizes=None, names=None):
    """`[static|const] TYPE name [= init][, ...];` -> `let name = init;`  Records kinds/sizes/names."""
    kinds = {} if kinds is None else kinds
    sizes = {} if sizes is None else sizes
    rx = re.compile(r'(?P<pre>(?:^|[{};(])[ \t]*(?:\n[ \t]*)*)'
                    r'(?P<q>(?:(?:static|const|constexpr|volatile|unsigned|signed|long|short|inline)\s+)*)'
                    r'(?P<t>' + type_alt() + r')\b(?P<ptr>(?:\s*[*&]\s*)+|\s+)(?:const\s+)?'
                    r'(?P<name>[A-Za-z_]\w*)\s*(?=[=;,\[(])', re.M)
    out, pos = [], 0
    while True:
        m = rx.search(s, pos)
        if not m: out.append(s[pos:]); break
        if m.group('name') in ('operator', 'return') or re.fullmatch(type_alt(), m.group('name')):
            out.append(s[pos:m.end()]); pos = m.end(); continue
        start = m.start('q')
        end = find_stmt_end(s, m.start('name'))
        body = s[m.start('name'):end]
        t, q, ptr = m.group('t'), m.group('q'), m.group('ptr')
        isptr, isref = '*' in ptr, '&' in ptr
        is_int = (bool(re.fullmatch(INT_T, t)) and not isptr) or ('long' in q and t in ('long', 'int'))
        decls = []
        for d in split_top(body):
            d = d.strip()
            if not d: continue
            dm = re.match(r'([A-Za-z_]\w*)\s*((?:\[[^\]]*\])*)\s*(?:=\s*(.*)|\((.*)\))?$', d, re.S)
            if not dm: warn(f'{fname}: cannot parse declarator "{show_strings(d)[:60]}"'); decls.append(d); continue
            name, arr, init, ctor = dm.group(1), dm.group(2), dm.group(3), dm.group(4)
            if names is not None: names.append(name)
            kinds[name] = 'int' if (is_int and not arr) else ('struct' if (t in STRUCT_T and not arr and not isref and not isptr) else 'other')
            if init is not None: init = init.strip()
            if arr:
                dims = re.findall(r'\[([^\]]*)\]', arr)
                if t == 'char' and not isptr:
                    sizes[name] = dims[0] or '9999'
                    if init is not None and not init.startswith('__S'): init = '""'
                    elif init is None: init = '""'
                elif init is None:
                    leaf = f'(){t}' if t in STRUCT_T else ('false' if t == 'bool' else '0')
                    init = arr_init(dims, leaf)
                else:
                    init = init.replace('{', '[').replace('}', ']')
            elif t in STRUCT_T:
                if init is None or re.fullmatch(t + r'\s*\(\s*\)|\{\s*\}|' + t + r'\s*\{\s*\}', init): init = f'{t}()'
                elif not (isref or isptr): init = f'__clone({init})'
            elif t in CLASS_T:
                if init is not None: init = re.sub(r'^' + t + r'\s*\(', f'new {t}(', init)
                else: init = f'new {t}({ctor or ""})'
            elif init is None and ctor is not None:
                init = ctor
            elif init is None:
                init = '""' if t == 'String' or (t == 'char' and isptr) else ('false' if t == 'bool' else '0')
            elif init.startswith('{'):
                init = init.replace('{', '[').replace('}', ']')
                warn(f'{fname}: brace-init of {name} turned into an array')
            elif is_int:
                init = f'~~({init})'
            decls.append(f'{name} = {init}')
        stmt = 'let ' + ', '.join(decls)
        if hoist is not None and 'static' in q:
            hoist.append(stmt + ';')
            out.append(s[pos:start] + '/*static hoisted*/'); pos = end + 1; continue
        out.append(s[pos:start] + stmt); pos = end
    return ''.join(out)

# ── enums / structs ───────────────────────────────────────────────────────────
ENUM_RX = re.compile(r'\benum\s+(class\s+|struct\s+)?(\w+)?\s*(?::\s*[\w:]+\s*)?\{([^}]*)\}\s*;')
STRUCT_RX = re.compile(r'(?:typedef\s+)?(struct|class)\s+(\w+)[^;{]*\{')

def collect_types(src):
    for m in ENUM_RX.finditer(src):
        if m.group(2): ENUM_TYPES.add(m.group(2))
    for m in re.finditer(r'\bstruct\s+(\w+)\s*\{', src): STRUCT_T.add(m.group(1))

def enum_js(m):
    is_class, name, body = bool(m.group(1)), m.group(2), m.group(3)
    v, items = -1, []
    for part in split_top(body):
        part = part.strip()
        if not part: continue
        if '=' in part:
            k, e = [x.strip() for x in part.split('=', 1)]
            try: v = int(eval(re.sub(r'[uUlL]+\b', '', e), {}, {k2: v2 for k2, v2 in items}))
            except Exception: warn(f'enum value {k} = {e} not evaluable; using {v + 1}'); v += 1
        else:
            k = part; v += 1
        items.append((k, v))
    obj = '{' + ', '.join(f'{k}: {v}' for k, v in items) + '}'
    if is_class: return f'const {name} = {obj};\n', name, items
    js = ''.join(f'const {k} = {v};\n' for k, v in items)
    if name: js += f'const __enum_{name} = {obj};\n'
    return js, name, items

def struct_js(name, body, own):
    names, kinds, sizes = [], {}, {}
    b = rewrite_decls(body, fname=f'struct {name}', kinds=kinds, sizes=sizes, names=names)
    for k, v in sizes.items(): FIELD_CHAR_SIZES[k] = v
    b = rewrite_expr(b, own)
    return f'function {name}() {{\n{b}\nreturn {{ {", ".join(names)} }};\n}}\n'

# ── top-level walker ──────────────────────────────────────────────────────────
FUNC_RX = re.compile(r'(?:(?:static|inline|constexpr|const|unsigned|virtual|extern)\s+)*'
                     r'[\w:<>]+(?:\s*[*&]\s*|\s+)(?:\w+::)?([A-Za-z_]\w*)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*(?:const\s*)?\{')
PROTO_RX = re.compile(r'\s*(?:(?:static|inline|extern|const|virtual|constexpr)\s+)*([\w:<>]+)[\s*&]+(\w+)\s*\(.*\)\s*(?:const\s*)?;\s*$', re.S)

def unwrap_namespaces(s):
    names = []
    while True:
        m = re.search(r'\bnamespace\s+(\w+)\s*\{', s)
        if not m: break
        names.append(m.group(1))
        b = m.end() - 1; e = match_close(s, b)
        s = s[:m.start()] + s[b + 1:e] + s[e + 1:]
    return s, names

def walk(s, modname, own, header=False):
    """Yield-ish: returns (out_lines, hoisted, exports, topvars). header=True: only enums/structs/consts."""
    out, hoisted, exports, topvars = [], [], [], []
    mod_kinds, mod_sizes = {}, {}
    i, n = 0, len(s)
    while i < n:
        while i < n and s[i] in ' \t\r\n;': i += 1
        if i >= n: break
        rest = s[i:]
        try:
            m = ENUM_RX.match(rest)
            if m:
                js, name, items = enum_js(m); out.append(js)
                exports += [k for k, _ in items] if not m.group(1) else [name]
                if name and not m.group(1): exports.append(f'__enum_{name}')
                i += m.end(); continue
            m = STRUCT_RX.match(rest)
            if m:
                b = i + m.end() - 1; e = match_close(s, b)
                semi = s.find(';', e); i = (semi + 1) if semi >= 0 else e + 1
                if m.group(1) == 'struct' and m.group(2) in STRUCT_T:
                    out.append(struct_js(m.group(2), s[b + 1:e], own)); exports.append(m.group(2))
                elif not header: warn(f'{modname}: {m.group(1)} {m.group(2)} skipped')
                continue
            m = FUNC_RX.match(rest)
            if m and not re.match(r'(?:return|else|if|while|for|switch)\b', rest):
                name, params = m.group(1), m.group(2)
                b = i + m.end() - 1; e = match_close(s, b)
                body = s[b + 1:e]; i = e + 1
                if header: continue
                if name in exports: warn(f'{modname}: duplicate function {name} — last one wins')
                exports.append(name)
                try:
                    pinfo = params_info(params)
                    kinds, sizes, hl = {}, dict(mod_sizes), []
                    js = rewrite_decls(body, hoist=hl, fname=f'{modname}.{name}', kinds=kinds, sizes=sizes)
                    pints = {p.split('=')[0] for p, k in pinfo if k == 'int'}
                    pother = {p.split('=')[0] for p, k in pinfo if k != 'int'}
                    ints = ({k for k, v in mod_kinds.items() if v == 'int'} - pother - {k for k, v in kinds.items() if v != 'int'}) \
                        | pints | {k for k, v in kinds.items() if v == 'int'}
                    svars = {k for k, v in mod_kinds.items() if v == 'struct'} - pother - set(kinds)
                    js = rewrite_expr(js, own, ints, sizes, svars)
                    hoisted += [rewrite_expr(h, own, ints, sizes) for h in hl]
                    out.append(f'function {name}({", ".join(p for p, _ in pinfo)}) {{{js}}}')
                except Exception as ex:
                    warn(f'{modname}.{name}: transpile failed ({ex}); emitted stub')
                    out.append(f'function {name}() {{ __simWarn("{name}: transpile failed"); }}')
                continue
            e = find_stmt_end(s, i)
            stmt = s[i:e + 1]; i = e + 1
            if SKIP_TOPLEVEL.search(show_strings(stmt)):
                out.append('/* skipped: ' + re.sub(r'\s+', ' ', show_strings(stmt))[:80].replace('*/', '') + ' */'); continue
            pm = PROTO_RX.match(stmt)
            if pm and pm.group(1) not in CLASS_T: continue
            names = []
            js = rewrite_decls(stmt, fname=modname, kinds=mod_kinds, sizes=mod_sizes, names=names)
            js = rewrite_expr(js, own, {k for k, v in mod_kinds.items() if v == 'int'}, mod_sizes)
            if not js.lstrip().startswith(('let', 'const')):
                if not header: warn(f'{modname}: unrecognised top-level statement commented out: {re.sub(chr(10), " ", show_strings(stmt))[:80]}')
                out.append('/* ?? ' + re.sub(r'\s+', ' ', show_strings(stmt))[:100].replace('*/', '') + ' */'); continue
            out.append(js); exports += names; topvars += names
        except Exception as ex:
            warn(f'{modname}: parse error near "{show_strings(rest[:50])!r}" ({ex}); skipping a statement')
            e = find_stmt_end(s, i); i = e + 1
    return out, hoisted, exports, topvars, mod_kinds

KNOWN_OBJS = {'tft', 'lcd', 'd', 'Math', 'vehicle', 'theme', 'String', 'Serial', 'oled', 'console', 'spr', 'strip', 'this', 'ins', 's', 'I', 'D', 'src'}

def transpile_module(cpp, modname, all_modules):
    s, defines = load(cpp)
    s = hide_strings(s)
    s, ns = unwrap_namespaces(s)
    own = set(ns) | {os.path.splitext(os.path.basename(cpp))[0] + 'Store'} | {'TelemetryStore'}
    out = [f'const {k} = {rewrite_expr(hide_strings(v), own)};' for k, v in defines]
    if modname in MODULE_PRELUDE: out.insert(0, MODULE_PRELUDE[modname])
    body_out, hoisted, exports, topvars, kinds = walk(s, modname, own)
    hoisted_names = [re.match(r'let\s+(\w+)', h).group(1) for h in hoisted if re.match(r'let\s+(\w+)', h)]
    body = '\n'.join(out + hoisted + body_out)
    plain = show_strings(body)
    for pat, what in [(r'\b(?:u?int\d+_t|unsigned)\s+\w+', 'C type left in output'), (r'::', '"::" left in output'), (r'\btemplate\b', 'template')]:
        for mm in re.finditer(pat, plain):
            warn(f'{modname}: {what}: {mm.group(0)}')
    refs = set(re.findall(r'\b([a-z]\w*)\.(?:k[A-Z]\w*|[a-z]\w*\s*\()', body))
    known = KNOWN_OBJS | set(exports) | set(all_modules) | set(hoisted_names)
    stubs = []
    for r in sorted(refs - known):
        if re.search(r'\blet\s+[^;]*\b' + r + r'\b', body) or re.search(r'\bfunction\s+\w+\([^)]*\b' + r + r'\b', body): continue
        stubs.append(f'const {r} = __stub("{r}");')
        warn(f'{modname}: unknown namespace/object "{r}" stubbed (returns 0)')
    vars_ = sorted(set(topvars + hoisted_names))
    acc = ', '.join(f'get {v}() {{ return {v}; }}, set {v}(x) {{ {v} = x; }}' for v in vars_)
    exp = sorted(set(e for e in exports if re.fullmatch(r'[A-Za-z_]\w*', e)) - set(vars_))
    js = (f'// ---- {modname}: transpiled from {os.path.basename(cpp)} ----\n'
          f'const {modname} = (function () {{\n' + '\n'.join(stubs) + '\n' + body +
          f'\nreturn {{ {", ".join(exp)}{", " if exp else ""}__vars: {{ {acc} }} }};\n}})();\n')
    return show_strings(js)

def transpile_header(h):
    s, defines = load(h)
    s = hide_strings(s)
    s, ns = unwrap_namespaces(s)
    out = [f'var {k}; try {{ {k} = ({rewrite_expr(hide_strings(v), set(ns))}); }} catch (e) {{}}' for k, v in defines]
    body_out, _, _, _, _ = walk(s, os.path.basename(h), set(ns), header=True)
    return show_strings(f'// ---- {os.path.relpath(h, DEV)} ----\n' + '\n'.join(out + body_out) + '\n')

def transpile_constns(path, objname):
    s, _ = load(path)
    s = hide_strings(s)
    s, ns = unwrap_namespaces(s)
    names = re.findall(r'\b(k[A-Z]\w*)\s*(?:\[[^\]]*\])?\s*=', s)
    js = rewrite_expr(rewrite_decls(s, fname=os.path.basename(path)), set(ns))
    return show_strings(f'// ---- {os.path.basename(path)} ----\nconst {objname} = (function () {{\n{js}\nreturn {{ {", ".join(names)} }};\n}})();\n')

def transpile_config():
    raw = strip_comments(open(SRC_CONFIG, encoding='utf-8').read())
    _, defs = preprocess(raw, 'config.h')
    out = ['// ---- config.h #defines ----', 'var FEATURE_DEMO = 1;   // the sim is the demo build (pio run -e demo)']
    for k, v in defs:
        if k == 'FEATURE_DEMO': continue
        v = re.sub(r'(?<![\w.])((?:\d+\.\d*|\.\d+|\d+))[fF]\b', r'\1', v)
        out.append(f'var {k}; try {{ {k} = ({v}); }} catch (e) {{ {k} = undefined; }}')
    return '\n'.join(out) + '\n'

def telemetry_fields(h):
    src = strip_comments(open(h, encoding='utf-8').read())
    m = re.search(r'struct\s+TelemetryData\s*\{', src)
    body = src[m.end():match_close(src, m.end() - 1)]
    fields = []
    for fm in re.finditer(r'(?:const\s+)?([\w:]+)\s+(\w+)\s*(?:=\s*([^;]+))?;', body):
        t, name, v = fm.groups()
        fields.append({'name': name, 'type': t})
    return fields

def spi_hz():
    try: return int(re.search(r'SPI_FREQUENCY=(\d+)', open(SRC_PIO, encoding='utf-8').read()).group(1))
    except Exception: return 27000000

def read(p): return open(p, encoding='utf-8').read()

def transpile_fonts():
    # baked .vlw arrays -> base64 -> __vlw() font objects (shim.js renders them like TFT_eSPI)
    import base64
    if not os.path.exists(SRC_FONTS): return ''
    src = read(SRC_FONTS)
    out = ['// ---- include/fonts/brio_fonts.h (vlw) ----']
    for m in re.finditer(r'const\s+uint8_t\s+(\w+)\[\]\s*PROGMEM\s*=\s*\{([^}]*)\}', src):
        b = bytes(int(v) for v in re.findall(r'\d+', m.group(2)))
        out.append(f'const {m.group(1)} = __vlw("{base64.b64encode(b).decode()}");')
    return '\n'.join(out) + '\n'

def transpile_qr():
    # include/repo_qr.h (generated by tools/make_qr.py) -> plain JS consts
    src = P('include', 'repo_qr.h')
    if not os.path.exists(src): return ''
    t = read(src)
    size = re.search(r'kRepoQrSize\s*=\s*(\d+)', t).group(1)
    stride = re.search(r'kRepoQrStride\s*=\s*(\d+)', t).group(1)
    body = t[t.index('{', t.index('kRepoQr[')) + 1:t.index('}', t.index('kRepoQr['))]
    vals = ', '.join(str(int(v, 16)) for v in re.findall(r'0x([0-9A-Fa-f]{2})', body))
    url = re.search(r'REPO_URL_TEXT\s+"([^"]*)"', t).group(1)
    return (f'// ---- include/repo_qr.h ----\nconst kRepoQrSize = {size}, kRepoQrStride = {stride};\n'
            f'const kRepoQr = [{vals}];\nconst REPO_URL_TEXT = "{url}";\n')

def main():
    try: sys.stdout.reconfigure(encoding='utf-8')
    except Exception: pass
    print('Brio Gauge sim build')
    os.makedirs(DIST, exist_ok=True)
    libs = sorted(d for d in os.listdir(P('lib')) if os.path.isdir(P('lib', d)) and d not in EXCLUDE_LIBS)
    libs = [l for l in MODULE_ORDER if l in libs] + [l for l in libs if l not in MODULE_ORDER]
    headers = [P('lib', l, l + '.h') for l in libs if os.path.exists(P('lib', l, l + '.h'))]
    cpps = [P('lib', l, l + '.cpp') for l in libs if os.path.exists(P('lib', l, l + '.cpp'))]
    for f in headers + cpps + [SRC_THEME, SRC_VEHICLE]:
        collect_types(hide_strings(strip_comments(read(f))))
    # module JS names = the .cpp's namespace (Telemetry.cpp has none -> "Telemetry")
    modnames = {}
    for c in cpps:
        m = re.search(r'\bnamespace\s+(\w+)\s*\{', strip_comments(read(c)))
        modnames[c] = m.group(1) if m else os.path.splitext(os.path.basename(c))[0]
    core = transpile_config() + transpile_constns(SRC_THEME, 'theme') + transpile_constns(SRC_VEHICLE, 'vehicle')
    core += transpile_fonts() + transpile_qr()
    core += ''.join(transpile_header(h) for h in headers)
    fw = '// ==== firmware modules: one call = one power-on (fresh statics) ====\nfunction __firmware() {\n'
    for c in cpps:
        fw += transpile_module(c, modnames[c], list(modnames.values()))
    fw += f'return {{ {", ".join(modnames.values())} }};\n}}\n'
    fields = telemetry_fields(P('lib', 'Telemetry', 'Telemetry.h'))
    srcs = headers + cpps + [SRC_THEME, SRC_VEHICLE, SRC_CONFIG, SRC_FONTS]
    h = hashlib.sha1(b''.join(open(p, 'rb').read() for p in srcs)).hexdigest()[:8]
    build = {'spiHz': spi_hz(), 'builtAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), 'srcHash': h,
             'warnings': WARNINGS, 'telemetryFields': fields, 'modules': list(modnames.values())}
    head = '// ---- build info ----\nconst SIM_BUILD = ' + json.dumps(build) + ';\n'
    core_js = head + read(os.path.join(HERE, 'shim.js')) + '\n' + core
    firmware_js = core_js + fw
    open(os.path.join(DIST, 'firmware.js'), 'w', encoding='utf-8').write(firmware_js)

    page = read(os.path.join(HERE, 'template.html'))
    photo = os.path.join(HERE, 'assets', 'gauge_photo.jpg')   # made by assets/make_photo.py from Media/CGG.jpeg
    if os.path.exists(photo):
        import base64
        page = page.replace('__GAUGE_PHOTO__', 'data:image/jpeg;base64,' + base64.b64encode(open(photo, 'rb').read()).decode())
    else:
        warn('sim/assets/gauge_photo.jpg missing: run sim/assets/make_photo.py')
    esc = lambda js: js.replace('</script', '<\\/script')
    page_js = read(os.path.join(HERE, 'sim_main.js')) + '\n' + read(os.path.join(HERE, 'page.js'))
    gen = (core + fw).replace('&', '&amp;').replace('<', '&lt;')
    for ph, val in (('/*__CORE__*/', esc(core_js)), ('/*__FIRMWARE__*/', esc(fw)), ('/*__PAGE__*/', esc(page_js)),
                    ('<!--__GENERATED__-->', gen)):
        page = page.replace(ph, val, 1)
    out = os.path.join(DIST, 'index.html')
    open(out, 'w', encoding='utf-8').write(page)
    print(f'  modules: {", ".join(f"{os.path.basename(c)}->{modnames[c]}" for c in cpps)}')
    print(f'  wrote {out} ({len(page) // 1024} KB), {len(WARNINGS)} warning(s), src hash {h}')

    node = shutil.which('node')
    ok = True
    if node:
        r = subprocess.run([node, os.path.join(HERE, 'selftest.js')], capture_output=True, text=True, encoding='utf-8', errors='replace')
        print('  selftest:', (r.stdout + r.stderr).strip().replace('\n', '\n    '))
        if r.returncode: ok = False; print('  !! selftest FAILED — fix before publishing')
    else:
        print('  (node not found: selftest skipped)')

    art = os.path.join(HERE, 'artifact.json')
    if os.path.exists(art) and ok:
        a = json.load(open(art, encoding='utf-8'))
        print('\nNEXT STEP (republish): call mcp__claude-artifacts__publish_files with\n'
              f'  slug="{a.get("slug")}", base_version="{a.get("version")}",\n'
              f'  files=[{{"as": "index.html", "path": "{out}"}}]'
              + (f', shared_live="{a["read"]}"' if a.get('read', 'owner') != 'owner' else '') + '\n'
              '  then write the returned version into sim/artifact.json ("version").\n'
              '  On a version conflict: get_artifact(slug) for the live version and retry.')
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())
