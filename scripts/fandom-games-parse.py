import json, re, html, sys
pages = json.load(open(sys.argv[1]))

def strip_templates(s):
    # remove {{...}} (nested), keep nothing
    out, depth, i = [], 0, 0
    while i < len(s):
        if s.startswith('{{', i): depth += 1; i += 2; continue
        if depth and s.startswith('}}', i): depth -= 1; i += 2; continue
        if not depth: out.append(s[i])
        i += 1
    return ''.join(out)

def inline(s):
    s = re.sub(r'<ref[^>]*/>', '', s)
    s = re.sub(r'<ref[^>]*>.*?</ref>', '', s, flags=re.S)
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    s = re.sub(r'\[\[(?:File|Image):[^\]]*\]\]', '', s)
    s = re.sub(r'\[\[Category:[^\]]*\]\]', '', s)
    s = strip_templates(s)
    keep_br = '\x00BR\x00'
    s = re.sub(r'<br\s*/?>', keep_br, s, flags=re.I)
    s = re.sub(r'</?(?:span|div|small|big|center|u|s|sup|sub|font)[^>]*>', '', s, flags=re.I)
    s = html.escape(html.unescape(s), quote=False)
    s = re.sub(r'\[\[([^|\]]+)\|([^\]]+)\]\]', r'\2', s)
    s = re.sub(r'\[\[([^\]]+)\]\]', lambda m: m.group(1).split('/')[-1], s)
    s = re.sub(r'\[(https?://[^\s\]]+)\s+([^\]]+)\]', lambda m: f'<a href="{m.group(1)}" target="_blank" rel="noopener nofollow">{m.group(2)}</a>', s)
    s = re.sub(r'\[(https?://[^\s\]]+)\]', '', s)
    s = re.sub(r"'''''(.+?)'''''", r'<b><i>\1</i></b>', s)
    s = re.sub(r"'''(.+?)'''", r'<b>\1</b>', s)
    s = re.sub(r"''(.+?)''", r'<i>\1</i>', s)
    s = s.replace(keep_br, '<br>')
    return re.sub(r'[ \t]+', ' ', s).strip()

def table(lines):
    rows, cur, head = [], None, []
    for ln in lines[1:]:
        if ln.startswith('|}'): break
        if ln.startswith('|-'):
            if cur is not None: rows.append(cur)
            cur = []
            continue
        if ln.startswith('!'):
            cells = re.split(r'!!|\|\|', ln[1:])
            (cur if cur is not None else head).extend(('th', inline(c.split('|')[-1])) for c in cells)
            continue
        if ln.startswith('|+'): continue
        if ln.startswith('|'):
            if cur is None: cur = []
            for c in ln[1:].split('||'):
                if '|' in c and not c.strip().startswith('[') and re.match(r'^\s*[a-z-]+\s*=', c):
                    c = c.split('|', 1)[1]
                cur.append(('td', inline(c)))
        elif cur:
            t, v = cur[-1]; cur[-1] = (t, v + ' ' + inline(ln))
    if cur: rows.append(cur)
    out = '<table>'
    if head: out += '<tr>' + ''.join(f'<{t}>{v}</{t}>' for t, v in head) + '</tr>'
    for r in rows:
        if r: out += '<tr>' + ''.join(f'<{t}>{v}</{t}>' for t, v in r) + '</tr>'
    return out + '</table>'

def blocks(text):
    """wikitext body → html (paragraphs, lists, tables, ==== subheads)"""
    lines = text.split('\n'); out = []; para = []; i = 0
    def flush():
        if para:
            t = inline(' '.join(para)).strip()
            if t: out.append(f'<p>{t}</p>')
            para.clear()
    while i < len(lines):
        ln = lines[i].rstrip()
        if ln.startswith('{|'):
            flush(); j = i
            while j < len(lines) and not lines[j].startswith('|}'): j += 1
            out.append(table(lines[i:j + 1])); i = j + 1; continue
        if re.match(r'^[*#]', ln):
            flush(); items = []
            while i < len(lines) and re.match(r'^[*#]', lines[i]):
                depth = len(re.match(r'^[*#]+', lines[i]).group(0))
                items.append((depth, inline(lines[i].lstrip('*#').strip()))); i += 1
            html_ = ''; level = 0
            for d, t in items:
                while level < d: html_ += '<ul>'; level += 1
                while level > d: html_ += '</li></ul>'; level -= 1
                if html_.endswith('</li>') or html_.endswith('</ul>') and not html_.endswith('<ul>'): pass
                html_ += f'<li>{t}'
                html_ += '</li>' if True else ''
            # simple close (nested lists flattened visually ok)
            while level > 0: html_ += '</ul>'; level -= 1
            out.append(html_.replace('</li><ul>', '<ul>')); continue
        m = re.match(r'^(={3,5})\s*(.*?)\s*\1\s*$', ln)
        if m: flush(); out.append(f'<h4>{inline(m.group(2))}</h4>'); i += 1; continue
        if not ln.strip() or ln.startswith('<gallery') or ln.startswith('</gallery') or ln.startswith('<tabber') or ln.startswith('</tabber') or ln.startswith('|-|') or re.match(r'^(File|Image):', ln):
            flush(); i += 1; continue
        if ln.startswith('{{') and ln.endswith('}}'): flush(); i += 1; continue
        para.append(ln); i += 1
    flush()
    return ''.join(out)

def bullets(text):
    return [inline(l.lstrip('*').strip()) for l in text.split('\n') if l.startswith('*') and not l.startswith('**')] or []

