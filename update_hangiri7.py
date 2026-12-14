"""Append newly announced rounds and verify the selected user's public votes."""
from concurrent.futures import ThreadPoolExecutor
import datetime
import json
import re
from urllib.request import Request, urlopen
from scrape_hangiri7_votes import DATA, CACHE, SELF, read_answer

def get(url):
    with urlopen(Request(url, headers={'User-Agent':'Mozilla/5.0'}), timeout=40) as r:
        return r.read().decode()

def nuxt(url):
    raw=json.loads(re.search(r'id="__NUXT_DATA__">(.*?)</script>',get(url))[1])
    def hydrate(i):
        if i < 0:
            return None
        x=raw[i]
        if isinstance(x,dict):
            return {k:hydrate(v) for k,v in x.items()}
        if isinstance(x,list):
            if x and isinstance(x[0],str):
                if x[0]=='Set':
                    return [hydrate(v) for v in x[1:]]
                if x[0] not in ('ShallowReactive','Reactive','Ref','ShallowRef'):
                    raise ValueError('Unexpected Nuxt type: '+x[0])
                return hydrate(x[1])
            return [hydrate(v) for v in x]
        return x
    return hydrate(0)['data']

def main():
    data=json.loads(DATA.read_text())
    known={r['matchId'] for r in data['rounds']}
    matches=nuxt('https://oogiri-mi.com/hangiri7/match/')['event-matches:hangiri7']['matches']
    new=[]
    for match in reversed(matches):
        if match['id'] in known or match['match_status']!='results_announced':
            continue
        mid=match['id']
        source='https://oogiri-mi.com/hangiri7/match/'+mid
        view=nuxt(source)['match-view:hangiri7:'+mid]['data']
        stage=re.fullmatch(r'(\d+)回戦',match['match_name'])
        number=int(stage[1]) if stage else {'準決勝':5,'決勝':6}[match['match_name']]
        groups=[]
        for t in sorted(view['themes'],key=lambda x:x['display_order']):
            assert t['theme_status']=='results_announced'
            response=json.loads(get('https://oogiri-mi.com/api/theme/'+t['id']+'/view?preview=results'))
            assert response['success']
            d=response['data']; th=d['theme']
            answers=[]
            for i,a in enumerate(d['finalResults'],1):
                answers.append(dict(position=i,rank=a['rank'],postId=a['post_id'],
                    author=a['username'],answer=a['work_text'],
                    blanks=[a.get('blank_answer_'+str(j)) for j in (1,2,3)],
                    totalScore=a['total_score'],voteRate=a['vote_rate'],
                    voteBreakdown=a.get('vote_breakdown') or {},
                    isSelf=a['username']==SELF,passed=a['rank']<=th['advancement_team_count']))
            assert len(answers)==d['totalPostCount']
            groups.append(dict(id=t['id'],group=t['group_name'],displayOrder=t['display_order'],
                prompt=th.get('theme_text') or '画像で一言',promptType=th['theme_type'],
                imageUrl=th.get('theme_image_url'),provider=th.get('theme_provider'),
                submissions=d['totalPostCount'],voters=d['totalVoteCount'],
                advancementCount=th['advancement_team_count'],
                source='https://oogiri-mi.com/hangiri7/theme/'+t['id'],answers=answers))
        new.append(dict(round=number,matchId=mid,name=match['match_name'],
            adminMessage=view['currentMatch']['admin_message'],source=source,groups=groups))
    CACHE.mkdir(exist_ok=True)
    items=[(r['round'],g,a) for r in new for g in r['groups'] for a in g['answers']]
    print('New rounds:',[r['round'] for r in new],'answers:',len(items),flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for item,result in zip(items,pool.map(read_answer,items)):
            a=item[2]; pid,points,score=result
            assert pid==a['postId']
            a['selfVote']=points
            if score!=a['totalScore']:
                a['detailTotalScore']=score
    data['rounds'].extend(new)
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    data['generatedAt']=now
    data['selfVotes'].update(checkedAt=now,checkedAnswers=sum(len(g['answers']) for r in data['rounds'] for g in r['groups']))
    DATA.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps([dict(round=r['round'],groups=len(r['groups']),
        answers=sum(len(g['answers']) for g in r['groups']),
        votes=sum(bool(a['selfVote']) for g in r['groups'] for a in g['answers']),
        points=sum(a['selfVote'] for g in r['groups'] for a in g['answers'])) for r in new],ensure_ascii=False),flush=True)

if __name__=='__main__':
    main()
