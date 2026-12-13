from playwright.sync_api import sync_playwright
import subprocess,os,tempfile
with tempfile.TemporaryDirectory() as d:
 env={**os.environ,'PORT':'3098','HOST':'127.0.0.1','PUBLIC_DEMO':'0','PAYMENT_PROVIDER':'mock','DB_PATH':d+'/test.sqlite'}
 proc=subprocess.Popen(['node','server/index.js','--offline'],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 try:
  print(proc.stdout.readline().decode(),flush=True)
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(viewport={'width':1440,'height':900});page.set_default_timeout(5000);errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.goto('http://127.0.0.1:3098');page.get_by_role('heading',name='Chill out.').wait_for();page.mouse.move(0,0);page.wait_for_timeout(5300);print('Carousel:',page.locator('.promo-copy h1').inner_text(),flush=True);assert 'Pure water' in page.locator('.promo-copy h1').inner_text();page.screenshot(path='v13-home.png');page.get_by_role('button',name='AC',exact=True).click();page.locator('.product').first.wait_for();card=page.locator('.product').first;print('card bounds:',card.bounding_box(),'actions:',card.locator('.productbuttons').evaluate('(n)=>getComputedStyle(n).visibility'),flush=True);card.hover();page.wait_for_timeout(1500);assert card.locator('.productbuttons').evaluate('(n)=>getComputedStyle(n).visibility')=='visible';assert card.locator('.motion-stage').evaluate('(n)=>Number(getComputedStyle(n).opacity)')==0;page.screenshot(path='v13-catalog.png');assert not errs,errs;print('Browser checks passed',flush=True);b.close()
 finally:proc.terminate();proc.wait()