def bullets_nested(text):
    out = []
    for l in text.split('\n'):
        if l.startswith('**'):
            if out: out[-1] += ' ' + inline(l.lstrip('*').strip())
        elif l.startswith('*'):
            out.append(inline(l.lstrip('*').strip()))
    return [o for o in out if o]

def infobox(s):
    m = re.search(r'\{\{\s*Infobox[ _]EM[ _]map', s)
    if not m: return {}, s
    depth, i = 0, m.start()
    while i < len(s):
        if s.startswith('{{', i): depth += 1; i += 2; continue
        if s.startswith('}}', i):
            depth -= 1; i += 2
            if depth == 0: break
            continue
        i += 1
    box = s[m.end():i - 2]; rest = s[i:]
    box = re.sub(r'(?<=[^\n])\|(\s*[a-z_0-9]+\s*=)', r'\n|\1', box)
    fields = {}; cur = None
    for ln in box.split('\n'):
        fm = re.match(r'^\|\s*([a-z_0-9]+)\s*=\s*(.*)$', ln)
        if fm: cur = fm.group(1); fields[cur] = fm.group(2)
        elif cur: fields[cur] += '\n' + ln
    return fields, rest

TYPES = ['Controller', 'Luck', 'Racing', 'Survival', 'Team', 'Versus']
def slugify(t): return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')

games = []; files = set()
for title, p in pages.items():
    s = p['text']
    f, rest = infobox(s)
    gallery = re.findall(r'^(?:File|Image):([^|\n]+?)(?:\|(.*))?$', f.get('image1', ''), re.M | re.I)
    mtype = re.search(r'\{\{\s*(\w+) Minigame Type', f.get('minigame_type', ''))
    mtype = mtype.group(1) if mtype else next((t for t in TYPES if f'{t} Minigames' in p['cats']), None)
    sections = re.split(r'^==\s*([^=].*?)\s*==\s*$', rest, flags=re.M)
    lead = sections[0]; sec = {sections[k]: sections[k + 1] for k in range(1, len(sections) - 1, 2)}
    # maps from Appearance ===subsections===
    app = sec.get('Appearance', '')
    sub = re.split(r'^===\s*(.*?)\s*===\s*$', app, flags=re.M)
    creators_raw = inline(f.get('map_creator', '')).replace('<br>', '\n')
    creators = [c.strip() for c in creators_raw.split('\n') if c.strip()]
    maps = []
    names = [sub[k] for k in range(1, len(sub), 2)] or [ (gallery[0][1].strip() if gallery and gallery[0][1] else 'Original') ]
    bodies = [sub[k + 1] for k in range(1, len(sub) - 1, 2)] or [app]
    for name, body in zip(names, bodies):
        nm = inline(name)
        note = re.search(r'\(([^)]*)\)\s*$', nm)
        base = re.sub(r'\s*\([^)]*\)\s*$', '', nm)
        nm = base
        img = next((g[0].strip() for g in gallery if g[1] and re.sub(r'\s*\([^)]*\)\s*$', '', inline(g[1]).strip()).lower() == nm.lower()), None)
        cr = next((re.sub(r'\s*\(.*?\)\s*$', '', c) for c in creators if f'({nm})'.lower() in c.lower() or re.search(rf'\(.*\b{re.escape(nm)}\b.*\)', c, re.I)), None)
        maps.append({'name': nm, 'note': note.group(1) if note else None, 'image': img, 'description': blocks(body), 'creator': cr})
    # leftover gallery images not matched → attach by order
    unmatched = [g[0].strip() for g in gallery if g[0].strip() not in [m['image'] for m in maps]]
    for m in maps:
        if not m['image'] and unmatched: m['image'] = unmatched.pop(0)
    if len(maps) == 1 and not maps[0]['creator'] and creators:
        maps[0]['creator'] = re.sub(r'\s*\(.*?\)\s*$', '', creators[0])
    for m in maps:
        if m['image']: files.add(m['image'])
    song = re.search(r'\[(https?://\S+)\s+([^\]]+)\]', f.get('song_used', ''))
    status = 'removed' if ('Removed Minigames' in p['cats'] or '(Old)' in title) else 'seasonal' if 'Seasonal Minigames' in p['cats'] else 'event' if 'Event Minigames' in p['cats'] else 'current'
    lead_html = blocks(lead)
    games.append({
        'slug': slugify(title), 'name': title, 'type': mtype, 'status': status,
        'badge': 'Badge Minigames' in p['cats'],
        'summary': lead_html,
        'gameplay': blocks(sec.get('Gameplay', '')) + (blocks(sec['Controls']) if 'Controls' in sec else ''),
        'tips': bullets_nested(sec.get('Tips', '')),
        'trivia': bullets_nested(sec.get('Trivia', '')),
        'maps': maps,
        'scripter': inline(f.get('scripter', '')) or None,
        'largeServer': inline(f.get('large_server_playable', '')).replace('<br>', ' · ') or None,
        'song': {'title': inline(song.group(2)), 'url': song.group(1)} if song else None,
        'source': {'title': title, 'rev': p['rev'], 'url': 'https://typical-games.fandom.com/wiki/' + title.replace(' ', '_')}
    })
games.sort(key=lambda g: g['name'].lower())
json.dump({'games': games, 'files': sorted(files)}, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(games), 'games', sum(len(g['maps']) for g in games), 'maps', len(files), 'images')
import collections
print(collections.Counter(g['type'] for g in games), collections.Counter(g['status'] for g in games))
print('no image maps:', [(g['name'], m['name']) for g in games for m in g['maps'] if not m['image']][:10])
