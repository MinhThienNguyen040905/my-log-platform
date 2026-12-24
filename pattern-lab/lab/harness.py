"""Frozen synthetic grouping diagnostics, consolidated from historical scripts.

Import/help never calls models. Commands that write/replay results require --execute.
The controlled A-D prompts, samplers, labels and ranking are preserved.
"""
import argparse
import fnmatch
import json
from pathlib import Path
import re

def is_decision(path):
    return bool(re.fullmatch('decision-[A-D]-.+\\.json|choice-.+_\\d+\\.json', path.name))

def read_json(path):
    if is_decision(path) and (path.parent / 'decisions.json').exists():
        stored = json.loads((path.parent / 'decisions.json').read_text(encoding='utf-8'))
        if path.name in stored:
            return stored[path.name]
    return json.loads(path.read_text(encoding='utf-8'))

def data_exists(path):
    if is_decision(path) and (path.parent / 'decisions.json').exists():
        return path.name in json.loads((path.parent / 'decisions.json').read_text(encoding='utf-8')) or path.exists()
    return path.exists()

def decision_paths(folder, pattern):
    paths = {p.name: p for p in folder.glob(pattern)}
    if (folder / 'decisions.json').exists():
        for name in read_json(folder / 'decisions.json'):
            if fnmatch.fnmatchcase(name, pattern):
                paths[name] = folder / name
    return [paths[name] for name in sorted(paths)]

def save_json(path, value):
    if is_decision(path):
        name = path.name
        path = path.parent / 'decisions.json'
        stored = read_json(path) if path.exists() else {}
        stored[name] = value
        value = stored
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
    temporary.replace(path)

def write_markdown(path, text):
    """Update consolidated sections without recreating removed report fragments."""
    if path.name == 'original-retrieval-trace.md':
        path = path.with_name('trace.md')
        anchor = '<a id="source-original-retrieval-trace"></a>'
        current = path.read_text(encoding='utf-8') if path.exists() else ''
        section = anchor + '\n\n' + text.rstrip() + '\n'
        if anchor in current:
            before, after = current.split(anchor, 1)
            following = after.find('\n---\n\n<a id="source-')
            current = before + section + (after[following:] if following >= 0 else '')
        else:
            current = current.rstrip() + '\n\n---\n\n' + section
        path.write_text(current, encoding='utf-8')
    else:
        existing = path.read_text(encoding='utf-8') if path.exists() else ''
        marker = existing.find('\n---\n\n<a id="source-')
        path.write_text(text.rstrip() + '\n' + (existing[marker:] if marker >= 0 else ''), encoding='utf-8')

def validate():
    import hashlib
    import json
    from pathlib import Path
    ROOT = Path(__file__).resolve().parents[2]
    OUT = ROOT / 'artifacts/thinking-patterns/grouping-harness-ablation'
    fixture = read_json(OUT / 'fixture.json')
    claimed = fixture.pop('sha256')
    assert hashlib.sha256(json.dumps(fixture, ensure_ascii=False, sort_keys=True).encode()).hexdigest() == claimed
    assert len(fixture['cases']) == 6
    known = new = anchors = queries = 0
    for case in fixture['cases']:
        entries = {e['id']: e for e in read_json(ROOT / 'pattern-lab/data/entries' / f"{case['id']}.json")}
        group_ids = {g['id'] for g in case['groups']}
        assert len(group_ids) == 6
        notes = [n for g in case['groups'] for n in g['anchors']] + [q['note'] for q in case['queries']]
        for note in notes:
            assert note['entry_id'].startswith(case['id'] + '-')
            assert note['quote'].strip() in entries[note['entry_id']]['text']
            assert note['family'] == 'event'
        for q in case['queries']:
            assert q['expected'] == 'NEW' or q['expected'] in q['available_groups']
            available = [g for g in case['groups'] if g['id'] in q['available_groups']]
            assert all((n['date'] <= q['note']['date'] for g in available for n in g['anchors']))
            assert all((n['id'] != q['id'] for g in available for n in g['anchors']))
            known += q['expected'] != 'NEW'
            new += q['expected'] == 'NEW'
        anchors += sum((len(g['anchors']) for g in case['groups']))
        queries += len(case['queries'])
    assert (known, new, queries, anchors) == (24, 6, 30, 36)
    print(json.dumps({'fixture_hash_valid': True, 'source_quotes_exact': True, 'cross_user_mixing': False, 'future_anchors': False, 'query_used_as_own_anchor': False, 'reference_notes': anchors, 'queries': queries, 'known': known, 'new': new}))

