"""Append newly published results from the current public Tenmondai site."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen
from lxml import html

BASE = 'https://oogiri-tmd.net'

def get(url):
    with urlopen(url, timeout=40) as r:
        return html.fromstring(r.read())

def read(entry):
    division, source, label, rid, week = entry
    p = get(source)
    voters = int(p.xpath('//*[contains(@class,"name-count")]')[-1].text_content().strip().removesuffix('人'))
    prompt = p.xpath('//div[@class="prompt"]')[0]
    images = prompt.xpath('.//img/@src')
    text = prompt.text_content().strip() or '画像で一言'
    cards = p.xpath('//li[contains(@class,"result-card")][.//p[@class="work-body"]]')
    answers, votes = [], []
    own = None
    for pos, card in enumerate(cards, 1):
        rank = int(card.xpath('.//span[contains(@class,"rank-badge")]')[0].text_content().removesuffix('位'))
        author = card.xpath('.//span[@class="result-author"]')[0].text_content().strip()
        body = card.xpath('.//p[@class="work-body"]')[0]
        for br in body.xpath('.//br'):
            br.tail = '\n' + (br.tail or '')
        answer = body.text_content().strip()
        vals = card.xpath('.//summary//span[@class="result-val"]/text()')
        score, rate = int(vals[0]), float(vals[1])
        vote = None
        for row in card.xpath('.//p[@class="result-voters-row"]'):
            spans = row.xpath('./span')
            pts = int(spans[0].text_content().removesuffix('点'))
            names = spans[1].xpath('.//a/text()')
            assert len(names) == int(vals[{4:2,3:3,2:4}[pts]])
            if '昼崎' in names:
                assert vote is None
                vote = pts
        a = dict(rawRank=rank, displayRank=pos, author=author, answer=answer,
                 score=score, voteRate=rate, votePoints=vote, isSelf=author=='昼崎')
        answers.append(a)
        if vote:
            votes.append(dict(rawRank=rank, displayRank=pos, points=vote,
                              author=author, answer=answer, percentile=rank/len(cards)))
        if a['isSelf']:
            own = dict(rawRank=rank, displayRank=pos, answer=answer)
    assert answers and voters
    return dict(id=rid, division=division, label=label, week=week+8, seasonWeek=week, prompt=text,
                source=source, self=own, votes=votes, submissions=len(answers),
                imageUrl=urljoin(source,images[0]) if images else None,
                answers=answers, voters=voters)

def main():
    path=Path('tmd-s30.json')
    rooms=json.loads(path.read_text())
    week=max((r.get('seasonWeek',r.get('week',9)-8) for r in rooms),default=0)+1
    first_id=max((r['id'] for r in rooms),default=99)+1
    known={r['source'] for r in rooms}
    entries=[]
    for division in (2,1):
        page=get(BASE+'/home/public/index.php?division='+str(division))
        links=[a for a in page.xpath('//a[contains(@href,"topic.php")]') if a.text_content().strip().startswith('結果')]
        for i,a in enumerate(links):
            source=urljoin(BASE,a.get('href'))
            if source not in known:
                entries.append((division,source,f'S30-{week}'+chr(65+i)+( '（1部）' if division==1 else '（2部）'),first_id+len(entries),week))
    with ThreadPoolExecutor(max_workers=6) as pool:
        new=list(pool.map(read,entries))
    if not new:
        print('No new published results')
        return
    assert len(new)==6, len(new)
    Path(f'audit_s30_week{week}.json').write_text(json.dumps(new,ensure_ascii=False,indent=2)+'\n')
    rooms.extend(new)
    path.write_text(json.dumps(rooms,ensure_ascii=False,separators=(',',':'))+'\n')
    print(json.dumps([{'room':r['label'],'answers':r['submissions'],'votes':len(r['votes']),'points':sum(v['points'] for v in r['votes'])} for r in new],ensure_ascii=False))

if __name__=='__main__':
    main()
