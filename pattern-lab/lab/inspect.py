"""View stored synthetic eval/trace/usage without model calls or creating files."""
import argparse
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]


def load(path):
    if path.suffix=='.jsonl':
        return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line.strip()]
    return json.loads(path.read_text(encoding='utf-8'))


def matching(value,needle):
    """Find source objects by note/entry/query ID, including dictionaries keyed by ID."""
    found=[]
    if isinstance(value,dict):
        if any(str(value.get(k,''))==needle for k in ('id','entry_id','note_id','query_id')):
            return [value]
        for key,item in value.items():
            if key==needle:
                found.append({key:item})
            else:
                found.extend(matching(item,needle))
    elif isinstance(value,list):
        for item in value:
            found.extend(matching(item,needle))
    return found


def inspect(folder,view,needle=None):
    patterns={
        'eval':['evaluation.json','results.json','summary.json','final-summary.json','*-summary.json','stopped-eval.json','QQ.json','QG.json','GQ.json'],
        'usage':['costs.json','calls.jsonl','usage.json','summary.json'],
        'status':['status.json','choice-status.json','manifest.json'],
        'trace':['decisions.json','groups-*.json','raw-*.json','reader-complete.json','reader.json','local-*.json','gateway-*.json','original-retrieval-trace.json','QQ.json','QG.json','GQ.json'],
        'fixture':['fixture.json'],
    }
    paths={p for pattern in patterns[view] for p in folder.glob(pattern) if p.is_file()}
    if view in {'eval','trace'}:
        paths.update(folder/(p.stem+'.json') for p in (ROOT/'pattern-lab/cases').glob('*.yaml') if (folder/(p.stem+'.json')).is_file())
    result={}
    for path in sorted(paths):
        value=load(path)
        if needle:
            value=matching(value,needle)
            if not value:
                continue
        result[path.name]=value
    if view=='status':
        complete=folder/'reader-complete.json'
        if complete.exists():
            raw=load(complete).get('raw',{})
            result['read_entries']=len(raw)
        else:
            result['read_entries']=len([p for p in folder.glob('reader-*.json') if p.name!='reader-complete.json'])
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--run',type=Path,required=True,help='Existing synthetic run folder, relative to repository root')
    parser.add_argument('--cases',nargs='+',help='Optional child folders, e.g. minh linh')
    parser.add_argument('--view',choices=['eval','usage','status','trace','fixture'],default='eval')
    parser.add_argument('--note',help='Exact note, entry or query ID for trace filtering')
    args=parser.parse_args()
    folder=(ROOT/args.run).resolve()
    allowed=[ROOT/'artifacts/thinking-patterns',ROOT/'backend/scratch',ROOT/'pattern-lab/data/comparisons',ROOT/'pattern-lab/runs']
    if not folder.is_dir() or not any(folder.is_relative_to(p) for p in allowed):
        parser.error('Select an existing synthetic run folder inside the project')
    if args.cases:
        result={}
        for case in args.cases:
            child=(folder/case).resolve()
            if child.parent!=folder or not child.is_dir():
                parser.error('Case must name an existing immediate child folder')
            result[case]=inspect(child,args.view,args.note)
    else:
        result=inspect(folder,args.view,args.note)
        if not result:
            result={p.name:inspect(p,args.view,args.note) for p in sorted(folder.iterdir()) if p.is_dir()}
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=='__main__':
    main()
