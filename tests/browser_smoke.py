"""Optional browser smoke test. Requires Python Playwright + Chromium; no production dependencies."""
from playwright.sync_api import sync_playwright
import subprocess,tempfile,os
from pathlib import Path
out=Path(os.environ.get('SCREENSHOT_DIR','docs/screenshots'));out.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory() as d:
 env={**os.environ,'PORT':'3098','HOST':'127.0.0.1','PUBLIC_DEMO':'0','PAYMENT_PROVIDER':'mock','DB_PATH':d+'/test.sqlite'}
 proc=subprocess.Popen(['node','server/index.js','--offline'],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 try:
  print(proc.stdout.readline().decode())
  with sync_playwright() as p:
   opts={'args':['--no-sandbox']}
   if os.environ.get('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
   b=p.chromium.launch(**opts)
   origin='http://127.0.0.1:3098'
   def make_page(**kwargs):return b.new_page(**kwargs)
   page=make_page(viewport={'width':1440,'height':1000});page.set_default_timeout(8000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(origin);page.get_by_role('heading',name='Air conditioners',exact=True).wait_for();page.get_by_role('button',name='Pause',exact=True).click();page.get_by_role('button',name='Show banner 2').click();page.get_by_role('heading',name='Refresh daily.',exact=True).first.wait_for();page.get_by_role('button',name='Show banner 1').click();page.get_by_text('Voltas 123INV Vertis Elite',exact=True).wait_for();page.screenshot(path=str(out/'home.png'),full_page=True)
   page.get_by_role('button',name='AC',exact=True).click();page.get_by_role('button',name='1 ton',exact=False).first.click();page.get_by_role('button',name='Voltas',exact=True).click();page.get_by_role('button',name='Choose rental plan').first.click();page.get_by_role('button',name='6 months').click();page.get_by_role('button',name='Add to bag').click();page.get_by_role('button',name='Bag · 1').click();page.get_by_role('button',name='Continue to checkout').click();page.get_by_label('Email',exact=True).fill('customer@rentedunga.demo');page.get_by_label('Password',exact=True).fill('CustomerDemo123!');page.get_by_role('dialog').get_by_role('button',name='Sign in',exact=True).click();page.get_by_label('Delivery PIN code').fill('600001');page.get_by_label('Demo delivery address').fill('123 Demo Street, Chennai');page.get_by_label('Simulate identity verification').check();page.get_by_label('I understand this is a test payment and no money will be charged.').check();page.get_by_role('button',name='Place demo order').click();page.get_by_text('My rentals',exact=True).wait_for();page.get_by_text('Confirmed',exact=True).first.wait_for();page.screenshot(path=str(out/'account.png'),full_page=True);page.get_by_role('button',name='Sign out').click();page.get_by_role('button',name='Sign in',exact=True).click();page.get_by_label('Email',exact=True).fill('admin@rentedunga.demo');page.get_by_label('Password',exact=True).fill('AdminDemo123!');page.get_by_role('dialog').get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Mark Dispatched').click();page.get_by_role('button',name='Mark Active').click();page.get_by_role('button',name='Mark Return requested').wait_for();page.screenshot(path=str(out/'admin.png'),full_page=True);page.get_by_role('button',name='Inventory',exact=True).click();page.get_by_role('button',name='Edit',exact=True).first.click();page.get_by_label('Available stock').fill('10');page.get_by_role('button',name='Save product').click();page.get_by_text('Product saved.').wait_for()
   mobile=make_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1);mobile.goto(origin);mobile.get_by_text('Voltas 123INV Vertis Elite',exact=True).wait_for();mobile.screenshot(path=str(out/'mobile.png'),full_page=True);assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors; print('Browser flow passed: catalogue, plans, cart, login, checkout, order view, admin dispatch/activate, inventory edit, mobile layout.');b.close()
 finally:proc.terminate();proc.wait()
