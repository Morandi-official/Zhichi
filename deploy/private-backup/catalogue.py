"""Build a root-only server index without moving any active state or credentials."""
from pathlib import Path
import os, re

def private(path):
    path.mkdir(mode=0o700, exist_ok=True)
    meta=path.lstat()
    if path.is_symlink() or not path.is_dir() or meta.st_uid or meta.st_mode&0o077:
        raise ValueError("unsafe directory")
    return path

def archive(src,pattern,sub):
    base=Path(src)
    target=private(private(base/'archive')/sub)
    count=0
    for f in base.iterdir():
        if not re.fullmatch(pattern,f.name) or f.is_symlink() or f.stat().st_uid:
            continue
        if not (f.is_dir() or f.is_file()):
            continue
        dest=target/f.name
        if not os.path.lexists(dest):
            f.rename(dest)
            count+=1
    print(sub,count)

def main():
    if os.getuid()!=0:
        raise SystemExit("root required")
    os.umask(0o077)
    index=private(Path('/opt/zhichi-data'))
    entries={
       '01-账户与游戏':('/var/lib/duo-arcade',{'用户与绑定':'members.sqlite','游戏存档':'saves.sqlite','沙画礼物':'sand-gifts.json'}),
       '02-阅读':('/var/lib',{'在线书架':'zhichi-reader'}),
       '03-应用与网盘':('/var/lib/duo-arcade',{'安装包':'admin-release','中转配置':'station.json'}),
       '04-监测':('/var/lib/duo-arcade',{'性能':'performance','沙画诊断':'sand-failures','管理审计':'admin-audit.json'}),
       '05-部署与回滚':('/',{'主服务':'opt/duo-arcade/current','阅读服务':'opt/zhichi-reader/current',
         '主服务快照':'var/backups/duo-arcade','阅读回滚':'opt/zhichi-reader/rollback',
         '备份程序':'opt/zhichi-vault','迁移前脚本':'var/backups/zhichi-reader'})
    }
    for category,(base,links) in entries.items():
        folder=private(index/category)
        for label,p in links.items():
            source=Path(base)/p
            if not source.exists():
                raise ValueError("missing source "+label)
            link=folder/label
            if not os.path.lexists(link):
                link.symlink_to(source)
            if not link.is_symlink() or link.readlink()!=source:
                raise ValueError("different link target")
    note=index/'目录说明.md'
    if not os.path.lexists(note):
        with note.open('x') as f:
            f.write("""# 智齿服务目录

此处为管理员索引。链接指向运行中的数据，不能把单个 SQLite 文件当作完整备份，也不要直接编辑或对外分享。

日常内容存放在 quark2/DAY TO DAY数据库。账户和游戏、阅读、私人阅读码、安装包分别存放在 quark2/智齿数据备份 下的独立目录。
系统服务与还原工具仍使用原路径。复制系统时要保留原始数据和权限，索引可重新生成。
""")
    print("index checked")

if __name__=='__main__':
    main()
