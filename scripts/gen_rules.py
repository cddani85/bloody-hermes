"""Makes src/rules.blood from a Hermes Agent checkout: gen_rules.py HERMES_DIR src/rules.blood"""
import sys, re
sys.path.insert(0, sys.argv[1])
sys.dont_write_bytecode = True
try:
    import re._parser as sp, re._constants as sc
except ImportError:
    import sre_parse as sp, sre_constants as sc
from approval.detection import patterns as P

SKIP = ('PowerShell', 'Windows', 'cmd ', 'taskkill', 'Stop-Process', 'Format-Volume', 'Clear-Disk', 'diskpart', 'format.com', 'cipher',
        'icacls', 'vssadmin', 'wmic', 'wbadmin', 'bcdedit', 'registry', 'Stop-Service', '(sc)', 'Invoke-Expression', 'drive root', 'launchd')
OWN = set(P._CUSTOM_MATCHERS)


def req(t):
    """Set of literals one of which every match holds, or None."""
    best, run = None, ''
    def better(a, b):
        if a is None: return b
        if b is None: return a
        return a if min(map(len, a)) >= min(map(len, b)) else b
    for op, av in list(t) + [(None, None)]:
        if op is sc.LITERAL:
            run += chr(av).lower(); continue
        if run:
            best = better(best, {run}); run = ''
        if op is sc.BRANCH:
            alts = [req(x) for x in av[1]]
            if all(a is not None for a in alts): best = better(best, set().union(*alts))
        elif op is sc.SUBPATTERN: best = better(best, req(av[-1]))
        elif op in (sc.MAX_REPEAT, sc.MIN_REPEAT, getattr(sc, 'POSSESSIVE_REPEAT', None)) and av[0] > 0: best = better(best, req(av[2]))
        elif op is getattr(sc, 'ATOMIC_GROUP', None) and op is not None: best = better(best, req(av))
    return best


rows = []
for kind, src in (('hard', P.HARDLINE_PATTERNS), ('wipe', P.DISK_WIPE_PATTERNS), ('ask', P.DANGEROUS_PATTERNS)):
    for p in src:
        r, d = getattr(p[0], 'pattern', p[0]), p[1]
        if any(s in d for s in SKIP) or d in OWN: continue
        r = r.replace(r'\.hermes', r'\.b?hermes').replace('hermes_home', 'b?hermes_home').replace(r'\bhermes', r'\bb?hermes').replace(r'\b(hermes|', r'\b(b?hermes|')
        r = re.sub(r'\\u([0-9a-fA-F]{4})', r'\\x{\1}', r)
        r = re.sub(r'\\U([0-9a-fA-F]{8})', lambda m: r'\x{%x}' % int(m.group(1), 16), r)
        r = ''.join(c if ord(c) < 128 else r'\x{%x}' % ord(c) for c in r).replace('\n', r'\n')
        pat = sp.parse(re.sub(r'\\x\{([0-9a-fA-F]+)\}', lambda m: r'\U%08x' % int(m.group(1), 16), r), P._RE_FLAGS)
        need = sorted(req(pat) or [])
        if any(len(n.strip()) < 2 for n in need): need = []
        if len(need) > 14: need = []
        if d in P._CONTENT_RULE_DESCRIPTIONS and 'curl/wget' in d: need = ['curl', 'wget']
        d = d.replace('hermes', 'bhermes').replace('Hermes', 'bhermes')
        rows.append((kind, r, d, need, kind == 'wipe' and p[2] or d in P._QUOTE_MASKED_DANGEROUS_DESCRIPTIONS or d == 'fork bomb'))


def q(s):
    h = '##' if '"#' in s else '#'
    return f'r{h}"{s}"{h}'


if __name__ == '__main__':
    out = ['''/// Shell commands that are blocked or need a person's word, as regular expressions. Made by
/// `scripts/gen_rules.py` from Hermes Agent's `approval/detection/patterns.py` (MIT, Nous Research);
/// the rules for Windows are left out. Change the script, not this file.
namespace bhermes

/// `need` are texts of which every match holds one. `prose` rules skip quoted text.
priv struct Rule { re: str, why: str, need: Vec<str>, prose: bool }
''']
    for kind, name, doc in (('hard', 'hard_rules', 'Never runs, whatever the settings.'), ('wipe', 'wipe_rules', 'Erases a disk: a person answers each time.'), ('ask', 'ask_rules', 'Needs approval. `why` is also the key of a saved approval.')):
        out.append(f'/// {doc}\npriv fn {name}() -> Vec<Rule> {{\n    [')
        for k, r, d, need, prose in rows:
            if k == kind:
                n = '[' + ', '.join(q(x) if '"' in x or '\\' in x or '$' in x else '"%s"' % x for x in need) + ']'
                out.append(f'        Rule {{ re: {q(r)}, why: {q(d) if chr(34) in d else chr(34)+d+chr(34)}, need: {n}, prose: {"true" if prose else "false"} }}')
        out.append('    ]\n}\n')
    open(sys.argv[2], 'w').write('\n'.join(out).rstrip('\n') + '\n')
    print(len(rows), sum(len(r[1]) for r in rows), [r[2] for r in rows if not r[3]])
