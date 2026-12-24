#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 src/ 的原始碼合併成單一 HTML：python3 src/build.py  →  輸出到 repo 根目錄的 app.html。
App 打包（PyInstaller）使用根目錄的 app.html，所以修改 src/ 後必須重新執行本指令並一起提交。"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
subprocess.check_call([sys.executable, os.path.join(HERE, 'gen_i18n.py')])


def rd(n):
    return open(os.path.join(HERE, n), encoding='utf-8').read()


def _chk(k):
    r = (11 - sum(int(c) * (8 - i) for i, c in enumerate(k[:4] + k[5:8])) % 11) % 11
    return 'X' if r == 10 else str(r)


def _b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'
    o = ''
    for _ in range(5):
        n, r = divmod(n, 36)
        o = d[r] + o
    return o


def pack_jcr(js):
    """期刊品質資料縮小存放：JIF 與分區相同的 ISSN 合併成一組，ISSN 去掉可推算的檢查碼後以 36 進位固定 5 碼表示。
    第一次用到時才展開成 { "ISSN": [JIF, "Q1~Q4", "中科院分區"] }，內容與 src/jcr_data.js 完全相同（tests/test_core.js 逐筆核對）。"""
    m = re.fullmatch(r'window\.JCR_BUILTIN=(\{.*\});window\.JCR_BUILTIN_INFO=(".*");', js.strip(), re.S)
    data, qs, groups, raw = json.loads(m.group(1)), [], {}, {}
    for k, (f, q, z) in data.items():
        for x in (q, z):
            if x not in qs:
                qs.append(x)
        if re.fullmatch(r'\d{4}-\d{3}[\dX]', k) and _chk(k) == k[8]:
            groups.setdefault((f, q, z), []).append(_b36(int(k[:4] + k[5:8])))
        else:
            raw[k] = [f, q, z]
    body = ';'.join('%s,%d,%d,%s' % (json.dumps(f), qs.index(q), qs.index(z), ''.join(v)) for (f, q, z), v in groups.items())
    return ("""(function(){const Q=%s,R=%s;let P="%s",M=null;
Object.defineProperty(window,'JCR_BUILTIN',{configurable:true,get(){if(M)return M;M={};for(const g of P.split(';')){const a=g.split(','),v=[+a[0],Q[a[1]],Q[a[2]]],s=a[3];
for(let i=0;i<s.length;i+=5){const d=String(parseInt(s.substr(i,5),36)).padStart(7,'0');let t=0;for(let j=0;j<7;j++)t+=d[j]*(8-j);const c=(11-t%%11)%%11;M[d.slice(0,4)+'-'+d.slice(4)+(c===10?'X':c)]=v;}}
Object.assign(M,R);P=null;return M;}});})();
window.JCR_BUILTIN_INFO=%s;""" % (json.dumps(qs), json.dumps(raw), body, m.group(2)))


s = rd('app.html')
s = s.replace('<!--CORE-->', '<script>\n' + rd('core.js') + '\n</script>')
s = s.replace('<!--JCR-->', '<script>\n' + pack_jcr(rd('jcr_data.js')) + '\n</script>')
s = s.replace('<!--I18N-->', '<script>\n' + rd('i18n_data.js') + '\n</script>\n<script>\n' + rd('i18n.js') + '\nI18N.init();\n</script>')
for tag in ('<!--CORE-->', '<!--JCR-->', '<!--I18N-->'):
    assert tag not in s, tag
out = os.path.join(ROOT, 'app.html')
open(out, 'w', encoding='utf-8', newline='\n').write(s)
print('已寫入', out, len(s), '字元')
