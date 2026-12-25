# 桌面版實測：真的視窗＋真的 Python 橋接＋真的資料庫
import json, sys, threading, time, os
sys.path.insert(0, os.getcwd())
import main, webview
from pathlib import Path
YEAR, N, START = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
JS = r"""
(async()=>{try{
 const pm=(k,o)=>window.pywebview.api.pubmed(k,o).then(r=>{if(r.status!==200)throw new Error(k+r.status+r.body);return r.body});
 const ids=JSON.parse(await pm('esearch',{db:'pubmed',retmode:'json',retmax:%d,retstart:%d,sort:'pub_date',term:'"China Medical University"[Affiliation] AND Taichung[Affiliation] AND %s[pdat]'})).esearchresult.idlist;const A=[];
 for(let i=0;i<ids.length;i+=150){const d=new DOMParser().parseFromString(await pm('efetch',{db:'pubmed',retmode:'xml',id:ids.slice(i,i+150).join(',')}),'text/xml');for(const a of d.querySelectorAll('PubmedArticle')){const g=t=>(a.querySelector(`PubmedData > ArticleIdList > ArticleId[IdType=${t}]`)||{}).textContent||'';A.push({doi:g('doi'),pmc:g('pmc'),pmid:a.querySelector('PMID').textContent,title:a.querySelector('ArticleTitle').textContent,au:[...a.querySelectorAll('AuthorList > Author')].filter(u=>u.querySelector('LastName')).map(u=>{const t=[...u.querySelectorAll('Affiliation')].map(z=>z.textContent).join(' ');return{n:u.querySelector('LastName').textContent+', '+((u.querySelector('ForeName')||{}).textContent||''),c:/China Medical University/i.test(t)&&/Taichung/i.test(t),m:/@/.test(t)}})})}await sleep(500)}
 const cnt={};A.forEach(a=>a.au.forEach(u=>{if(u.c)cnt[u.n]=(cnt[u.n]||0)+1}));const T=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,226).map(([n],i)=>({id:'t'+i,zh:'師'+i,en:n,include:true,dept:'D',title:'',college:'',note:'',conf:''}));
 const recs=A.map(a=>({'UT (Unique WOS ID)':'WOS:'+a.pmid,'Author Full Names':a.au.map(u=>u.n).join('; '),'Article Title':a.title,'Source Title':'J','ISSN':'','DOI':a.doi,'Document Type':'Article','Publication Year':'%s','Addresses':'['+a.au.filter(u=>u.c).map(u=>u.n).join('; ')+'] China Med Univ, Taichung, Taiwan'}));
 S=Object.assign(blank(),{teachers:T,files:[{name:'x',n:A.length,missing:[],at:'',recs}]});S.cfg.year='%s';recompute();S.step=7;S.countMode='rank';render();
 const bw=Object.fromEntries(attribution().papers.map(x=>[x.ut,x.winner.tid]));await sleep(50);const t=performance.now();document.querySelector('[data-act=pmEqual]').click();while(EQ||!S.corrAt&&!ERR)await sleep(200);const sec=((performance.now()-t)/1000).toFixed(1);const at=attribution();
 const uni=at.papers.length,own=sortedSummary().reduce((a,b)=>a+b['採計篇數'],0);
 const out={desktop:DESKTOP&&DESKTOP.platform,papers:A.length,stat:at.stat,sec,err:ERR,changed:at.papers.filter(x=>bw[x.ut]!==x.winner.tid).length,sumOK:uni===own,uni,own,csvRows:attrExport().length};
 const P=A.filter(a=>a.pmc&&S.corr['WOS:'+a.pmid]).slice(0,400);let tr=0,same=0,wrong=0,miss=0,none=0;const bad=[];
 for(let i=0;i<P.length;i+=20){const d=new DOMParser().parseFromString(await pm('efetch',{db:'pmc',retmode:'xml',id:P.slice(i,i+20).map(x=>x.pmc.replace('PMC','')).join(',')}),'text/xml');for(const a of d.querySelectorAll('article')){const f=a.querySelector('front');if(!f)continue;const doi=((f.querySelector('article-id[pub-id-type=doi]')||{}).textContent||'').toLowerCase();const m=P.find(x=>x.doi.toLowerCase()===doi);if(!m)continue;const C=[...f.querySelectorAll('contrib[contrib-type=author]')].filter(c=>!c.closest('collab'));const nm=c=>['surname','given-names'].map(z=>(c.querySelector(z)||{}).textContent||'').join(', ');const ix=C.map((c,i)=>c.getAttribute('corresp')==='yes'||c.querySelector('xref[ref-type=corresp]')?i:-1).filter(i=>i>=0);if(!ix.length)continue;tr++;const y=Core.locateAuthors(C.map(nm),ix,{'Author Full Names':m.au.map(u=>u.n).join('; ')}).idx,z=S.corr['WOS:'+m.pmid];const w=z.idx.filter(k=>!y.includes(k)),q=y.filter(k=>!z.idx.includes(k));if(!w.length&&!q.length)same++;else{if(w.length)wrong++;else if(z.idx.length)miss++;else none++;bad.push([doi,y.join(),z.idx.join(),z.src])}}await sleep(450)}
 let mail=0,mailOK=0;A.filter(a=>!a.pmc).forEach(a=>{const z=S.corr['WOS:'+a.pmid];if(!z||z.src!=='openalex'||!z.idx.length)return;const m=a.au.map((u,i)=>u.m?i:-1).filter(i=>i>=0);if(!m.length||m.length>3||m.length===a.au.length)return;mail++;if(m.some(k=>z.idx.includes(k)))mailOK++});
 Object.assign(out,{truth:tr,same,wrong,missOne:miss,none,bad:bad.slice(0,15),nonPmcMail:mail,nonPmcMailOK:mailOK});window.__R=JSON.stringify(out);
}catch(e){window.__R='ERR '+e.message+e.stack}})();0
""" % (N, START, YEAR, YEAR, YEAR)
api = main.Api()
w = webview.create_window(main.APP_TITLE, Path("app.html").resolve().as_uri(), js_api=api, width=1320, height=880)
api._window = w
w.events.before_show += lambda: main.style_mac_window(w, api)
def go():
    time.sleep(8); w.evaluate_js(JS)
    for _ in range(280):
        time.sleep(2); r = w.evaluate_js("window.__R||''")
        if r: print("LIVE " + r, flush=True); break
    else: print("LIVE timeout", w.evaluate_js("EQ||ERR||''"), flush=True)
    os._exit(0)
threading.Thread(target=go, daemon=True).start()
webview.start(private_mode=True)
