// 核心邏輯單元測試（不需瀏覽器、不含任何真實資料）：node tests/test_core.js
const C = require('../src/core.js'); const { check, done } = require('./helpers.js');
console.log('姓名變體與鍵值');
check('變體含原寫法與連字號合併寫法', ['Wang, Shih-Fan', 'Wang, Shihfan'].every(x => C.nameVariants('Wang, Shih-Fan').includes(x)), C.nameVariants('Wang, Shih-Fan'));
check('姓名順序與連字號不影響鍵值', C.nameKey('Wang, Shih-Fan') === C.nameKey('Shih-Fan Wang') && C.nameKey('Wang Shih Fan') === C.nameKey('Wang, Shih-Fan'));
console.log('地址解析');
const ad = C.parseAddresses('[A, B; C, D] X Univ, Y; [E, F] Z Univ');
check('一個地址對應多位作者', ad['A, B'][0] === 'X Univ, Y' && ad['C, D'][0] === 'X Univ, Y' && ad['E, F'][0] === 'Z Univ', ad);
console.log('比對分級與採計規則');
const T = [{ id: 't1', zh: '王示範', en: 'Wang, Shih-Fan', include: true }];
const rec = (ut, names, addr) => ({ 'UT (Unique WOS ID)': ut, 'Author Full Names': names, 'Addresses': addr, 'Article Title': 'x', 'Source Title': 'J', 'Document Type': 'Article', 'Publication Year': '2025', 'ISSN': '1078-8956', 'eISSN': '', 'DOI': '' });
const R = C.matchPapers(T, [
  rec('U1', 'Wang, Shih-Fan; Lee, A', '[Wang, Shih-Fan; Lee, A] Demo Univ, Taichung'),
  rec('U2', 'Wang, Shih-Fan; Lee, A', '[Wang, Shih-Fan] Natl Hosp, Taipei; [Lee, A] Demo Univ, Taichung'),
  rec('U3', 'Wang, Shih-Fan; Lee, A', '[Wang, Shih-Fan] Univ Elsewhere, Boston; [Lee, A] Univ Elsewhere, Boston'),
  rec('U4', 'Wang, Shih-Fan; Lee, A', '[Lee, A] Demo Univ, Taichung'),
  rec('U1', 'Wang, Shih-Fan', '[Wang, Shih-Fan] Demo Univ'),   // 重複 UT 只算一次
], 'Demo Univ');
const tier = ut => (R.find(r => r.ut === ut) || {}).tier;
check('確定掛本校 = 0', tier('U1') === C.TIER.YES);
check('疑似漏掛 = 1', tier('U2') === C.TIER.SUSPECT);
check('同名他人 = 2', tier('U3') === C.TIER.OTHER);
check('無法判定 = 3', tier('U4') === C.TIER.UNKNOWN);
check('同一 UT 不重複', R.length === 4, R.length);
const cnt = d => R.filter(r => C.counted(r, d)).map(r => r.ut).sort().join();
check('預設：確定與疑似採計，其餘不採計', cnt({}) === 'U1,U2', cnt({}));
check('人工審核可覆寫預設', cnt({ 't1|U2': 'no', 't1|U4': 'yes' }) === 'U1,U4', cnt({ 't1|U2': 'no', 't1|U4': 'yes' }));
console.log('字母相同的不同人（回歸：曾使兩位教師互相灌水）');
const T2 = [{ id: 'a', zh: '甲', en: 'Chi-Yuan Li', include: true }, { id: 'b', zh: '乙', en: 'Yi-Chuan Li', include: true }, { id: 'c', zh: '丙', en: 'Wu, Cheng-Hsun', include: true }, { id: 'd', zh: '丁', en: 'Shen, Wu-Chung', include: true }];
const R2 = C.matchPapers(T2, [rec('V1', 'Li, Chi-Yuan', '[Li, Chi-Yuan] Demo Univ'), rec('V2', 'Li, Yi-Chuan', '[Li, Yi-Chuan] Demo Univ'), rec('V3', 'Wu, Cheng-Hsun', '[Wu, Cheng-Hsun] Demo Univ'), rec('V4', 'Shen, Wu-Chung', '[Shen, Wu-Chung] Demo Univ')], 'Demo Univ');
const who = ut => R2.filter(r => r.ut === ut).map(r => r.tid).join();
check('Chi-Yuan Li 只對到甲、Yi-Chuan Li 只對到乙', who('V1') === 'a' && who('V2') === 'b', [who('V1'), who('V2')]);
check('Wu, Cheng-Hsun 只對到丙、Shen, Wu-Chung 只對到丁', who('V3') === 'c' && who('V4') === 'd', [who('V3'), who('V4')]);
const R3 = C.matchPapers([{ id: 'x', zh: '同名一', en: 'Chia-Min Chung', include: true }, { id: 'y', zh: '同名二', en: 'Chia-Min Chung', include: true }], [rec('W1', 'Chung, Chia-Min', '[Chung, Chia-Min] Demo Univ')], 'Demo Univ');
check('英文完全相同的兩人無法區分，兩人都保留待人工確認', R3.length === 2, R3.length);
console.log('名單格式（官方名單：單位名稱含學院、欄名為職務名稱）');
const RT = C.rosterFromTable(C.parseDelimited('單位名稱,中文姓名,英文姓名,職務名稱\n醫學院生物科技學系,王甲,Wang Jia,兼任教授\n醫學院醫學系學士班,李乙,"Lee, Yi",臨床助理教授\n', ','));
check('讀到職稱', RT[0].title === '兼任教授' && RT[1].title === '臨床助理教授', RT.map(x => x.title));
check('從單位名稱拆出學院', RT[0].college === '醫學院' && RT[0].dept === '生物科技學系' && RT[1].dept === '醫學系學士班', RT.map(x => x.college + '/' + x.dept));
console.log('JCR 對照與彙總');
global.window = {}; eval(require('fs').readFileSync(require('path').join(__dirname, '../src/jcr_data.js'), 'utf8'));
const J = window.JCR_BUILTIN;
check('內建資料筆數合理（>30000）', Object.keys(J).length > 30000);
{ // app.html 內的縮小版展開後，必須與 src/jcr_data.js 逐筆相同
  const html = require('fs').readFileSync(require('path').join(__dirname, '../app.html'), 'utf8'); const code = html.match(/<script>\n(\(function\(\)\{const Q=[\s\S]*?)\n<\/script>/)[1];
  const w = {}; new Function('window', code)(w); const P = w.JCR_BUILTIN; const ks = Object.keys(J);
  check('縮小版期刊資料與原始資料逐筆相同', ks.length === Object.keys(P).length && ks.every(k => P[k] && P[k].length === 3 && P[k].every((v, i) => v === J[k][i])) && w.JCR_BUILTIN_INFO === window.JCR_BUILTIN_INFO, [ks.length, Object.keys(P).length]);
}
check('以 ISSN 查得期刊品質', (C.jcrLookup(R[0], J) || [])[1] === 'Q1');
const sum = C.summarize([{ id: 't1', zh: '王示範', dept: '系', title: '', en: 'Wang, Shih-Fan', include: true }], R, {}, J);
check('彙總：採計 2 篇、Q1 兩篇', sum[0]['採計篇數'] === 2 && sum[0]['Q1'] === 2, sum[0]);
check('彙總：待審核 = 疑似 + 無法判定 = 2', sum[0]['待審核'] === 2, sum[0]['待審核']);
console.log('JCR 多學科取最佳分區');
{
  const t = [['Journal name', 'ISSN', 'eISSN', '2024 JIF', 'JIF Quartile'], ['J A', '1111-1111', '2222-2222', '3.1', 'Q3'], ['J A', '1111-1111', '2222-2222', '3.1', 'Q1'], ['J B', '3333-3333', 'N/A', '1.0', 'Q2'], ['J B', '3333-3333', 'N/A', '1.0', 'Q4']];
  const r = C.parseJCRExport(t);
  check('同一檔內多學科取最佳分區（Q3、Q1 → Q1）', r.map['1111-1111'][1] === 'Q1' && r.map['2222-2222'][1] === 'Q1', r.map['1111-1111']);
  check('順序相反也取最佳（Q2、Q4 → Q2）', r.map['3333-3333'][1] === 'Q2', r.map['3333-3333']);
  check('ISSN 計數不重複', r.n === 3, r.n);
  const m = C.mergeJCRMaps({ '1111-1111': [3.1, 'Q2', ''] }, { '1111-1111': [3.1, 'Q4', ''], '4444-4444': [null, 'Q1', ''] });
  check('跨檔合併取最佳分區', m['1111-1111'][1] === 'Q2' && m['4444-4444'][1] === 'Q1', m);
  check('缺 JIF 時保留另一筆的 JIF', C.mergeJCR([null, 'Q1', ''], [2.5, 'Q3', 'Q2']).join() === '2.5,Q1,Q2');
}

{
  console.log('全大寫姓名與正常大小寫皆可比對');
  const T = [{ id: 'c1', zh: '王示範', en: 'Wang, Shih-Fan', include: true }, { id: 'c2', zh: '李大寫', en: 'LEE, CHI-YUAN', include: true }];
  const caps = (ut, names, addr) => rec(ut, names, addr);
  const rs = [
    caps('C1', 'WANG, SHIH-FAN', '[WANG, SHIH-FAN] DEMO UNIV, TAICHUNG'),
    caps('C2', 'Wang, Shih-Fan', '[Wang, Shih-Fan] Demo Univ, Taichung'),
    caps('C3', 'WANG, SHIHFAN', '[WANG, SHIHFAN] DEMO UNIV, TAICHUNG'),
    caps('C4', 'Lee, Chi-Yuan', '[Lee, Chi-Yuan] Demo Univ, Taichung'),
    caps('C5', 'LEE, CHI-YUAN', '[LEE, CHI-YUAN] DEMO UNIV, TAICHUNG'),
  ];
  const R = C.matchPapers(T, rs, 'Demo Univ');
  const hit = (id, ut) => R.some(r => r.tid === id && r.ut === ut && r.tier <= 1);
  check('全大寫作者比對到正常名冊', hit('c1', 'C1') && hit('c1', 'C2') && hit('c1', 'C3'), R.map(r => [r.tid, r.ut, r.tier]));
  check('名冊為全大寫也能比對正常大小寫作者', hit('c2', 'C4') && hit('c2', 'C5'));
  check('檢索式不受大小寫影響', JSON.stringify(C.buildQueries([{ ...T[0] }], { year: 2025 })) === JSON.stringify(C.buildQueries([{ ...T[0], en: 'WANG, SHIH-FAN' }], { year: 2025 })));
  check('全大寫與正常寫法的比對鍵相同', C.nameKey('CHEN, PEI-CHUN') === C.nameKey('Chen, Pei-Chun') && JSON.stringify(C.nameVariants('PEI-CHUN CHEN')) === JSON.stringify(C.nameVariants('Pei-Chun Chen')));
}

{
  console.log('不重複論文分區統計（Q1+Q2 不得大於總數）');
  const T = [{ id: 'a', zh: '甲', en: 'Wang, Shih-Fan', include: true }, { id: 'b', zh: '乙', en: 'Lee, A', include: true }];
  const mk = (ut, issn) => ({ ...rec(ut, 'Wang, Shih-Fan; Lee, A', '[Wang, Shih-Fan; Lee, A] Demo Univ, Taichung'), ISSN: issn });
  const rows = C.matchPapers(T, [mk('P1', '1111-1111'), mk('P2', '2222-2222'), mk('P3', '3333-3333')], 'Demo Univ');
  const jcr = { '1111-1111': [5, 'Q1', ''], '2222-2222': [2, 'Q2', ''] };
  const sum = C.summarize(T, rows, {}, jcr); const pq = C.paperQuartiles(rows, {}, jcr);
  check('兩位教師共同的 3 篇：篇次 6、不重複 3', sum.reduce((a, b) => a + b['採計篇數'], 0) === 6 && pq.total === 3, [sum.map(x => x['採計篇數']), pq]);
  check('不重複 Q1=1、Q2=1、無分區=1', pq.Q1 === 1 && pq.Q2 === 1 && pq.none === 1 && pq.q12 === 2 && pq.q12pct === '67%', pq);
  check('Q1+Q2 不大於總數', pq.q12 <= pq.total);
  check('各教師列加總為篇次（會大於不重複）', sum.reduce((a, b) => a + b.Q1 + b.Q2, 0) === 4);
}

{
  console.log('姓名前後順序（姓在前／姓在後）與姓名邊界');
  const has = (raw, x) => C.nameVariants(raw).includes(x);
  check('有逗號的名字也查反過來的順序', has('Chen, Pei-Chun', 'Pei-Chun, Chen') && has('Chen, Pei-Chun', 'Chen, Pei-Chun'));
  check('無逗號：西式與護照式兩種順序都查', has('Pei-Chun Chen', 'Chen, Pei-Chun') && has('Chen Pei-Chun', 'Chen, Pei-Chun') && has('Chen Pei-Chun', 'Pei-Chun, Chen'));
  check('三個詞：名字拆成兩詞或複姓都涵蓋', has('Pei Chun Chen', 'Chen, Pei-Chun') && has('Chen Pei Chun', 'Chen, Pei-Chun') && has('Ming Ou Yang', 'Ou Yang, Ming'));
  const t = (id, en) => ({ id, zh: id, en, include: true });
  const m = (en, author, addr) => C.matchPapers([t('x', en)], [rec('N1', author, addr || `[${author}] Demo Univ, Taichung`)], 'Demo Univ');
  check('逗號寫法、西式、護照式、全大寫都比對得到', ['Chen, Pei-Chun', 'Pei-Chun Chen', 'Chen Pei-Chun', 'CHEN PEI-CHUN'].every(en => ['Chen, Pei-Chun', 'Pei-Chun Chen', 'Chen Pei-Chun', 'Chen, Peichun'].every(a => m(en, a).length === 1 && m(en, a)[0].tier === 0)));
  check('作者把姓名前後對調也比對得到', m('Chen, Pei-Chun', 'Pei-Chun, Chen').length === 1);
  check('複姓與三字名', m('Ming Ou Yang', 'Ou Yang, Ming').length === 1 && m('Pei Chun Chen', 'Chen, Pei-Chun').length === 1);
  check('作者姓名含多餘逗號、空白連字號', m('Wang Chun-I', 'Wang, Chun-, I').length === 1 && m('Shen, Te-Chun', 'Shen, Te - chun').length === 1);
  check('字母相同但姓名切法不同＝不同人', m('Chun-Hsu Yao', 'Hsu, Yao-Chun').length === 0 && m('Chih-Ching Yen', 'Chen, Chih-Ying').length === 0 && m('Chi-Yuan Li', 'Lin, Chia-Yu').length === 0 && m('Chien, Yi-Chung', 'Chen, Chiu-Ying').length === 0);
  const w = m('Chang-Cheng Chang', 'Chang, Cheng-Chang');
  check('同姓、名字音節對調：降為疑似並標記', w.length === 1 && w[0].tier === 1 && w[0].nameWeak === true, w);
  check('姓不同、名字音節對調＝不比對', m('Chang-Ching Wei', 'Chang, Ching-Wei').length === 0);
}

{
  console.log('名字連寫時補上連字號寫法');
  const has = (raw, x) => C.nameVariants(raw).includes(x);
  check('ChunJu Chang → Chang, Chun-Ju', has('ChunJu Chang', 'Chang, Chun-Ju'));
  check('Chingju Lin → Lin, Ching-Ju', has('Chingju Lin', 'Lin, Ching-Ju'));
  check('Huang Yiping → Huang, Yi-Ping', has('Huang Yiping', 'Huang, Yi-Ping'));
  check('姓不會被拆成音節（Huang、Chuang、Chiang）', !C.nameVariants('Yiping Huang').some(x => /Hu-Ang/i.test(x)) && !C.nameVariants('Weiming Chuang').some(x => /Chu-Ang/i.test(x)) && !C.nameVariants('Weiming Chiang').some(x => /Chi-Ang/i.test(x)));
  check('已有連字號的名字不另外拆', C.nameVariants('Pei-Chun Chen').every(x => !/Pe-I/.test(x)));
}

{
  console.log('地址只寫縮寫 CMU, Taichung 也算本校');
  const AFF = 'China Med(?:ical)? Univ|Chinese Med Univ|China Med Coll|\\bCMUH?\\b[^;]*Taichung';
  const m = addr => C.matchPapers([{ id: 'x', zh: '甲', en: 'Kuo, Shu-Jui', include: true }], [rec('K1', 'Kuo, Shu-Jui', addr)], AFF);
  check('[Kuo, Shu-Jui] CMU, Taichung → 確定掛本校', m('[Kuo, Shu-Jui] CMU, Taichung, Taiwan')[0].tier === 0);
  check('CMUH, Taichung 也算', m('[Kuo, Shu-Jui] CMUH, Dept Orthoped, Taichung, Taiwan')[0].tier === 0);
  check('Carnegie Mellon 的 CMU 不算', m('[Kuo, Shu-Jui] CMU, Pittsburgh, PA USA')[0].tier !== 0);
  check('原本的寫法不受影響', m('[Kuo, Shu-Jui] China Med Univ Hosp, Taichung')[0].tier === 0);
}

{
  console.log('別名／疑似漏抓／0 篇核對');
  const mkr = (ut, full, abbr, addr) => ({ 'UT (Unique WOS ID)': ut, 'Author Full Names': full, 'Authors': abbr, 'Addresses': addr, 'Article Title': 'T' + ut, 'Source Title': 'J', 'Publication Year': 2025 });
  const t1 = { id: 'a1', zh: '郭書瑞', en: 'Kuo, Shu-Jui', include: true, dept: 'X' };
  const AFFR = 'China Med(?:ical)? Univ';
  const r1 = mkr('W1', 'Kuo, Shu-Jui Jerry; Chen, Ming', 'Kuo, SJJ; Chen, M', '[Kuo, Shu-Jui Jerry] China Med Univ Hosp, Taichung.; [Chen, Ming] Natl Taiwan Univ.');
  const r2 = mkr('W2', 'Kuo, Shu-Ray; Lin, A', 'Kuo, SR; Lin, A', '[Kuo, Shu-Ray] China Med Univ, Taichung.; [Lin, A] Natl Taiwan Univ.');
  const base = C.matchPapers([t1], [r1, r2], AFFR);
  check('拼法不同時不比對', base.length === 0, base.length);
  check('縮寫不相符不列疑似', C.findSuspects([t1], [r1, r2], AFFR, base).length === 0);
  const rS = mkr('W3', 'Kuo, Shu-Jun; Lin, A', 'Kuo, SJ; Lin, A', '[Kuo, Shu-Jun] China Med Univ, Taichung.; [Lin, A] Natl Taiwan Univ.');
  const sus = C.findSuspects([t1], [rS], AFFR, C.matchPapers([t1], [rS], AFFR));
  check('縮寫相符且本人地址含本校 → 疑似漏抓，並帶出實際拼法', sus.length === 1 && sus[0].found === 'Kuo, Shu-Jun', sus);
  const rO = mkr('W4', 'Kuo, Shu-Jun; Lin, A', 'Kuo, SJ; Lin, A', '[Kuo, Shu-Jun] Natl Taiwan Univ.; [Lin, A] China Med Univ.');
  check('本校地址在別人身上、本人非本校 → 不列', C.findSuspects([t1], [rO], AFFR, []).length === 0);
  t1.alias = 'Kuo, Shu-Jun; Kuo, S J';
  check('別名納入檢索寫法', C.teacherVariants(t1).includes('Kuo, Shu-Jun'));
  check('別名納入檢索式', C.buildQueries([t1], { year: 2025 })[0].query.includes('"Kuo, Shu-Jun"'));
  const m = C.matchPapers([t1], [rS], AFFR);
  check('加入別名後比對成功（確定掛本校）', m.length === 1 && m[0].tier === C.TIER.YES, m);
  check('已比對到就不再列疑似', C.findSuspects([t1], [rS], AFFR, m).length === 0);
  const t2 = { id: 'a2', zh: '林某', en: 'Lin, Chun-Chieh', include: true };
  const rL = mkr('W5', 'Lin, Chun-Chieh; Lin, Cheng-Chi', 'Lin, CC; Lin, CC', '[Lin, Chun-Chieh] China Med Univ.; [Lin, Cheng-Chi] China Med Univ.');
  check('已有採計論文的老師不做疑似檢查', C.findSuspects([t2], [rL], AFFR, C.matchPapers([t2], [rL], AFFR)).length === 0);
  const z = C.zeroCheckList([t1, t2], [{ '中文姓名': '郭書瑞', '採計篇數': 0 }, { '中文姓名': '林某', '採計篇數': 2 }], { year: 2025, docTypes: ['Article'], orgEn: 'China Medical University Taiwan' });
  check('0 篇核對清單只含 0 篇者，檢索式含年度與別名', z.length === 1 && z[0]['WoS檢索式'].includes('PY=2025') && z[0]['WoS檢索式'].includes('Kuo, Shu-Jun'), z);
  check('PubMed 連結帶入縮寫與本校（不含 Taiwan）', /pubmed\.ncbi\.nlm\.nih\.gov\/\?term=/.test(z[0]['PubMed連結']) && !/Taiwan/.test(decodeURIComponent(z[0]['PubMed連結'].split('term=')[1])), z[0]['PubMed連結']);
  const rt = C.rosterFromTable([['中文姓名', '英文姓名', '其他英文拼法'], ['郭書瑞', 'Kuo, Shu-Jui', 'Kuo, Shu-Jun']]);
  check('名單可匯入「其他英文拼法」欄', rt[0].alias === 'Kuo, Shu-Jun', rt[0]);
}

{
  console.log('貢獻順位歸屬');
  const rp = C.parseReprint('Lin, CC (corresponding author), China Med Univ, Dept Med, 91 Hsueh Shih Rd, Taichung, Taiwan.; Wang, XM; Li, Y (corresponding author), Natl Taiwan Univ, Taipei, Taiwan.; Lin, CC (corresponding author), Asia Univ, Taichung, Taiwan.');
  check('解析通訊作者欄（多位、一組多人、同人多地址）', rp.map(x => x.name).join('|') === 'Lin, CC|Wang, XM|Li, Y|Lin, CC' && rp[1].addr.startsWith('Natl Taiwan Univ'), rp);
  check('舊格式 (reprint author)', C.parseReprint('Kuo, SJ (reprint author), China Med Univ, Taichung, Taiwan.')[0].name === 'Kuo, SJ');
  check('空白欄位', C.parseReprint('').length === 0 && C.parseReprint(undefined).length === 0);
  const AF = 'China Med Univ', cmu = 'China Med Univ, Taichung, Taiwan';
  const T = [['a', '甲', 'Lin, Chun-Chieh'], ['b', '乙', 'Wang, Xiao-Ming'], ['c', '丙', 'Chen, Yi-Hua'], ['d', '丁', 'Wu, Mei-Li']].map(x => ({ id: x[0], zh: x[1], en: x[2], include: true, dept: 'D', title: '' }));
  let k = 0; const rec = (full, ab, RP) => ({ 'UT (Unique WOS ID)': 'WOS:' + (++k), 'Author Full Names': full.join('; '), 'Authors': ab.join('; '), 'Reprint Addresses': RP, 'Addresses': `[${full.join('; ')}] ${cmu}`, 'Article Title': 'T', 'Source Title': 'J', 'Publication Year': 2025, DOI: '' });
  const A4 = ['Smith, John', 'Lin, Chun-Chieh', 'Wang, Xiao-Ming', 'Chen, Yi-Hua'], B4 = ['Smith, J', 'Lin, CC', 'Wang, XM', 'Chen, YH'];
  const run = (r, o, dec) => { const L = [].concat(r); const rows = C.matchPapers(T, L, AF); return { rows, a: C.attribute(rows, L, dec || {}, o) }; };
  const win = x => { const w = x.a.papers[0].winner; return w.tid + ':' + w.role; };
  const cor = n => `${n} (corresponding author), ${cmu}.`;
  check('通訊作者優先於作者順序', win(run(rec(A4, B4, cor('Chen, YH')))) === 'c:corr');
  check('通訊作者非本院教師 → 依作者順序', win(run(rec(A4, B4, cor('Smith, J')))) === 'a:nth');
  check('兩位通訊作者：第一位為通訊作者，其餘為相同貢獻', (x => win(x) === 'c:corr' && x.a.papers[0].cands[1].tid === 'b' && x.a.papers[0].cands[1].role === 'cocorr')(run(rec(A4, B4, cor('Chen, YH') + '; ' + cor('Wang, XM')))));
  const r1 = rec(['Lin, Chun-Chieh', 'Wang, Xiao-Ming', 'Chen, Yi-Hua', 'Smith, John'], ['Lin, CC', 'Wang, XM', 'Chen, YH', 'Smith, J'], cor('Smith, J')); const u1 = r1['UT (Unique WOS ID)'];
  check('第一作者優先於相同貢獻於第一作者', (x => win(x) === 'a:first' && x.a.papers[0].cands[1].role === 'cofirst' && x.a.papers[0].cands[2].role === 'nth')(run(r1, { equal: { [u1]: [0, 1] } })));
  check('相同貢獻於通訊作者優先於第一作者', win(run(r1, { equal: { [u1]: [2, 3] } })) === 'c:cocorr');
  const full = run(r1, { roles: { ['b|' + u1]: 'cocorr', ['c|' + u1]: 'cofirst' } }).a.papers[0].cands.map(c => c.tid + ':' + c.role).join(',');
  check('完整順位：相同通訊 → 第一 → 相同第一', full === 'b:cocorr,a:first,c:cofirst', full);
  check('相同貢獻於第一作者優先於第二作者', win(run(rec(['Smith, John', 'Lin, Chun-Chieh', 'Wang, Xiao-Ming'], ['Smith, J', 'Lin, CC', 'Wang, XM'], cor('Smith, J')), { roles: { ['b|WOS:' + k]: 'cofirst' } })) === 'b:cofirst');
  check('人工指定「僅依作者順序」可取消通訊作者', (() => { const r = rec(A4, B4, cor('Chen, YH')); return win(run(r, { roles: { ['c|' + r['UT (Unique WOS ID)']]: 'pos' } })) === 'a:nth'; })());
  check('判為非本人者不參與歸屬', (() => { const r = rec(A4, B4, cor('Chen, YH')); return win(run(r, {}, { ['c|' + r['UT (Unique WOS ID)']]: 'no' })) === 'a:nth'; })());
  check('不連續的相同貢獻標記不自行推定，並提醒', (x => win(x) === 'a:first' && x.a.papers[0].flags.some(f => f.includes('PubMed')))(run(r1, { equal: { [u1]: [0, 2] } })));
  const amb = rec(['Lin, Cheng-Chi', 'Lin, Chun-Chieh', 'Wang, Xiao-Ming'], ['Lin, CC', 'Lin, CC', 'Wang, XM'], cor('Lin, CC'));
  check('通訊作者縮寫相同且地址相同 → 提醒', run(amb).a.papers[0].flags.some(f => f.includes('縮寫相同')));
  amb['Addresses'] = `[Lin, Cheng-Chi] Natl Taiwan Univ, Taipei, Taiwan; [Lin, Chun-Chieh; Wang, Xiao-Ming] ${cmu}`;
  check('通訊作者縮寫相同但地址不同 → 以地址區分', (x => win(x) === 'a:corr' && !x.a.papers[0].flags.length)(run(amb)));
  const none = rec(A4, B4, ''); check('沒有通訊作者資料 → 提醒', run(none).a.papers[0].flags.some(f => f.includes('沒有通訊作者資料')));
  const many = [rec(A4, B4, cor('Chen, YH')), rec(A4, B4, cor('Wang, XM')), rec(A4, B4, cor('Smith, J')), none, r1]; const mm = run(many);
  const S1 = C.summarize(T, mm.rows, {}, {}, mm.a), S0 = C.summarize(T, mm.rows, {}, {}); const add = (S, f) => S.reduce((a, b) => a + b[f], 0);
  check('歸屬後各教師加總＝不重複論文數', add(S1, '採計篇數') === 5 && add(S1, '採計篇數') === C.paperQuartiles(mm.rows, {}, {}).total, S1);
  check('原本的計法不變（各自計算 15 篇次），參與篇數一致', add(S0, '採計篇數') === 15 && add(S1, '參與篇數') === 15 && !('通訊' in S0));
  check('角色欄加總＝採計篇數', S1.every(x => x['通訊'] + x['同貢獻通訊'] + x['第一'] + x['同貢獻第一'] + x['其他順位'] === x['採計篇數']));
  const xml = `<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID Version="1">111</PMID><Article><ELocationID EIdType="doi" ValidYN="Y">10.1/ABC</ELocationID><AuthorList CompleteYN="Y"><Author ValidYN="Y" EqualContrib="Y"><LastName>Lin</LastName><ForeName>Chun-Chieh</ForeName><Initials>CC</Initials></Author><Author ValidYN="Y" EqualContrib="Y"><LastName>Wang</LastName><Initials>XM</Initials></Author><Author ValidYN="Y"><LastName>Chen</LastName><Initials>YH</Initials></Author><Author ValidYN="Y"><CollectiveName>Grp</CollectiveName></Author><Author ValidYN="Y"><LastName>Smith</LastName><Initials>J</Initials></Author></AuthorList></Article></MedlineCitation><PubmedData><ReferenceList><Reference><ArticleIdList><ArticleId IdType="doi">10.9/ref</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle></PubmedArticleSet>`;
  { const R = { 'Author Full Names': 'Aa, Bb; Wang, Shih-Fan; Lee, Yang-Pen; Lee, Yung-Ping; García, José M.' }; const L = (n, p) => JSON.stringify(C.locateAuthors(n, p, R));
    check('外部作者對位：姓名順序、連字號、重音不同也對得到', L(['Shih‐Fan Wang', 'Yang Pen Lee', 'Jose M Garcia'], [0, 1, 2]) === '{"idx":[1,2,4],"unmatched":[]}', L(['Shih‐Fan Wang', 'Yang Pen Lee', 'Jose M Garcia'], [0, 1, 2]));
    check('外部作者對位：縮寫相同且無法區分時不猜', L(['Y. P. Lee'], [0]) === '{"idx":[],"unmatched":["Y. P. Lee"]}', L(['Y. P. Lee'], [0]));
    check('外部作者對位：不存在的作者不硬對', L(['Totally Other'], [0]) === '{"idx":[],"unmatched":["Totally Other"]}');
    const rec = [{ 'UT (Unique WOS ID)': 'U', 'Author Full Names': 'Aa, Bb; Wang, Shih-Fan; Lee, Yang-Pen', 'Authors': '' }]; const rw = [1, 2].map(i => ({ id: 'r' + i, tid: 't' + i, ut: 'U', pos: (i + 1) + '/3', tier: C.TIER.YES }));
    const A = o => C.attribute(rw, rec, {}, o).papers[0];
    check('外部通訊作者決定歸屬', A({ corr: { U: { idx: [2], src: 'openalex' } } }).winner.id === 'r2' && A({}).winner.id === 'r1' && A({ corr: { U: { idx: [2], src: 'openalex' } }, roles: { r1: 'corr', r2: 'pos' } }).winner.id === 'r1');
    check('查過但查不到時列入需要確認', A({ corr: { U: { idx: [], src: 'openalex' } } }).flags.includes('查不到通訊作者，只依作者順序')); rec[0]['Reprint Addresses'] = 'Wang, Shih-Fan (corresponding author), X, Taiwan.';
    check('WoS 的通訊作者優先於外部來源', A({ corr: { U: { idx: [2], src: 'openalex' } } }).winner.src === 'wos'); }
  const pm = C.parsePubmed(xml); check('解析 PubMed 相同貢獻標記與 DOI', pm.length === 1 && pm[0].doi === '10.1/abc' && pm[0].authors.length === 4 && JSON.stringify(C.equalIndexes(pm[0], r1)) === '[0,1]', pm);
}

done();