def ablate():
    """Local-only controlled diagnostic; fixed fixtures, frozen labels, resumable calls."""
    import collections
    import datetime as dt
    import hashlib
    import json
    import os
    from pathlib import Path
    import sys
    import time
    import urllib.request
    import numpy as np
    ROOT = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(ROOT / 'pattern-lab'))
    os.environ['PATTERN_LAB_EMBEDDER'] = 'ollama:bge-m3'
    from lab import llm, grouping as G
    llm._client = None
    OUT = ROOT / 'artifacts/thinking-patterns/grouping-harness-ablation'
    PRIVATE = ROOT / 'backend/scratch/grouping-harness-ablation'
    PRIVATE.mkdir(parents=True, exist_ok=True)
    FIXTURE = read_json(OUT / 'fixture.json')
    MODEL = 'qwen3:4b'
    OPTIONS = {'temperature': 0, 'num_ctx': 8192, 'num_predict': 500, 'repeat_penalty': 1.15, 'repeat_last_n': 128}
    VARIANTS = [('A', False, False), ('B', True, False), ('C', False, True), ('D', True, True)]
    S = {'stage': 'starting', 'pid': os.getpid(), 'started': dt.datetime.now().isoformat(), 'fixture_sha256': FIXTURE['sha256'], 'paid_api_calls': 0}

    def dump(path, data):
        return save_json(path, data)

    def status(stage, **extra):
        S.update(stage=stage, updated=dt.datetime.now().isoformat(), **extra)
        dump(OUT / 'status.json', S)

    def vector_text(n, drop_stance):
        return f"{n['subject']}. {n['context']}" if drop_stance else G.vector_text(n)

    def unit(v):
        v = np.asarray(v, dtype=float)
        return v / np.linalg.norm(v)
    texts = list(dict.fromkeys((vector_text(n, drop) for case in FIXTURE['cases'] for n in [a for g in case['groups'] for a in g['anchors']] + [q['note'] for q in case['queries']] for drop in [False, True])))
    status('embedding', texts=len(texts), queries=30, planned_decisions=120)
    vectors = dict(zip(texts, [unit(v) for v in llm.embed(texts, 'ablation-embed')]))

    def rows_now():
        return [read_json(p) for p in sorted(decision_paths(OUT, 'decision-*.json'))]

    def report():
        rows = rows_now()
        summaries = {}
        for variant, quote, drop in VARIANTS:
            data = [r for r in rows if r['variant'] == variant]
            known = [r for r in data if r['expected'] != 'NEW']
            new = [r for r in data if r['expected'] == 'NEW']
            hit = [r for r in known if r['gold_in_top5']]
            summaries[variant] = {'completed': len(data), 'correct': sum((r['correct'] for r in data)), 'known_queries': len(known), 'retrieval_hits': len(hit), 'correct_given_retrieval_hit': sum((r['correct'] for r in hit)), 'missed_by_retrieval': sum((not r['gold_in_top5'] for r in known)), 'wrong_when_gold_retrieved': sum((not r['correct'] for r in hit)), 'new_queries': len(new), 'correct_new': sum((r['correct'] for r in new)), 'invalid_format_or_choice': sum((not r['valid'] for r in data)), 'embedding_top1_correct': sum(((r['ranked'][0]['id'] if r['ranked'] else 'NEW') == r['expected'] for r in data)), 'local_calls_new': sum((not r['cache_hit'] for r in data)), 'paid_api_calls': 0}
        dump(OUT / 'summary.json', {'complete': len(rows) == 120, 'summaries': summaries, 'fixture_sha256': FIXTURE['sha256']})
        lines = ['# Thử harness gom nhóm — 30 quyết định có đáp án', '', f'Cập nhật {dt.datetime.now().isoformat()}. Hoàn thành {len(rows)}/120 quyết định.', '', 'Đây là bộ chẩn đoán trên 6 nhân vật synthetic đã xem lỗi, do agent gán nhãn và đối chiếu bài gốc; chưa được người khác duyệt. 30 truy vấn: 24 phải vào nhóm cũ, 6 phải NEW. Nhãn được khóa bằng hash trước khi gọi model.', '', 'Các nhóm tham chiếu được dựng sạch từ ghi chú có thật, cố định trong cả bốn nhánh. Không có vòng dự đoán cập nhật nhóm; đây chưa phải chạy lại pipeline pattern hay đo khả năng sửa nhóm đã bị trộn.', '', '| Nhánh | Thay đổi | Đúng | Nhóm đúng trong top 5 | Chọn đúng khi đã có nhóm đúng | NEW đúng | Sai format/lựa chọn |', '|---|---|---:|---:|---:|---:|---:|']
        labels = {'A': 'Chủ đề + context + stance; không câu gốc', 'B': 'A + câu gốc ở truy vấn và ví dụ nhóm', 'C': 'A bỏ riêng trường stance khỏi embedding', 'D': 'Kết hợp B và C'}
        for name, _, _ in VARIANTS:
            s = summaries[name]
            lines.append(f"| {name} | {labels[name]} | {s['correct']}/{s['completed']} | {s['retrieval_hits']}/{s['known_queries']} | {s['correct_given_retrieval_hit']}/{s['retrieval_hits']} | {s['correct_new']}/{s['new_queries']} | {s['invalid_format_or_choice']} |")
        lines += ['', '## Giới hạn và cách so sánh', '', '- A là mốc trong cùng fixture nhỏ, không phải phép tái hiện trực tiếp điểm 2/7 của lượt 339 bài.', '- C chỉ bỏ trường stance được ghép vào embedding. Context Qwen vẫn có thể chứa từ cảm xúc; không tuyên bố đã loại sạch cảm xúc.', '- B thêm câu gốc cho cả ghi chú mới và ví dụ của nhóm; không thêm lý do lựa chọn, không đổi model, ngưỡng hoặc luật pattern.', '- Câu trích chỉ dùng cho Qwen quyết định, không dùng làm vector, để không trộn hai thay đổi.', '- Không đổi ngưỡng sau khi xem đáp án. Kết quả trên bộ lỗi đã biết không phải chất lượng trên holdout.', '- Sai format hoặc lựa chọn không hợp lệ được tính sai, không âm thầm đổi thành NEW.', '- Các mốc nhóm không được lấy từ ngày tương lai so với truy vấn. Cùng ngày, khác câu được phép theo giả định nhóm đã có ở snapshot.', '- Phí token API: 0, chỉ gọi localhost Ollama; chưa tính hạ tầng.', '', 'Đáp án và lý do: [labels.md](labels.md). Chi tiết ứng viên, điểm, lựa chọn và lỗi: [trace.md](trace.md).']
        write_markdown(OUT / 'report.md', '\n'.join(lines) + '\n')
        traces = ['# Trace quyết định gom nhóm', '']
        for r in rows:
            traces += [f"## {r['variant']} — {r['case']} — {r['query_id']}", f"- Chủ đề: {r['subject']}", f"- Đáp án: {r['expected']}; chọn: {r['choice']}; đúng: {r['correct']}", f"- Nhóm đúng trong top 5: {r['gold_in_top5']}; nhóm đúng xếp hạng: {r['gold_rank']}", f"- Hợp lệ: {r['valid']}; lỗi: {r['error_category']}", '- Ứng viên: ' + '; '.join((f"{g['id']} {g['name']} ({g['score']:.4f})" for g in r['ranked'][:5])), '']
        write_markdown(OUT / 'trace.md', '\n'.join(traces) + '\n')
    report()
    for variant, with_quote, drop_stance in VARIANTS:
        for case in FIXTURE['cases']:
            for q in case['queries']:
                dest = OUT / f"decision-{variant}-{q['id'].replace('#', '_')}.json"
                if data_exists(dest):
                    continue
                note = q['note']
                available = [g for g in case['groups'] if g['id'] in q['available_groups']]
                v = vectors[vector_text(note, drop_stance)]
                ranked = sorted([{'id': g['id'], 'name': g['name'], 'score': float(unit(np.mean([vectors[vector_text(a, drop_stance)] for a in g['anchors']], axis=0)) @ v)} for g in available], key=lambda g: (-g['score'], g['id']))
                candidates = ranked[:5]
                ids = [g['id'] for g in candidates]
                gold_rank = next((i + 1 for i, g in enumerate(ranked) if g['id'] == q['expected']), None)
                listing = []
                for cand in candidates:
                    g = next((g for g in available if g['id'] == cand['id']))
                    samples = '; '.join((f"{a['subject']} {a['date'][5:]}" + (f" — dẫn chứng: {a['quote']}" if with_quote else '') for a in g['anchors']))
                    listing.append(f'''{g['id']} "{g['name']}" ({len(g['anchors'])} ghi chú; mẫu: {samples})''')
                note_text = G.note_line(0, note) + (f" — dẫn chứng: {note['quote']}" if with_quote else '')
                user = 'Loại ghi chú: chuyện/sự kiện\n\nNhóm đã có:\n' + '\n'.join(listing) + '\n\nGhi chú mới:\n' + note_text + ' — ứng viên: ' + ', '.join(ids)
                system = G.SYSTEM.format(extra=G.SHORTLIST_RULE)
                schema = {'type': 'object', 'required': ['assign'], 'properties': {'assign': {'type': 'array', 'minItems': 1, 'maxItems': 1, 'items': {'type': 'object', 'required': ['note', 'group'], 'properties': {'note': {'type': 'integer'}, 'group': {'type': 'string'}}}}}}
                key = hashlib.sha256(json.dumps([MODEL, OPTIONS, schema, system, user], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
                cached_path = PRIVATE / f'{key}.json'
                status('classifying', variant=variant, case=case['id'], query=q['id'], completed=len(rows_now()), planned_decisions=120)
                started = time.monotonic()
                cached = data_exists(cached_path)
                try:
                    if cached:
                        result = read_json(cached_path)
                    else:
                        body = {'model': MODEL, 'stream': False, 'think': False, 'format': schema, 'options': OPTIONS, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}]}
                        request = urllib.request.Request('http://localhost:11434/api/chat', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
                        with urllib.request.urlopen(request, timeout=180) as response:
                            raw = json.load(response)
                        if raw.get('done_reason') == 'length':
                            raise RuntimeError('Token limit reached')
                        result = {'answer': json.loads(raw['message']['content']), 'input_tokens': raw.get('prompt_eval_count', 0), 'output_tokens': raw.get('eval_count', 0)}
                        dump(cached_path, result)
                    answer = result['answer'].get('assign', [])
                    valid = isinstance(answer, list) and len(answer) == 1 and isinstance(answer[0], dict) and (answer[0].get('note') == 0)
                    choice = answer[0].get('group', '') if valid else ''
                    is_new = isinstance(choice, str) and choice.startswith('new:') and bool(choice[4:].strip())
                    valid = valid and (choice in ids or is_new)
                    normalized = 'NEW' if is_new else choice
                    hit = q['expected'] in ids
                    error = 'none' if valid and normalized == q['expected'] else 'invalid-output' if not valid else 'retrieval-miss' if q['expected'] != 'NEW' and (not hit) else 'forced-merge-new-story' if q['expected'] == 'NEW' else 'fragment-existing-story' if normalized == 'NEW' else 'wrong-group-gold-was-retrieved'
                    row = {'variant': variant, 'case': case['id'], 'query_id': q['id'], 'subject': note['subject'], 'expected': q['expected'], 'choice': normalized, 'valid': valid, 'correct': valid and normalized == q['expected'], 'gold_in_top5': hit, 'gold_rank': gold_rank, 'ranked': ranked, 'error_category': error, 'seconds': round(time.monotonic() - started, 3), 'cache_hit': cached, 'input_tokens': result['input_tokens'], 'output_tokens': result['output_tokens'], 'fixture_sha256': FIXTURE['sha256']}
                    dump(dest, row)
                    print(json.dumps({k: row[k] for k in ['variant', 'case', 'query_id', 'choice', 'expected', 'correct', 'error_category', 'seconds']}), flush=True)
                    report()
                except Exception as error:
                    status('blocked', error=type(error).__name__, variant=variant, query=q['id'])
                    report()
                    raise
    status('complete', completed=120)
    report()

def choose():
    """Exploratory follow-up: choose an existing ID or NEW; never generate group names.

    Run only after the frozen A-D comparison is complete. Same fixture/ranking as A.
    This changes prompt + output protocol together; it is NOT a fifth isolated ablation.
    """
    import datetime as dt
    import hashlib
    import json
    from pathlib import Path
    import time
    import urllib.request
    ROOT = Path(__file__).resolve().parents[2]
    OUT = ROOT / 'artifacts/thinking-patterns/grouping-harness-ablation'
    PRIVATE = ROOT / 'backend/scratch/grouping-harness-choice'
    PRIVATE.mkdir(parents=True, exist_ok=True)
    fixture = read_json(OUT / 'fixture.json')
    summary = read_json(OUT / 'summary.json')
    assert summary['complete'], 'Finish A-D before this exploratory follow-up'
    OPTIONS = {'temperature': 0, 'num_ctx': 8192, 'num_predict': 500, 'repeat_penalty': 1.15, 'repeat_last_n': 128}
    SYSTEM = 'Bạn xếp MỘT ghi chú nhật ký vào nhóm chuyện đã có.\nChọn mã nhóm nếu ghi chú tiếp tục cùng hoạt động, cùng người/sự việc, hoặc là một bước của cùng kế hoạch.\nCùng chuyện có thể khác cách viết và khác cảm xúc. Không cần tên chủ đề trùng hoàn toàn.\nKhông gộp chỉ vì cùng cảm xúc, cùng nơi chốn hoặc cùng từ chung chung.\nNếu không nhóm nào phù hợp, chọn NEW. Nếu đã có nhóm phù hợp, dùng mã nhóm đó, không tạo tên mới.\nTrả JSON {"group":"mã nhóm hoặc NEW"}.'
    dump = save_json
    protocol = {'model': 'qwen3:4b', 'options': OPTIONS, 'system': SYSTEM, 'fixture_sha256': fixture['sha256'], 'ranking': 'Exactly reuses A top5', 'quotes': False, 'status': 'Exploratory, designed after observing A/B and early C, executed after A-D; same development set, not a holdout.'}
    dump(OUT / 'choice-protocol.json', protocol)
    rows = []

    def report():
        known = [r for r in rows if r['expected'] != 'NEW']
        new = [r for r in rows if r['expected'] == 'NEW']
        totals = {'completed': len(rows), 'correct': sum((r['correct'] for r in rows)), 'known_correct': sum((r['correct'] for r in known)), 'known_queries': len(known), 'new_correct': sum((r['correct'] for r in new)), 'new_queries': len(new), 'paid_api_calls': 0, 'exploratory': True, 'fixture_sha256': fixture['sha256']}
        dump(OUT / 'choice-summary.json', totals)
    for case in fixture['cases']:
        for q in case['queries']:
            path = OUT / f"choice-{q['id'].replace('#', '_')}.json"
            if data_exists(path):
                rows.append(read_json(path))
                continue
            baseline = read_json(OUT / f"decision-A-{q['id'].replace('#', '_')}.json")
            candidates = baseline['ranked'][:5]
            groups = {g['id']: g for g in case['groups']}
            listing = []
            for c in candidates:
                g = groups[c['id']]
                samples = '; '.join((f"{a['subject']} ({a['date']})" for a in g['anchors']))
                listing.append(f"{g['id']}: {g['name']}; mẫu: {samples}")
            n = q['note']
            user = 'Các nhóm đã có:\n' + '\n'.join(listing) + f"\n\nGhi chú mới: {n['subject']}\nNgày: {n['date']}\nNgữ cảnh: {n['context']}"
            allowed = [c['id'] for c in candidates] + ['NEW']
            schema = {'type': 'object', 'required': ['group'], 'properties': {'group': {'type': 'string', 'enum': allowed}}}
            key = hashlib.sha256(json.dumps(['qwen3:4b', OPTIONS, SYSTEM, user, schema], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
            cache = PRIVATE / f'{key}.json'
            start = time.monotonic()
            cached = data_exists(cache)
            dump(OUT / 'choice-status.json', {'stage': 'running', 'case': case['id'], 'query': q['id'], 'completed': len(rows), 'paid_api_calls': 0, 'updated': dt.datetime.now().isoformat()})
            if cached:
                result = read_json(cache)
            else:
                body = {'model': 'qwen3:4b', 'stream': False, 'think': False, 'format': schema, 'options': OPTIONS, 'messages': [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': user}]}
                req = urllib.request.Request('http://localhost:11434/api/chat', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
                with urllib.request.urlopen(req, timeout=180) as response:
                    raw = json.load(response)
                if raw.get('done_reason') == 'length':
                    raise RuntimeError('Token limit')
                result = {'answer': json.loads(raw['message']['content']), 'input_tokens': raw.get('prompt_eval_count', 0), 'output_tokens': raw.get('eval_count', 0)}
                dump(cache, result)
            choice = result['answer'].get('group')
            row = {'case': case['id'], 'query_id': q['id'], 'expected': q['expected'], 'choice': choice, 'correct': choice == q['expected'], 'valid': choice in allowed, 'ranked': baseline['ranked'], 'gold_in_top5': baseline['gold_in_top5'], 'seconds': round(time.monotonic() - start, 3), 'cache_hit': cached, 'input_tokens': result['input_tokens'], 'output_tokens': result['output_tokens']}
            dump(path, row)
            rows.append(row)
            report()
            print(json.dumps({k: row[k] for k in ['case', 'query_id', 'expected', 'choice', 'correct', 'seconds']}), flush=True)
    report()
    dump(OUT / 'choice-status.json', {'stage': 'complete', 'completed': 30, 'paid_api_calls': 0, 'updated': dt.datetime.now().isoformat()})

def stability(sample='mai-057#2', profile='full'):
    """Fresh paired calls: one synthetic query, three candidate orders, three repeats."""
    import collections
    import argparse
    from concurrent.futures import ThreadPoolExecutor
    import datetime as dt
    import hashlib
    import json
    from pathlib import Path
    import threading
    import time
    import urllib.request
    from openai import OpenAI
    ROOT = Path(__file__).resolve().parents[2]
    BASE = ROOT / 'artifacts/thinking-patterns/grouping-harness-ablation'
    fixture = read_json(BASE / 'fixture.json')
    from types import SimpleNamespace
    args = SimpleNamespace(sample=sample, profile=profile)
    cid = args.sample.split('-')[0]
    case = next((c for c in fixture['cases'] if c['id'] == cid))
    query = next((q for q in case['queries'] if q['id'] == args.sample))
    expected = query['expected']
    baseline = read_json(BASE / f"decision-A-{args.sample.replace('#', '_')}.json")
    protocol = read_json(BASE / 'choice-protocol.json')
    SYSTEM = protocol['system']
    original_order = [g['id'] for g in baseline['ranked'][:5]]
    others = [gid for gid in original_order if gid != expected]
    orders = {'first': [expected, *others], 'middle': [*others[:2], expected, *others[2:]], 'last': [*reversed(others), expected]}
    assert all((set(v) == set((g['id'] for g in baseline['ranked'][:5])) for v in orders.values()))
    assert expected in original_order
    cfg = {}
    for line in (ROOT / 'classifier-data/.env').read_text(encoding='utf-8').splitlines():
        if '=' in line and (not line.lstrip().startswith('#')):
            k, v = line.split('=', 1)
            cfg[k.strip()] = v.strip().strip('"').strip("'")
    client = OpenAI(api_key=cfg['GATE_API_KEY'], base_url=cfg['GATE_ENDPOINT'].rstrip('/').rsplit('/chat/completions', 1)[0], timeout=60, max_retries=0)
    run_id = 'current'
    PARENT = ROOT / 'artifacts/thinking-patterns/single-sample-stability'
    OUT = PARENT / run_id
    OUT.mkdir(parents=True, exist_ok=True)
    lock = threading.Lock()
    records = []
    legacy = args.profile == 'legacy'
    max_output = 500 if legacy else 128
    repeat_penalty = 1.15 if legacy else 1.0
    settings = {'temperature': 0, 'max_output_tokens': max_output, 'local_think': False, 'local_repeat_penalty': repeat_penalty, 'profile': args.profile, 'format': 'Enum schema requested for both providers, matching prior Qwen run' if legacy else 'JSON object for both; no enum-constrained decoding. Same allowed-ID validation after response.', 'cache': 'No application cache; 9 fresh requests per model. Provider prompt cache recorded if reported.'}

    def dump(path, obj):
        return save_json(path, obj)

    def make_user(order):
        groups = {g['id']: g for g in case['groups']}
        listing = []
        for gid in order:
            g = groups[gid]
            samples = '; '.join((f"{a['subject']} ({a['date']})" + (f"; ngữ cảnh: {a['context']}; dẫn chứng: {a['quote']}" if not legacy else '') for a in g['anchors']))
            listing.append(f"{gid}: {g['name']}; mẫu: {samples}")
        n = query['note']
        text = 'Các nhóm đã có:\n' + '\n'.join(listing) + f"\n\nGhi chú mới: {n['subject']}\nNgày: {n['date']}\nNgữ cảnh: {n['context']}"
        return text if legacy else text + f"\nDẫn chứng: {n['quote']}\nMã được phép: " + ', '.join(order + ['NEW'])
    users = {name: make_user(order) for name, order in orders.items()}
    fingerprints = {name: hashlib.sha256((SYSTEM + '\n' + user).encode()).hexdigest() for name, user in users.items()}
    manifest = {'run_id': run_id, 'sample': query, 'reference_groups': case['groups'], 'expected': expected, 'orders': orders, 'prompt_hashes': fingerprints, 'system_source': 'grouping-harness-ablation/choice-protocol.json', 'models': {'qwen': 'qwen3:4b', 'gateway': cfg['GATE_MODEL']}, 'settings': settings, 'scope': 'Single previously inspected synthetic sample, not overall model accuracy. Group assignment only; reader and emotion models are not called.'}
    if legacy:
        schema = {'type': 'object', 'required': ['group'], 'properties': {'group': {'type': 'string', 'enum': orders['first'] + ['NEW']}}}
        opts = {'temperature': 0, 'num_ctx': 8192, 'num_predict': 500, 'repeat_penalty': 1.15, 'repeat_last_n': 128}
        key = hashlib.sha256(json.dumps(['qwen3:4b', opts, SYSTEM, users['first'], schema], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        prior_path = ROOT / 'backend/scratch/grouping-harness-choice' / f'{key}.json'
        assert data_exists(prior_path), 'Legacy first-order prompt/options/schema do not match the prior failed run'
        prior = read_json(prior_path)
        manifest.update(legacy_cache_key_match=True, historical_choice=prior['answer']['group'], historical_choice_used_as_response=False)
    dump(OUT / 'manifest.json', manifest)
    dump(PARENT / 'latest.json', {'run_id': run_id, 'report': str((OUT / 'report.md').relative_to(ROOT))})

    def report():
        summaries = {}
        for arm in ['qwen', 'gateway']:
            data = [r for r in records if r['arm'] == arm]
            ok = [r for r in data if r['request_ok']]
            counts = collections.Counter((r['choice'] for r in ok if r['valid']))
            by_order = {}
            for order in orders:
                subset = [r for r in data if r['order'] == order]
                choices = [r['choice'] if r['valid'] else 'ERROR' for r in sorted(subset, key=lambda r: r['repeat'])]
                by_order[order] = {'choices': choices, 'stable_so_far': bool(choices) and all((r['valid'] for r in subset)) and (len(set(choices)) == 1), 'correct': sum((r['correct'] for r in subset))}
            summaries[arm] = {'completed': len(data), 'requests_ok': len(ok), 'valid': sum((r['valid'] for r in data)), 'correct': sum((r['correct'] for r in data)), 'choice_counts': dict(counts), 'by_order': by_order, 'mean_seconds': round(sum((r['seconds'] for r in data)) / len(data), 3) if data else None, 'input_tokens': sum((r.get('input_tokens', 0) for r in ok)), 'output_tokens': sum((r.get('output_tokens', 0) for r in ok)), 'reported_cached_input_tokens': sum((r.get('cached_input_tokens', 0) for r in ok)), 'paid_api_requests': len(data) if arm == 'gateway' else 0}
        complete = len(records) == 18
        dump(OUT / 'results.json', {'complete': complete, 'summaries': summaries, 'calls': records})
        expected_name = next((g['name'] for g in case['groups'] if g['id'] == expected))
        lines = [f"# So độ ổn định và chất lượng — {query['id']}", '', f"Trạng thái: {len(records)}/18 lượt, {('hoàn thành' if complete else 'đang chạy')}.", '', f"- Chủ đề: {query['note']['subject']}", f"- Ngữ cảnh: {query['note']['context']}", f"- Dẫn chứng từ nguồn (không nhất thiết được đưa vào prompt): {query['note']['quote']}", f'- Đáp án đã khóa trước: **{expected} — {expected_name}**.', '', 'Cùng một prompt và dữ liệu cho cả hai model; chỉ thay thứ tự 5 ứng viên để đặt nhóm đúng ở đầu, giữa, cuối. Mỗi thứ tự lặp 3 lần, nhiệt độ 0, không cache ứng dụng.', 'Giữ nguyên prompt, sampler và schema Qwen của lần sai trước; đã khớp hash cache cũ, nhưng mọi phản hồi lần này được gọi mới. Không thêm câu gốc hoặc context của mốc nhóm. Cả hai provider được yêu cầu enum schema.' if legacy else 'Có context và câu gốc ở cả hai phía; JSON object, không ép enum riêng cho Qwen.', '', '| Chỉ số | Qwen3:4b local | GPT gateway |', '|---|---:|---:|']
        for title, key in [('Lượt hoàn thành', 'completed'), ('Request thành công', 'requests_ok'), ('Đúng format và mã được phép', 'valid'), ('Chọn đúng nhóm', 'correct')]:
            lines.append(f"| {title} | {summaries['qwen'][key]}/9 | {summaries['gateway'][key]}/9 |")
        lines.append(f"| Độ trễ trung bình (giây/lượt) | {summaries['qwen']['mean_seconds']} | {summaries['gateway']['mean_seconds']} |")
        lines += ['', '| Vị trí nhóm đúng | Qwen — 3 lần | GPT gateway — 3 lần |', '|---|---|---|']
        for order, title in [('first', 'Đầu'), ('middle', 'Giữa'), ('last', 'Cuối')]:
            lines.append(f"| {title} | {', '.join(summaries['qwen']['by_order'][order]['choices'])} | {', '.join(summaries['gateway']['by_order'][order]['choices'])} |")
        lines += ['', '## Token', '', f"- Gateway: {summaries['gateway']['input_tokens']} token vào, {summaries['gateway']['output_tokens']} token ra. Số cached input mặc định không đủ để xác nhận provider có giảm giá cache hay không.", '- Token local được tách riêng trong results.json. Không quy đổi thành hóa đơn hoặc giá USD chưa được kiểm chứng.', '', '## Giới hạn', '', '- Ổn định không đồng nghĩa đúng: trả NEW ở cả 9 lần vẫn là sai cả 9.', '- Một mẫu đã xem trước không đủ để suy ra độ chính xác tổng thể hoặc tính ổn định dài hạn.', '- Đây chỉ là thử việc chọn nhóm, không đánh giá khả năng đọc cả bài, model cảm xúc hay toàn bộ pattern.', '- temperature=0 và giới hạn đầu ra được yêu cầu, nhưng hai hệ suy luận khác nhau; không giả định có thể đồng nhất mọi tham số decoder.', '- Lỗi request/JSON được ghi nhận là lỗi, không thử lại hoặc tự chuyển thành NEW.', '', 'Log cấu trúc từng lượt: results.json. Manifest và hash prompt: manifest.json. Không lưu khóa hoặc raw provider response.']
        write_markdown(OUT / 'report.md', '\n'.join(lines) + '\n')

    def worker(arm):
        for repeat in range(1, 4):
            for order in ['first', 'middle', 'last']:
                started = time.monotonic()
                row = {'arm': arm, 'model': manifest['models'][arm], 'order': order, 'repeat': repeat, 'prompt_sha256': fingerprints[order], 'request_ok': False, 'valid': False, 'correct': False, 'choice': None, 'application_cache_hit': False}
                try:
                    messages = [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': users[order]}]
                    if arm == 'gateway':
                        response_format = {'type': 'json_schema', 'json_schema': {'name': 'group_choice', 'strict': False, 'schema': {'type': 'object', 'required': ['group'], 'properties': {'group': {'type': 'string', 'enum': orders[order] + ['NEW']}}}}} if legacy else {'type': 'json_object'}
                        response = client.chat.completions.create(model=cfg['GATE_MODEL'], messages=messages, response_format=response_format, temperature=0, max_tokens=max_output)
                        payload = response.choices[0].message.content
                        usage = response.usage
                        row.update(input_tokens=usage.prompt_tokens if usage else 0, output_tokens=usage.completion_tokens if usage else 0, usage_reported=usage is not None, response_model=response.model, provider_cache_usage_reported=bool(usage and usage.prompt_tokens_details and (getattr(usage.prompt_tokens_details, 'cached_tokens', None) is not None)), cached_input_tokens=getattr(usage.prompt_tokens_details, 'cached_tokens', 0) or 0 if usage and usage.prompt_tokens_details else 0, finish_reason=response.choices[0].finish_reason)
                    else:
                        local_format = {'type': 'object', 'required': ['group'], 'properties': {'group': {'type': 'string', 'enum': orders[order] + ['NEW']}}} if legacy else 'json'
                        options = {'temperature': 0, 'num_ctx': 8192, 'num_predict': max_output, 'repeat_penalty': repeat_penalty}
                        if legacy:
                            options['repeat_last_n'] = 128
                        body = {'model': 'qwen3:4b', 'stream': False, 'think': False, 'format': local_format, 'options': options, 'messages': messages}
                        request = urllib.request.Request('http://localhost:11434/api/chat', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST')
                        with urllib.request.urlopen(request, timeout=60) as response:
                            response = json.load(response)
                        payload = response['message']['content']
                        row.update(input_tokens=response.get('prompt_eval_count', 0), output_tokens=response.get('eval_count', 0), usage_reported=True, response_model=response.get('model'), finish_reason=response.get('done_reason'))
                    row['request_ok'] = True
                    parsed = json.loads(payload)
                    choice = parsed.get('group') if isinstance(parsed, dict) else None
                    valid = isinstance(parsed, dict) and set(parsed) == {'group'} and (choice in orders[order] + ['NEW'])
                    row.update(choice=choice if isinstance(choice, str) and len(choice) < 100 else None, valid=valid, correct=valid and choice == expected)
                except Exception as error:
                    row.update(error=type(error).__name__, http_status=getattr(error, 'status_code', getattr(error, 'code', None)))
                row['seconds'] = round(time.monotonic() - started, 3)
                with lock:
                    records.append(row)
                    report()
                    print(json.dumps({k: row.get(k) for k in ['arm', 'order', 'repeat', 'choice', 'valid', 'correct', 'seconds', 'error', 'http_status']}, ensure_ascii=False), flush=True)
    with lock:
        report()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(worker, arm) for arm in ['qwen', 'gateway']]
        for future in futures:
            future.result()
    print(json.dumps({'complete': True, 'report': str(OUT / 'report.md')}, ensure_ascii=False), flush=True)

def audit():
    """Read-only offline audit of synthetic checkpoints, prompts, and evaluator."""
    import collections
    import hashlib
    import json
    import math
    from pathlib import Path
    import sys
    ROOT = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(ROOT / 'pattern-lab'))
    from lab import extract as E, llm, patterns as P
    from lab.cases import load_cases
    from lab.evaluate import _overlap
    llm._client = None
    BASE = ROOT / 'artifacts/thinking-patterns'
    ABL = BASE / 'grouping-harness-ablation'
    OUT = BASE / 'grouping-deep-audit'
    OUT.mkdir(parents=True, exist_ok=True)
    out = {'new_model_calls': 0, 'input_counts': {}, 'reader_checks': {}, 'counterexamples': {}, 'candidate_order_effects': [], 'cache_provenance': {}}
    all_notes = []
    for cid in ['minh', 'linh', 'khoa', 'mai', 'trang', 'lananh']:
        entries = read_json(llm.DATA / 'entries' / f'{cid}.json')
        raw = read_json(ROOT / 'backend/scratch/pattern-model-comparison-17' / f'local-{cid}.json')['raw']
        notes, dropped = E.valid_notes(entries, [raw[e['id']] for e in entries])
        all_notes.extend(notes)
        by_entry = collections.defaultdict(list)
        for n in notes:
            by_entry[n['entry_id']].append(n)
        same_quote = []
        for eid, items in by_entry.items():
            duplicates = {q: k for q, k in collections.Counter((n['quote'] for n in items)).items() if k > 1}
            if duplicates:
                same_quote.append({'entry': eid, 'duplicated_quote_count': len(duplicates), 'subjects': [n['subject'] for n in items if n['quote'] in duplicates]})
        long_quotes = [{'id': n['id'], 'length': len(n['quote']), 'subject': n['subject']} for n in notes if len(n['quote']) > 160]
        short_quotes = [{'id': n['id'], 'length': len(n['quote'])} for n in notes if len(n['quote']) < 8]
        invalid_numbers = [n['id'] for n in notes if not math.isfinite(n['valence']) or not -1 <= n['valence'] <= 1 or (not math.isfinite(float(n['confidence']))) or (not 0 <= float(n['confidence']) <= 1)]
        out['input_counts'][cid] = {'entries': len(entries), 'notes': len(notes), 'dropped': dropped}
        out['reader_checks'][cid] = {'accepted_quotes_over_160': long_quotes, 'accepted_quotes_under_8': short_quotes, 'invalid_numbers_observed': invalid_numbers, 'entries_with_duplicate_quotes': same_quote}
        info = read_json(llm.DATA / 'entry_info' / f'{cid}-{E._version(E.ENTRY_SYSTEM, None)}.json')
        counts = collections.Counter()
        for e in entries:
            user = f"Ngày {e['date']}. Tiêu đề: {e['title']}\n\n{e['text']}"
            key = hashlib.sha256(f'gpt-6.1-terra\n{E.ENTRY_SYSTEM}\n{user}'.encode()).hexdigest()
            row = llm._cache.get(key)
            if row is None:
                counts['no_matching_gpt_prompt_cache'] += 1
            else:
                v = row['value']
                actual = info[e['id']]
                expected = {'date': e['date'], 'valence': E.num(v.get('valence')), 'feelings': [f for f in v.get('feelings') or [] if isinstance(f, str)][:3], 'people': [p for p in v.get('people') or [] if isinstance(p, str) and p.strip()]}
                counts['verified_matches' if expected == actual else 'cached_value_mismatch'] += 1
        out['cache_provenance'][cid] = dict(counts)
    notes_by_id = {n['id']: n for n in all_notes}
    out['reader_examples'] = [{k: notes_by_id[nid][k] for k in ['id', 'subject', 'context', 'quote', 'confidence', 'kind', 'valence']} for nid in ['minh-039#4', 'linh-000#0', 'linh-049#4']]
    for path in sorted(decision_paths(ABL, 'decision-A-*.json')):
        a = read_json(path)
        c = read_json(ABL / path.name.replace('decision-A-', 'decision-C-'))
        aset = [g['id'] for g in a['ranked'][:5]]
        cset = [g['id'] for g in c['ranked'][:5]]
        if set(aset) == set(cset) and aset != cset and (a['choice'] != c['choice']):
            out['candidate_order_effects'].append({'query': a['query_id'], 'same_candidate_set': True, 'A_order': aset, 'C_order': cset, 'A_choice': a['choice'], 'C_choice': c['choice'], 'expected': a['expected']})
    expected = next((c for c in load_cases(['minh'])[0]['expect']['cards'] if c['id'] == 've-que'))
    fake_card = {'type': 'TRENDING', 'name': 'Chủ đề không liên quan: sửa bàn phím', 'notes': [{'date': date} for date in expected['evidence'][:2]]}
    out['counterexamples']['unrelated_topic_passes_date_overlap'] = {'overlap_score': _overlap(fake_card, expected), 'matching_cutoff': 2, 'fake_name': fake_card['name'], 'dates': expected['evidence'][:2]}
    toy_entry = {'id': 'synthetic-audit', 'date': '2026-12-01', 'text': 'Hôm nay tôi đọc sách.'}
    toy_note = {'quote': 'Hôm nay tôi đọc sách.', 'subject': 'đọc sách', 'kind': 'TOPIC', 'confidence': 2, 'valence': 9}
    accepted, _ = E.valid_notes([toy_entry], [{'entry_id': toy_entry['id'], 'date': toy_entry['date'], 'notes': [toy_note]}])
    out['counterexamples']['out_of_range_numeric_fields_accepted'] = bool(accepted)
    out['counterexamples']['minimal_note_missing_context_stance_accepted'] = bool(accepted and accepted[0]['context'] == '' and (accepted[0]['stance'] == '—'))
    cid = 'mai'
    saved = read_json(BASE / 'qwen-grouping-six' / f'{cid}.json')['outcome']['grouping']
    mai = [n for n in all_notes if n['entry_id'].startswith('mai-')]
    others = [n for n in mai if n['family'] == 'event' and saved['assign'].get(n['id']) != 'E2']
    per = P.per_entry(others)
    out['emotion_aggregation'] = {'case': 'mai', 'group': 'E2', 'background_per_note_negative': sum((n['valence'] < P.NEG for n in others)) / len(others), 'background_per_entry_mean_negative': sum((v < P.NEG for d, v in per.values())) / len(per), 'background_notes': len(others), 'background_entries': len(per)}
    totals = {'accepted_notes': len(all_notes), 'long_quotes': sum((len(v['accepted_quotes_over_160']) for v in out['reader_checks'].values())), 'short_quotes': sum((len(v['accepted_quotes_under_8']) for v in out['reader_checks'].values())), 'invalid_numeric_observed': sum((len(v['invalid_numbers_observed']) for v in out['reader_checks'].values())), 'entries_with_duplicate_quotes': sum((len(v['entries_with_duplicate_quotes']) for v in out['reader_checks'].values())), 'choice_flips_with_same_candidate_set': len(out['candidate_order_effects'])}
    out['totals'] = totals
    out['original_grouping_stats'] = {cid: read_json(BASE / 'qwen-grouping-six' / f'{cid}.json')['stats'] for cid in ['minh', 'linh', 'khoa', 'mai', 'trang', 'lananh']}
    (OUT / 'audit.json').write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'totals': totals, 'cache_provenance': out['cache_provenance'], 'counterexamples': out['counterexamples'], 'order_effects': out['candidate_order_effects'], 'emotion_aggregation': out['emotion_aggregation'], 'reader_examples': out['reader_examples'], 'grouping_stats': out['original_grouping_stats'], 'long_quotes': {cid: v['accepted_quotes_over_160'] for cid, v in out['reader_checks'].items() if v['accepted_quotes_over_160']}}, ensure_ascii=False))

def replay():
    """Recover original top-5 decisions from cache only; refuses every new model call."""
    import hashlib
    import json
    import os
    from pathlib import Path
    import sys
    import numpy as np
    ROOT = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(ROOT / 'pattern-lab'))
    os.environ['PATTERN_LAB_EMBEDDER'] = 'ollama:bge-m3'
    from lab import llm
    llm._client = None
    llm.GROUPER = 'local-batch:qwen3:4b'
    from lab import grouping as G, extract as E
    OUT = ROOT / 'artifacts/thinking-patterns/grouping-harness-ablation'
    OLD = ROOT / 'artifacts/thinking-patterns/qwen-grouping-six'
    FIX = read_json(OUT / 'fixture.json')
    OPTIONS = {'temperature': 0, 'num_predict': 1600, 'num_ctx': 8192, 'repeat_penalty': 1.15, 'repeat_last_n': 128}
    records = []
    invalid_choices = []
    last_answer = {}
    current_case = ''

    def cached_chat(system, user, label, **kwargs):
        global last_answer
        import re
        count = len(re.findall('^\\d+\\. \\[', user, re.M))
        schema = {'type': 'object', 'required': ['assign'], 'properties': {'assign': {'type': 'array', 'minItems': count, 'maxItems': count, 'items': {'type': 'object', 'required': ['note', 'group'], 'properties': {'note': {'type': 'integer'}, 'group': {'type': 'string'}}}}}}
        key = hashlib.sha256(json.dumps(['qwen3:4b', OPTIONS, schema, system, user], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        if key not in llm._cache:
            raise RuntimeError(f'Cache miss; refusing any model call: {current_case}')
        last_answer = llm._cache[key]['value']
        return last_answer
    G.chat_json = cached_chat
    original_ask = G._ask
    query_map = {q['id']: (case, q) for case in FIX['cases'] for q in case['queries']}

    def ask(groups, batch, night, family, label, candidates):
        snapshots = []
        for i, n in enumerate(batch):
            if n['id'] not in query_map:
                continue
            case, q = query_map[n['id']]
            text = G.vector_text(n)
            assert text in llm._emb
            v = G._unit(np.asarray(llm._emb[text], dtype=float))
            scored = []
            for gid, items in groups.members.items():
                if groups.family[gid] != family or not items:
                    continue
                assert all((G.vector_text(item) in llm._emb for item in items))
                center = G._unit(np.mean([G._unit(np.asarray(llm._emb[G.vector_text(item)], dtype=float)) for item in items], axis=0))
                scored.append({'id': gid, 'name': groups.names[gid], 'score': float(center @ v), 'members': len(items), 'examples': [{'id': x['id'], 'subject': x['subject']} for x in items[-4:]]})
            scored.sort(key=lambda row: (-row['score'], int(row['id'][1:])))
            anchor_ids = [] if q['expected'] == 'NEW' else next((g['anchors'] for g in case['groups'] if g['id'] == q['expected']))
            anchor_locations = [{'note': a['id'], 'assigned_group': groups.assign.get(a['id']), 'assigned_name': groups.names.get(groups.assign.get(a['id']))} for a in anchor_ids]
            snapshots.append({'case': case['id'], 'note_id': n['id'], 'subject': n['subject'], 'night': night.isoformat(), 'curated_expected': q['expected'], 'original_candidates': candidates[i], 'ranked': scored, 'reference_anchor_locations': anchor_locations})
        before_names = dict(groups.names)
        original_ask(groups, batch, night, family, label, candidates)
        answers = {item['note']: str(item.get('group') or '') for item in last_answer.get('assign', []) if isinstance(item, dict) and isinstance(item.get('note'), int)}
        for i, note in enumerate(batch):
            choice = answers.get(i, '')
            allowed = candidates[i] if candidates is not None else list(before_names)
            if choice not in allowed and (not choice.startswith('new:')):
                invalid_choices.append({'case': current_case, 'note_id': note['id'], 'subject': note['subject'], 'night': night.isoformat(), 'model_choice': choice, 'allowed': [{'id': gid, 'name': before_names.get(gid)} for gid in allowed], 'chosen_group_existed_before': choice in before_names, 'assigned_fallback': groups.assign[note['id']], 'assigned_name': groups.names[groups.assign[note['id']]]})
        for snap in snapshots:
            snap.update(selected=groups.assign[snap['note_id']], selected_name=groups.names[groups.assign[snap['note_id']]])
            records.append(snap)
    G._ask = ask
    for case in FIX['cases']:
        current_case = case['id']
        entries = read_json(llm.DATA / 'entries' / f'{current_case}.json')
        raw = read_json(ROOT / 'backend/scratch/pattern-model-comparison-17' / f'local-{current_case}.json')['raw']
        notes, _ = E.valid_notes(entries, [raw[e['id']] for e in entries])
        assert all((G.vector_text(n) in llm._emb for n in notes)), 'Missing embedding; refusing model reload'
        groups = G.group('hybrid', notes)
        old = read_json(OLD / f'{current_case}.json')['outcome']['grouping']
        assert groups['assign'] == old['assign'], f'{current_case}: replay mismatch'
    (OUT / 'original-retrieval-trace.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')
    audit_dir = ROOT / 'artifacts/thinking-patterns/grouping-deep-audit'
    audit_dir.mkdir(exist_ok=True)
    (audit_dir / 'invalid-group-choices.json').write_text(json.dumps(invalid_choices, ensure_ascii=False, indent=2), encoding='utf-8')
    lines = ['# Khôi phục trace ứng viên của lần 339 bài', '', 'Replay từ cache đúng prompt/model/tham số; không gọi thêm AI. Đã kiểm tra mọi phép gán nhóm của cả 6 nhân vật khớp kết quả cũ.', 'Đây là nhóm thực tế có thể bị trộn. Vị trí nhóm của mốc tham chiếu KHÔNG đồng nghĩa đó là nhóm đúng hoặc sạch. Không lấy nhãn nhóm sạch trong fixture để tự chấm nhóm bẩn.', '']
    for r in records:
        lines += [f"## {r['case']} — {r['note_id']} — {r['subject']}", f"- Tuần: {r['night']}", '- Ứng viên: ' + '; '.join((f"{g['id']} {g['name']} ({g['score']:.4f})" for g in r['ranked'] if g['id'] in r['original_candidates'])), f"- Qwen đã chọn: {r['selected']} — {r['selected_name']}", '- Mốc tham chiếu đang nằm ở: ' + json.dumps(r['reference_anchor_locations'], ensure_ascii=False), '']
    write_markdown(OUT / 'original-retrieval-trace.md', '\n'.join(lines) + '\n')
    print(json.dumps({'replayed_cases': 6, 'traced_queries': len(records), 'invalid_choices': len(invalid_choices), 'examples': invalid_choices[:6], 'new_model_calls': 0}, ensure_ascii=False))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['validate', 'ablate', 'choose', 'stability', 'audit', 'replay'])
    parser.add_argument('--sample', default='mai-057#2')
    parser.add_argument('--profile', choices=['full', 'legacy'], default='full')
    parser.add_argument('--execute', action='store_true', help='Allow writing results; ablate/choose/stability may call models')
    args = parser.parse_args()
    if args.operation != 'validate' and (not args.execute):
        parser.error('Use lab.inspect to view stored data; --execute is required for diagnostics')
    if args.operation == 'stability':
        stability(args.sample, args.profile)
    else:
        globals()[args.operation]()
if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'blocked': type(error).__name__, 'detail': 'No provider payload logged.'}))
        raise SystemExit(1)
