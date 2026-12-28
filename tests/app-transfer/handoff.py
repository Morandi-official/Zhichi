from fixture import *
try:
 with sync_playwright() as pl:
  b=pl.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking','--disable-features=LocalNetworkAccessChecks','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1'])
  try:
   name='验收甲'
   p=device(b)
   p.locator('dialog input').fill('123')
   p.locator('dialog form button').click()
   assert p.locator('dialog input').input_value()=='123' and '核对' in p.locator('dialog [role=status]').inner_text()
   bind(p,'ZZZZ-ZZZZ-ZZZZ')
   p.wait_for_function("sessionStorage.got_denied==='2'&&!document.querySelector('dialog input').readOnly")
   p.wait_for_timeout(100)
   assert p.locator('dialog input').input_value()=='ZZZZ-ZZZZ-ZZZZ' and '未能绑定' in p.locator('dialog [role=status]').inner_text()
   assert p.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('ZZZZ')")
   code=invite(name)
   bind(p,code.lower(),dict(drop=1))
   accepted(p,name,2)
   assert p.evaluate("sessionStorage.got_recover==='2'")
   assert p.evaluate("code=>!JSON.stringify([localStorage,sessionStorage]).includes(code)",code)
   print('PASS validation, bad code + 4403, double submit, lost recover, reconnect, single redemption, first binding, empty cloud, real app main page')
   sand=fixture()
   p.evaluate("""s=>{window.sandFixture(s);let base='appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged';localStorage[base+'1']=JSON.stringify({levels_unlocked:4});localStorage[base+'2']='slot2-ok';window.dispatchEvent(new Event('cloud-save-now'))}""",sand)
   p.wait_for_function("JSON.parse(localStorage.duo_game_backup_v1||'{}').rev>=1")
   identity=p.evaluate("localStorage.duo_self")
   p.context.close()
   p=device(b);bind(p,invite(name),dict(failCloud=1))
   p.wait_for_function("document.querySelector('dialog [role=status]')?.innerText.includes('暂时无法核对')")
   assert p.locator('dialog input').is_hidden() and p.evaluate("!sessionStorage.save_write")
   p.locator('dialog button').first.click()
   accepted(p,name,1,2)
   assert p.evaluate("localStorage.duo_self")==identity
   assert p.evaluate("JSON.parse(localStorage['fixture-profile']).sand")==sand
   assert p.evaluate("""()=>{let base='appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged';return JSON.parse(localStorage[base+'1']).levels_unlocked===4&&localStorage[base+'2']==='slot2-ok'&&!sessionStorage.save_write}""")
   p.wait_for_timeout(800)
   assert p.evaluate("!sessionStorage.save_write&&sessionStorage.boot==='3'")
   print('PASS transfer, cloud read interruption and retry, identity, native sand, dual blade checkpoints, no empty overwrite')
   p.context.close()
   p=device(b);bind(p,invite('验收乙'),dict(failSave=1,blockReload=1))
   p.wait_for_function("document.querySelector('dialog [role=status]')?.innerText.includes('存储空间')")
   p.locator('dialog button').first.click()
   p.wait_for_function("document.querySelector('dialog [role=status]')?.innerText.includes('继续进入')")
   assert p.evaluate("sessionStorage.got_recover==='2'&&!sessionStorage.sent_inventory")
   p.locator('dialog button').first.click()
   p.wait_for_function("sessionStorage.sent_inventory>=1&&!document.querySelector('dialog[open]')")
   assert p.evaluate("sessionStorage.boot==='2'&&sessionStorage.invites==='1'&&sessionStorage.reopen==='2'&&JSON.parse(localStorage.duo_self).name==='验收乙'")
   print('PASS failed local write, retry without resending code, paused document restart, manual resume without killing app')
   p.context.close()
  except:
   if 'p' in vars():report(p)
   raise
  finally:b.close()
finally:
 proc.stdin.write('stop\n');proc.stdin.close();proc.wait(15)
