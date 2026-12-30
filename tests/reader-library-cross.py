from pathlib import Path
f=Path(__file__).resolve().parent/'reader-library.py'
p='''        sys.path.insert(0,str(root/'web-reader'))
        import reader,engine,secrets,time
        lib=reader.Library(d,dict(users=[secrets.token_hex(32),secrets.token_hex(32)],links=secrets.token_hex(32)),engine)
        first=rpc()
        fromapp=lib.mobile(1,dict(revision=-1,state=first))
        print('Initial upload result',fromapp['revision'],fromapp['skipped'],len(fromapp['books']),len(fromapp['sources']))
        assert len(fromapp['books'])==3 and len(fromapp['sources'])==1,fromapp
        ss=lib.session(1)
        assert not lib.session(2)['state']['shelf']
        novel=next(x for x in ss['state']['shelf'] if x['name']=='b1')
        assert novel['position']==901 and novel['bookmarks'][0]['note']=='local'
        now=int(1000*time.time())
        novel.update(chapter=8,title='9',position=1002,updated=now)
        novel['bookmarks'][0]['note']='from web'
        lib.save(1,dict(revision=ss['revision'],state=ss['state']))
        otherSource=json.loads(json.dumps(safe).replace('novels.example.org','bookshop.example.net'))
        lib.add_rules(1,dict(rules=[otherSource]))
        web=lib.mobile(1,dict(revision=fromapp['revision'],state=first))
        assert web['skipped']==0 and len(web['sources'])==2,web
        second=rpc(prior=first,change=web)
        assert len(second['sources'])==2
        assert second['books'][0]['position']==1002 and second['books'][0]['bookmarks'][0]['note']=='from web',second
        db.execute('UPDATE books SET durChapterPos=3071,durChapterTime=? WHERE bookUrl=?',(now+1,url))
        db.execute("UPDATE bookmarks SET content='mobile notes' WHERE time=999")
        third=rpc()
        final=lib.mobile(1,dict(revision=web['revision'],state=third))
        latest=lib.session(1)
        novel=next(x for x in latest['state']['shelf'] if x['name']=='b1')
        assert novel['position']==3071 and novel['bookmarks'][0]['note']=='mobile notes',novel
        print('PASS SQLite/JVM -> native -> web -> native -> SQLite/JVM -> native -> web')
'''
s=f.read_text(); k=s.index('        db.execute(\"UPDATE book_sources SET header=')
s=s[:k]+p+s[k:].replace("assert rpc()['sources']==[]","assert [a['bookSourceUrl'] for a in rpc()['sources']]==[otherSource['bookSourceUrl']]")
exec(compile(s,str(f),'exec'),dict(__file__=str(f),__name__='__main__'))
