"""Reusable synthetic legacy comparison; no model calls on import or --help.

Keeps the frozen notes/taxonomy and weekly top-5 grouping protocol used in the
historical comparisons. This is not the production journey/tp-v1 contract.
"""
import argparse
import collections
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import sys
import threading
import time
import urllib.request
import urllib.error

ROOT=Path(__file__).resolve().parents[2]


def dump(path, value):
    temporary=path.with_suffix(path.suffix+'.tmp')
    temporary.write_text(json.dumps(value,ensure_ascii=False,indent=2,default=str),encoding='utf-8')
    temporary.replace(path)


def progress(stage, **details):
    print(json.dumps({'stage':stage,**details},ensure_ascii=False),flush=True)


def model_call(model,stage,system,user,schema,max_tokens=2048):
    provider,model_name=model.split(':',1)
    options={'temperature':0,'num_ctx':12288,'num_predict':max_tokens,'repeat_penalty':1.0}
    endpoint=CFG.get('MYLOG_PATTERNS_GROUPING_ENDPOINT') or CFG.get('GATE_ENDPOINT') or CFG.get('MYLOG_PATTERNS_AI_ENDPOINT','')
    digest=hashlib.sha256(json.dumps([model,endpoint,stage,system,user,schema,options],ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    if digest in CACHE:
        return CACHE[digest]['answer']
    record={'provider':provider,'model':model_name,'stage':stage,'success':False,'request_sent':False,
            'input_tokens':None,'output_tokens':None}
    started=time.monotonic()
    try:
        messages=[{'role':'system','content':system},{'role':'user','content':user}]
        if provider=='ollama':
            body={'model':model_name,'stream':False,'think':False,'format':schema,'options':options,'messages':messages}
            req=urllib.request.Request(llm.OLLAMA_URL+'/api/chat',data=json.dumps(body).encode(),headers={'Content-Type':'application/json'})
            record['request_sent']=True
            with urllib.request.urlopen(req,timeout=240) as response:
                reply=json.load(response)
            record.update(input_tokens=reply.get('prompt_eval_count'),output_tokens=reply.get('eval_count'))
            if reply.get('done_reason')=='length':
                raise ValueError('Truncated output')
            payload=reply['message']['content']
        elif provider=='gemini':
            # Sequential requests; quota errors stop this run, never switch to GPT.
            global last_gemini_call
            wait=6.2-(time.monotonic()-last_gemini_call)
            if wait>0:
                time.sleep(wait)
            last_gemini_call=time.monotonic()
            key=CFG.get('MYLOG_PATTERNS_READER_API_KEY') or CFG.get('GEMINI_API_KEY') or CFG.get('MYLOG_RAG_EMBEDDING_API_KEY')
            if not key:
                raise ValueError('Missing Gemini key')
            body={'systemInstruction':{'parts':[{'text':system}]},'contents':[{'role':'user','parts':[{'text':user}]}],
                  'generationConfig':{'temperature':0,'maxOutputTokens':max_tokens,'responseMimeType':'application/json','responseJsonSchema':schema}}
            req=urllib.request.Request('https://generativelanguage.googleapis.com/v1beta/models/'+model_name+':generateContent',
                data=json.dumps(body).encode(),headers={'Content-Type':'application/json','x-goog-api-key':key})
            record['request_sent']=True
            with urllib.request.urlopen(req,timeout=120) as response:
                reply=json.load(response)
            usage=reply.get('usageMetadata')
            if usage:
                record.update(input_tokens=usage.get('promptTokenCount'),output_tokens=usage.get('candidatesTokenCount',0)+usage.get('thoughtsTokenCount',0))
            candidate=reply['candidates'][0]
            if candidate.get('finishReason')!='STOP':
                raise ValueError('Incomplete output')
            payload=''.join(p.get('text','') for p in candidate['content']['parts'] if not p.get('thought'))
        elif provider=='gateway':
            key=CFG.get('MYLOG_PATTERNS_GROUPING_API_KEY') or CFG.get('GATE_API_KEY') or CFG.get('MYLOG_PATTERNS_AI_API_KEY')
            if not endpoint or not key:
                raise ValueError('Missing gateway configuration')
            endpoint=endpoint.rstrip('/')
            if not endpoint.endswith('/chat/completions'):
                endpoint+='/chat/completions'
            client=OpenAI(api_key=key,base_url=endpoint.rsplit('/chat/completions',1)[0],timeout=150,max_retries=0)
            record['request_sent']=True
            response=client.chat.completions.create(
                model=model_name,messages=messages,temperature=0,max_tokens=max_tokens,
                response_format={'type':'json_schema','json_schema':{'name':'result','strict':False,'schema':schema}})
            if response.usage:
                record.update(input_tokens=response.usage.prompt_tokens,output_tokens=response.usage.completion_tokens)
            if response.choices[0].finish_reason!='stop':
                raise ValueError('Incomplete output')
            payload=response.choices[0].message.content
        else:
            raise ValueError('Unsupported model provider')
        answer=json.loads(payload)
        if not isinstance(answer,dict):
            raise ValueError('Expected an object')
        record['success']=True
        CACHE[digest]={'answer':answer,'usage':record.copy()}
        dump(OUT/'cache.json',CACHE)
        return answer
    except Exception as error:
        record.update(error=type(error).__name__,http_status=getattr(error,'status_code',getattr(error,'code',None)))
        raise
    finally:
        record['seconds']=round(time.monotonic()-started,3)
        calls.append(record)
        with (OUT/'calls.jsonl').open('a',encoding='utf-8') as file:
            file.write(json.dumps(record)+'\n')
        print(json.dumps(record),flush=True)

GROUP_SYSTEM='''Bạn gom ghi chú nhật ký của MỘT người theo cùng mạch chuyện.
Cùng hoạt động lặp lại hoặc các bước của cùng kế hoạch/sự kiện thì có thể cùng nhóm dù từ ngữ và cảm xúc khác nhau.
Không gộp chỉ vì cùng vui/buồn, cùng nơi hoặc cùng hành động chung chung.
Mỗi ghi chú có danh sách nhóm được phép riêng. Chọn đúng mã đã có, hoặc NEW nếu không có nhóm phù hợp.
Khi NEW, đặt new_name ngắn cho cả chuyện; các ghi chú mới trong tuần cùng chuyện dùng cùng new_name.
Khi chọn nhóm cũ, new_name để rỗng. Trả JSON {"assignments":{"n0":{"group":"mã hoặc NEW","new_name":"..."},...}}.'''

def prepared(raws):
    raw=[raws[e['id']] for e in entries]
    notes,dropped=E.valid_notes(entries,raw)
    for n in notes:
        n['valence']=info[n['entry_id']]['valence']
        n['stance']=(info[n['entry_id']]['feelings'] or ['bình thường'])[0]
    return raw,notes,dropped

def vectors_for(notes):
    texts=[n['subject']+'. '+n['context'] if n['family']=='event' else n['subject'] for n in notes]
    return {n['id']:G._unit(np.asarray(v,dtype=float)) for n,v in zip(notes,llm.embed(texts,'three-arm-embedding'))}

def group_notes(branch,notes,vectors):
    result_path=OUT/f'groups-{branch}.json'
    if result_path.exists():
        return json.loads(result_path.read_text(encoding='utf-8'))
    model=GROUPER
    groups=G.Groups()
    stats=collections.Counter()
    previous=START-dt.timedelta(days=1)
    trace=[]
    for night in G.batch_nights():
        batch=[n for n in notes if n['family']=='event' and previous<D.d(n['date'])<=night]
        previous=night
        if not batch:
            continue
        centers={gid:G._unit(np.mean([vectors[m['id']] for m in items],axis=0)) for gid,items in groups.members.items() if items}
        ranked=[sorted(centers,key=lambda gid:(-float(centers[gid]@vectors[n['id']]),int(gid[1:]))) for n in batch]
        candidates=[r[:5] for r in ranked]
        known=sorted({g for c in candidates for g in c},key=lambda gid:int(gid[1:]))
        listing=[]
        for gid in known:
            examples='; '.join(f"{m['subject']} {m['date']}; context: {m['context'][:80]}; câu gốc: {m['quote'][:120]}" for m in groups.members[gid][-2:])
            listing.append(f"{gid}: {groups.names[gid]}; ví dụ: {examples}")
        lines=[f"n{i}: [{n['kind']}] {n['subject']}; ngày {n['date']}; context: {n['context']}; câu gốc: {n['quote']}; mã hợp lệ: {','.join(candidates[i]+['NEW'])}" for i,n in enumerate(batch)]
        user='Nhóm đã có:\n'+('\n'.join(listing) or '(chưa có nhóm)')+'\n\nGhi chú tuần này:\n'+'\n'.join(lines)
        properties={f'n{i}':{'type':'object','required':['group','new_name'],'additionalProperties':False,
            'properties':{'group':{'type':'string','enum':candidates[i]+['NEW']},'new_name':{'type':'string'}}} for i in range(len(batch))}
        schema={'type':'object','required':['assignments'],'additionalProperties':False,'properties':{'assignments':{
            'type':'object','required':list(properties),'additionalProperties':False,'properties':properties}}}
        progress('grouping',branch=branch,night=night.isoformat(),batch_notes=len(batch))
        answer=model_call(model,branch+':group',GROUP_SYSTEM,user,schema)
        def validation_errors(value):
            mapping=value.get('assignments')
            if not isinstance(mapping,dict) or set(mapping)!=set(properties):
                return ['Sai hoặc thiếu key assignments; cần đúng '+','.join(properties)]
            errors=[]
            for j in range(len(batch)):
                item=mapping[f'n{j}']
                if not isinstance(item,dict) or item.get('group') not in candidates[j]+['NEW']:
                    errors.append(f"n{j}: mã {item.get('group') if isinstance(item,dict) else None} không hợp lệ; chỉ chọn {','.join(candidates[j]+['NEW'])}")
                elif item['group']=='NEW' and not str(item.get('new_name') or '').strip():
                    errors.append(f'n{j}: NEW phải có new_name không rỗng')
            return errors
        errors=validation_errors(answer)
        if errors:
            event={'branch':branch,'night':night.isoformat(),'errors':errors,'action':'one_explicit_repair_request; no automatic NEW'}
            print(json.dumps(event,ensure_ascii=False),flush=True)
            stats['invalid_response_before_repair']+=1
            answer=model_call(model,branch+':group-repair',GROUP_SYSTEM,
                user+'\n\nKết quả trước có các lỗi sau. Trả lại toàn bộ assignments đúng schema, không chọn mã ngoài danh sách riêng:\n'+'\n'.join(errors),schema)
            if validation_errors(answer):
                raise ValueError('Repair still invalid; no automatic NEW fallback')
            stats['repaired_response']+=1
        mapping=answer['assignments']
        # All decisions are validated before any mutation of this week's groups.
        created={}
        for i,n in enumerate(batch):
            a=mapping[f'n{i}']
            choice=a.get('group') if isinstance(a,dict) else None
            if choice not in candidates[i]+['NEW']:
                raise ValueError('Invalid group choice; no automatic NEW fallback')
            if choice=='NEW':
                name=str(a.get('new_name') or '').strip()
                if not name:
                    raise ValueError('NEW without group name')
                if name not in created:
                    created[name]=groups.new(name,'event')
                gid=created[name]
                stats['explicit_NEW']+=1
            else:
                gid=choice
                stats['existing_group']+=1
            trace.append({'note_id':n['id'],'date':n['date'],'subject':n['subject'],'quote':n['quote'],
               'candidates':[{'id':g,'name':groups.names[g],'score':float(centers[g]@vectors[n['id']])} for g in candidates[i]],
               'model_choice':choice,'new_name':a.get('new_name'),'assigned':gid,'assigned_name':groups.names[gid]})
            groups.put(n,gid,night)
    # Trait path stays embedding-only, as in the previous hybrid experiment.
    traits=[n for n in notes if n['family']=='trait']
    trait_groups=G.Groups()
    for n in traits:
        scored=[(float(np.mean([vectors[m['id']]@vectors[n['id']] for m in ms])),g) for g,ms in trait_groups.members.items()]
        best=max(scored,default=(-1,None))
        gid=best[1] if best[0]>=G.TRAIT_THRESHOLD else trait_groups.new(n['subject'],'trait')
        trait_groups.put(n,gid,D.d(n['date']))
    result=groups.result()
    for nid,gid in trait_groups.assign.items():
        translated='T'+str(10000+int(gid[1:]))
        result['assign'][nid]=translated
        result['available'][nid]=trait_groups.available[nid]
        result['names'][translated]=trait_groups.names[gid]
    value={'grouping':result,'stats':dict(stats),'decisions':trace}
    dump(result_path,value)
    return value


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cases',nargs='+',required=True)
    parser.add_argument('--reader',required=True,help='ollama:model, gemini:model, or gateway:model')
    parser.add_argument('--grouper',required=True,help='ollama:model, gemini:model, or gateway:model')
    parser.add_argument('--frozen-reader',help='Existing raw reader JSON; supports {case} in the path')
    parser.add_argument('--output',type=Path,help='Optional JSON export; default is console plus private resumable cache')
    parser.add_argument('--execute',action='store_true',help='Explicitly allow model/embedding calls')
    args=parser.parse_args()
    for model in (args.reader,args.grouper):
        if ':' not in model or model.split(':',1)[0] not in {'ollama','gemini','gateway'} or not model.split(':',1)[1]:
            parser.error('Use provider:model for reader and grouper')
    if not args.execute:
        parser.error('Use lab.inspect for stored results; --execute is required to call models')
    global CFG,llm,E,G,D,P,np,OpenAI,START,evaluate,entries,info,OUT,CACHE,calls,GROUPER,lock,last_gemini_call
    import numpy as np
    from openai import OpenAI
    os.environ['PATTERN_LAB_EMBEDDER']='ollama:bge-m3'
    from lab import llm,extract as E,grouping as G,detect as D,patterns as P
    from lab.cases import load_cases,START
    from lab.evaluate import evaluate
    CFG={}
    for path in (ROOT/'backend/.env',ROOT/'classifier-data/.env'):
        if path.exists():
            for line in path.read_text(encoding='utf-8').splitlines():
                if '=' in line and not line.lstrip().startswith('#'):
                    key,value=line.split('=',1)
                    CFG[key.strip()]=value.strip().strip('"').strip("'")
    CFG.update(os.environ)
    GROUPER=args.grouper
    lock=threading.Lock()
    last_gemini_call=0
    protocol=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    results=[]
    for case in load_cases(args.cases):
        # Never generate new journals or emotion labels during a comparison.
        entries=json.loads((llm.DATA/'entries'/f"{case['id']}.json").read_text(encoding='utf-8'))
        info=json.loads((llm.DATA/'entry_info'/f"{case['id']}-{E._version(E.ENTRY_SYSTEM,None)}.json").read_text(encoding='utf-8'))
        frozen=None
        if args.frozen_reader:
            frozen_path=Path(args.frozen_reader.format(case=case['id']))
            frozen=json.loads(frozen_path.read_text(encoding='utf-8'))
            frozen=frozen.get('raw',frozen)
            if isinstance(frozen,list):
                frozen={row['entry_id']:row for row in frozen}
            if not isinstance(frozen,dict) or set(frozen)!={e['id'] for e in entries}:
                raise ValueError('Frozen reader does not match all source entry IDs')
        identity={'protocol':protocol,'case':case['id'],'reader':args.reader,'grouper':args.grouper,
                  'source':entries,'emotion_snapshot':info,'frozen_reader':frozen,
                  'gateway_endpoint':CFG.get('MYLOG_PATTERNS_GROUPING_ENDPOINT') or CFG.get('GATE_ENDPOINT') or CFG.get('MYLOG_PATTERNS_AI_ENDPOINT')}
        digest=hashlib.sha256(json.dumps(identity,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
        OUT=llm.DATA/'comparisons'/digest/case['id']
        OUT.mkdir(parents=True,exist_ok=True)
        CACHE=json.loads((OUT/'cache.json').read_text(encoding='utf-8')) if (OUT/'cache.json').exists() else {}
        calls=[json.loads(line) for line in (OUT/'calls.jsonl').read_text(encoding='utf-8').splitlines() if line.strip()] if (OUT/'calls.jsonl').exists() else []
        reader_path=OUT/'reader.json'
        raws=frozen or (json.loads(reader_path.read_text(encoding='utf-8')) if reader_path.exists() else {})
        for entry in entries:
            if entry['id'] in raws:
                continue
            user=f"Ngày {entry['date']}. Tiêu đề: {entry['title']}\n\n{entry['text']}"
            answer=model_call(args.reader,'read',E.LOCAL_SYSTEM,user,E.NOTE_SCHEMA)
            if not isinstance(answer.get('notes'),list):
                raise ValueError('Missing notes')
            raws[entry['id']]={'entry_id':entry['id'],'date':entry['date'],'notes':answer['notes']}
            dump(reader_path,raws)
        raw,notes,dropped=prepared(raws)
        vectors=vectors_for(notes)
        grouped=group_notes('comparison',notes,vectors)
        grouping=grouped['grouping']
        # Do not make unrequested contradiction/phrase calls or change shared emotion labels.
        cards=D.simulate(notes,grouping,P.extra_candidates(notes,grouping,info,None))
        ev=evaluate(case,entries,raw,notes,grouping,cards)
        usage={}
        for provider in ('ollama','gemini','gateway'):
            rows=[c for c in calls if c['provider']==provider]
            incoming=sum(c.get('input_tokens') or 0 for c in rows)
            outgoing=sum(c.get('output_tokens') or 0 for c in rows)
            prefix='MYLOG_PATTERNS_READER' if provider=='gemini' else 'MYLOG_PATTERNS_GROUPING'
            input_price=CFG.get(prefix+'_INPUT_USD_PER_MILLION')
            output_price=CFG.get(prefix+'_OUTPUT_USD_PER_MILLION')
            if provider=='gateway':
                input_price=input_price or CFG.get('MYLOG_PATTERNS_AI_INPUT_USD_PER_MILLION')
                output_price=output_price or CFG.get('MYLOG_PATTERNS_AI_OUTPUT_USD_PER_MILLION')
            cost=0 if provider=='ollama' else ((incoming*float(input_price)+outgoing*float(output_price))/1e6 if input_price is not None and output_price is not None else None)
            usage[provider]={'attempts':len(rows),'requests':sum(c.get('request_sent',False) for c in rows),'input_tokens':incoming,'output_tokens':outgoing,
                'unknown_usage_requests':sum(c.get('input_tokens') is None or c.get('output_tokens') is None for c in rows),
                'estimated_usd':cost,'pricing':'configured rates; null means unknown, never assumed free'}
        result={'case':case['id'],'entries':len(entries),'valid_notes':len(notes),'dropped':dropped,'eval':ev,
                'reader':args.reader,'grouper':args.grouper,'protocol_sha256':protocol,
                'reader_source':'imported frozen checkpoint' if frozen is not None else 'model calls or same-protocol cache',
                'usage':usage,'group_stats':grouped['stats'],
                'limits':['Legacy open-pattern evaluator, not backend journey quality gates.',
                          'Frozen whole-entry emotion snapshot; not testing the separate emotion model.',
                          'Historical cache charges are not new spending; no invoice verification.',
                          'No contradiction or phrase calls. Imported frozen notes have no new reader cost.']}
        dump(OUT/'evaluation.json',result)
        results.append(result)
        print(json.dumps(result,ensure_ascii=False,default=str))
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True)
        dump(args.output,results)


if __name__=='__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'blocked':type(error).__name__,'detail':'No paid fallback; checkpoint kept. No provider payload logged.'}))
        raise SystemExit(1)
