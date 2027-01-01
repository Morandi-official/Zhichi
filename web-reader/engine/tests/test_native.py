"""Optional host-JVM cross-check of the exact Android source filters."""
from pathlib import Path
import json
import os
import subprocess
import tempfile
import unittest

import engine
from .test_custom import BOOK, HOST, SID, example

HERE=Path(__file__).resolve().parent
APP=HERE.parents[2]/'android/src/cn/twoplay/arcade'
JARS=[Path(os.environ.get(k, '')) for k in ('ANDROID_JSON_JAR','ANDROID_JAR')]


@unittest.skipUnless(all(p.is_file() for p in JARS) and (APP/'ReaderLibrary.java').is_file(),
                     'requires Android ReaderLibrary source, ANDROID_JSON_JAR and ANDROID_JAR')
class AndroidParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp=HERE/'_work'
        temp.mkdir(exist_ok=True)
        cls.root=tempfile.TemporaryDirectory(dir=temp)
        cls.addClassCleanup(cls.root.cleanup)
        cls.cp=os.pathsep.join([cls.root.name,*map(str,JARS)])
        subprocess.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main',
                        '-proc:none','-encoding','UTF-8','-cp',cls.cp,'-d',cls.root.name,
                        APP/'ReaderLibrary.java',APP/'ReaderSeeds.java',HERE/'NativeRuleProbe.java'],
                        check=True,timeout=45)

    def probe(self,rows):
        values=[dict(rule=rule,url=url) for rule,url in rows]
        result=subprocess.run(['java','-Xmx64m','-Dfile.encoding=UTF-8','-cp',self.cp,
                               'cn.twoplay.arcade.NativeRuleProbe'],
                               input=''.join(json.dumps(v)+'\n' for v in values), text=True,
                               stdout=subprocess.PIPE,check=True,timeout=30)
        out=list(map(json.loads,result.stdout.splitlines()))
        self.assertEqual(len(values),len(out))
        return out

    def test_approved_import_roundtrip(self):
        cases=[example(),example(searchUrl='/search?q={{key}},{"charset":"gbk"}'),
               example(ruleContent={'content':'id.article@html'})]
        # Include real declarative syntax from the prior app, but route each
        # through the same untrusted-import gate as an ordinary custom source.
        cases.extend(engine._RULES.values())
        items=[]
        for raw in cases:
            try:
                item=engine.import_rule(raw)
            except engine.SourceError:
                continue
            if item['android']:
                items.append(item)
        self.assertGreater(len(items),5)
        results=self.probe((i['rule'],i['url']+'/book/42')for i in items)
        for i,r in zip(items,results):
            with self.subTest(name=i['name']):
                self.assertTrue(r['search'] and r['native'] and r['link'])
                self.assertEqual(engine.import_rule(r['project']),i)

    def test_unsupported_or_unsafe_rules_stay_off_native(self):
        cases=[
            example(ruleBookInfo={'init':'tag.main'}),
            example(ruleToc={'chapterList':'.toc a','chapterName':'text','chapterUrl':'value'}),
            example(ruleContent={'content':'#body@html||#text@text'}),
            example(ruleContent={'content':'$.items[0].content'}),
            example(ruleContent={'content':'//div[@id="body"]/text()'}),
            example(ruleContent={'content':'#body@html##广告'}),
            example(ruleContent={'content':'@css:article@html'}),
            example(searchUrl='/search,{"method":"POST","body":"q={{key}}"}')]
        items=[engine.import_rule(raw) for raw in cases]
        for i,r in zip(items,self.probe((i['rule'],BOOK)for i in items)):
            with self.subTest(item=i['rule']):
                # The server must never send archive-only syntax, even when
                # the native bridge might consider a plain JSONPath harmless.
                self.assertFalse(i['android'])
                if i['web']:
                    self.assertFalse(r['native'])

    def test_refuse_login_script_and_redirect_templates(self):
        templates=['/login?q={{key}}','/signin?q={{key}}','/admin?q={{key}}',
                   '/search?q={{key}}&token=abc','/search?q={{key}}&signature=x',
                   '/search?q={{key}}&url=somewhere','/search?q={{key}}&access_key=x',
                   'https://somewhere.example.org/?q={{key}}','https://127.0.0.1/search?q={{key}}',
                   '/search?q={{key}},{"webView":true}','/search?q={{key}}&a={{java.get()}}']
        for tpl,r in zip(templates,self.probe((example(bookSourceUrl=HOST,searchUrl=tpl),BOOK)for tpl in templates)):
            with self.subTest(tpl=tpl):
                self.assertFalse(r['search'] or r['native'])
                self.assertNotIn('project',r)
                self.assertRaises(engine.SourceError,engine.import_rule,example(searchUrl=tpl))

    def test_only_verified_same_source_can_supply_books(self):
        urls=[HOST+p for p in ['/login','/signin','/account','/user','/vip/1','/b/1?token=x',
              '/b?sign=x','/b?api_key=secret','/b?signature=x','/b?uid=7','/b?redirect_uri=x',
              '/b?url=https://another.example.org/b','/b?access_key=123','/b#frag',
              '/b?auth_key=x','/%6cogin','/%2e%2e/private','/%40js:foo']]
        urls.extend(['https://another.example.org/b','https://books.example.org.attacker.org/b',
                     'https://127.0.0.1/','https://u@books.example.org/b','http://books.example.org/b'])
        rule=engine.import_rule(example())['rule']
        for url,r in zip(urls,self.probe((rule,u)for u in urls)):
            with self.subTest(target=url):
                self.assertFalse(r['link'])
                self.assertRaises(engine.SourceError,engine.validate_link,SID,url,rule)

    def test_known_aliases_match_exactly(self):
        rows=[]
        for sid,aliases in engine._PEERS.items():
            for alias in aliases:
                url='https://'+alias+'/book/1'
                self.assertEqual(engine.validate_link(sid,url),url)
                rows.append((engine._RULES[sid],url))
        self.assertTrue(all(row['link'] for row in self.probe(rows)))
