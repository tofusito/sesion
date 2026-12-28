"""Phone walkthrough of the fictional demo. Needs a fresh `python3 demo.py` on port 8798.

Run: python3 with_server.py --server "python3 demo.py" --port 8798 -- python3 demo/flow_test.py
"""
import json, sys
from playwright.sync_api import sync_playwright, expect

URL='http://127.0.0.1:8798'
errors=[]
expect.set_options(timeout=20000)

def watch(page):
    page.on('console',lambda m:m.type in ('error','warning') and errors.append(m.text))
    page.on('pageerror',lambda e:errors.append(str(e)))

def fits(page,label):
    wide=page.evaluate("""()=>[...document.querySelectorAll('html,.panel,.body,.actionbar')]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.tagName)""")
    assert not wide,f'{label}: horizontal overflow in {wide}'

def card(page,title):return page.locator('.card',has=page.locator('b',has_text=title))
def shot(page,name):page.wait_for_timeout(700);page.screenshot(path=f'docs/{name}.png')
def step(text):print('ok',text,flush=True)

with sync_playwright() as p:
    browser=p.chromium.launch()
    wide=browser.new_page(viewport={'width':1440,'height':900})
    watch(wide);wide.goto(URL)
    expect(wide.locator('.card').first).to_be_visible()
    fits(wide,'desktop');shot(wide,'desktop')
    wide.locator('.card').first.click();wide.wait_for_timeout(700);fits(wide,'desktop detail')
    wide.screenshot(path='/tmp/sesion-desktop-detail.png')
    step('desktop')

    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True)
    watch(page)
    posted=[]
    page.on('request',lambda r:r.method=='POST' and posted.append(json.loads(r.post_data)))
    page.goto(URL)
    expect(page.locator('.card')).to_have_count(15)
    expect(page.locator('p.free')).to_contain_text('1,1 TB')
    series=page.get_by_role('heading',name='Series',exact=True).bounding_box()
    assert series['y']<844-100,f'Series starts too low: {series}'
    fits(page,'shelves');shot(page,'mobile')
    step(f"two shelves, Series heading at y={series['y']:.0f} of 844")

    legend=page.get_by_role('list',name='Reparto del disco')
    legend.get_by_role('button',name='Series').focus();page.keyboard.press('Enter')
    expect(page.locator('.grid .card')).to_have_count(3)
    expect(legend.get_by_role('button',name='Series')).to_have_attribute('aria-pressed','true')
    legend.get_by_role('button',name='Series').click()
    expect(page.locator('.shelf')).to_have_count(2)
    page.get_by_role('button',name='Ver todas las películas').click()
    expect(page.locator('.grid .card')).to_have_count(12)
    fits(page,'grid')
    page.get_by_role('group',name='Tipo').get_by_role('button',name='Todo').click()
    step('filter from the disk legend (keyboard) and "Ver todas"')

    card(page,'Marea').click()
    dialog=page.get_by_role('dialog')
    expect(dialog.get_by_role('heading',name='Marea')).to_be_visible()
    expect(dialog.locator('.hero .slot')).to_be_visible()
    expect(dialog.locator('.flyer')).to_have_count(0)
    viewing=dialog.locator('.viewing')
    expect(viewing).to_contain_text('Disponible');expect(viewing).to_contain_text('Castellano');expect(viewing).to_contain_text('alineado')
    fits(page,'detail');shot(page,'detail')
    page.keyboard.press('Escape')
    expect(dialog).to_have_count(0)
    expect(card(page,'Marea')).to_be_focused()
    card(page,'Sierra').scroll_into_view_if_needed();card(page,'Sierra').click()
    expect(dialog.get_by_text('Falta 1 archivo registrado')).to_be_visible()
    # Closing while the poster is still in flight must leave nothing behind.
    dialog.get_by_role('button',name='Cerrar ficha').click()
    expect(dialog).to_have_count(0)
    card(page,'Orbita').click();page.keyboard.press('Escape')
    expect(dialog).to_have_count(0)
    step('detail opens and closes, focus returns, missing files stay visible, interrupted flight')

    for title,texts in {'Orbita':['Aún no aparece','Latino','incluido en el vídeo'],'Eco':['Sin español'],'Lumen':['desalineado'],
                        'Bruma':['sin comprobar'],'Faro':['Chino en 6, falta en 2']}.items():
        card(page,title).scroll_into_view_if_needed();card(page,title).click()
        for text in texts:expect(viewing).to_contain_text(text)
        page.keyboard.press('Escape');expect(dialog).to_have_count(0)
    page.get_by_role('combobox',name='Orden').select_option(label='Más recientes')
    expect(page.locator('.card').first).to_contain_text('hoy');fits(page,'recent')
    page.get_by_role('combobox',name='Orden').select_option(label='Más espacio')
    step('subtitles, Jellyfin and age: sheet, card and order')

    free=page.locator('p.free').inner_text()
    card(page,'Orbita').click()
    dialog.get_by_role('button',name='Simular borrado').click()
    expect(dialog.get_by_text('Archivos adicionales')).to_be_visible()
    expect(dialog.get_by_role('button',name='Confirmar en')).to_be_disabled()
    page.wait_for_timeout(700);page.screenshot(path='/tmp/sesion-confirm.png')
    dialog.get_by_role('button',name='Confirmar',exact=True).click()
    expect(dialog.get_by_text('Simulación completada')).to_be_visible()
    dialog.get_by_role('button',name='Cerrar',exact=True).click()
    expect(page.locator('.card')).to_have_count(14)
    expect(page.locator('p.free')).not_to_have_text(free)
    step('single removal: card leaves and the bar takes the next catalog')

    def choose(*titles):
        page.get_by_role('button',name='Hacer hueco').click()
        for t in titles:
            card(page,t).scroll_into_view_if_needed();card(page,t).click()
            expect(card(page,t)).to_have_attribute('aria-pressed','true')
    bar=page.get_by_role('complementary',name='Selección')
    choose('Marea','Umbral')
    expect(bar).to_contain_text('2 títulos');expect(bar).to_contain_text('ocupan 133 GB')
    page.evaluate('scrollTo(0,0)');page.wait_for_timeout(700);page.screenshot(path='/tmp/sesion-select.png')
    posted.clear()
    bar.get_by_role('button',name='Revisar',exact=True).click()
    expect(dialog.get_by_role('button',name='Confirmar en')).to_be_disabled()
    expect(dialog).to_contain_text('2 archivos adicionales')
    fits(page,'review');shot(page,'room')
    dialog.get_by_role('button',name='Simular 2 títulos').dblclick()
    expect(dialog.get_by_role('button',name='Parar')).to_be_visible()
    page.keyboard.press('Escape');page.keyboard.press('Escape')
    expect(dialog).to_have_count(1)
    expect(dialog.get_by_role('region',name='Borrados')).to_contain_text('Borrados: 2',timeout=30000)
    assert [b['action'] for b in posted]==['prepare','prepare','prepare','confirm','prepare','confirm'],posted
    dialog.get_by_role('button',name='Cerrar').click()
    expect(page.locator('.card')).to_have_count(12)
    expect(bar).to_have_count(0)
    step('two titles: review, one confirmation, strictly prepare then confirm, no double send, Escape blocked')

    # Conflict on the second title's execution prepare: the third must not be touched.
    calls={'prepare':0}
    def conflict(route):
        body=json.loads(route.request.post_data)
        if body['action']=='prepare':
            calls['prepare']+=1
            if calls['prepare']==5:return route.fulfill(json={'error':'conflict'})
        route.continue_()
    page.route('**/action',conflict)
    choose('Polar','Arena','Eco')
    posted.clear()
    bar.get_by_role('button',name='Revisar',exact=True).click()
    dialog.get_by_role('button',name='Simular 3 títulos').click()
    expect(dialog.get_by_text('La cola se ha parado')).to_be_visible(timeout=30000)
    expect(dialog.get_by_role('region',name='Borrados')).to_contain_text('Polar')
    expect(dialog.get_by_role('region',name='Sin tocar')).to_contain_text('Arena')
    expect(dialog.get_by_role('region',name='Sin tocar')).to_contain_text('Eco')
    keys=[(b['action'],b['key']) for b in posted]
    assert keys==[('prepare','3'),('prepare','4'),('prepare','5'),('prepare','3'),('confirm','3'),('prepare','4')],keys
    page.wait_for_timeout(700);page.screenshot(path='/tmp/sesion-stopped.png')
    dialog.get_by_role('button',name='Cerrar').click()
    expect(page.locator('.card')).to_have_count(11)
    page.unroute('**/action')
    step('conflict on the second title stops the queue; the third is never sent')

    # Excluded at review, "Parar" during the wait, and an unanswered confirm.
    def exclude(route):
        body=json.loads(route.request.post_data)
        if body['action']=='prepare' and body['title']=='Lumen':return route.fulfill(json={'error':'conflict'})
        route.continue_()
    page.route('**/action',exclude)
    choose('Arena','Eco','Lumen')
    bar.get_by_role('button',name='Revisar',exact=True).click()
    expect(dialog.get_by_role('heading',name='Quedan fuera')).to_be_visible()
    posted.clear()
    dialog.get_by_role('button',name='Simular 2 títulos').click()
    dialog.get_by_role('button',name='Parar').click()
    expect(dialog.get_by_role('region',name='Sin tocar')).to_contain_text('Sin tocar: 3')
    assert not [b for b in posted if b['action']=='confirm'],posted
    dialog.get_by_role('button',name='Cerrar').click()
    page.unroute('**/action')
    step('excluded title shown with its reason; "Parar" prevents the confirm')

    page.route('**/action',lambda r:r.abort() if json.loads(r.request.post_data)['action']=='confirm' else r.continue_())
    choose('Arena','Eco')
    posted.clear()
    bar.get_by_role('button',name='Revisar',exact=True).click()
    dialog.get_by_role('button',name='Simular 2 títulos').click()
    expect(dialog.get_by_role('region',name='Sin verificar')).to_contain_text('Arena')
    expect(dialog.get_by_role('region',name='Sin tocar')).to_contain_text('Eco')
    assert [b['action'] for b in posted].count('confirm')==1,posted
    dialog.get_by_role('button',name='Cerrar').click()
    expect(page.locator('.card')).to_have_count(11)
    page.unroute('**/action')
    aborted=[e for e in errors if 'ERR_FAILED' in e]
    for e in aborted:errors.remove(e)
    step('unanswered confirm: unverified, never retried')

    small=browser.new_page(viewport={'width':320,'height':640},reduced_motion='reduce')
    watch(small);small.goto(URL)
    expect(small.locator('.card').first).to_be_visible()
    fits(small,'320');small.screenshot(path='/tmp/sesion-320.png')
    small.locator('.card').first.click()
    expect(small.get_by_role('dialog').locator('.flyer')).to_have_count(0)
    small.wait_for_timeout(400);fits(small,'320 detail');small.screenshot(path='/tmp/sesion-320-detail.png')
    step('320 px with reduced motion')

    plain=browser.new_page(viewport={'width':390,'height':844})
    watch(plain)
    def readonly(route):
        data=route.fetch().json();del data['cleanup'];route.fulfill(json=data)
    plain.route('**/catalog.json',readonly);plain.goto(URL)
    expect(plain.get_by_text('Solo lectura')).to_be_visible()
    expect(plain.get_by_role('button',name='Hacer hueco')).to_have_count(0)
    plain.locator('.card').first.click()
    expect(plain.get_by_role('button',name='borr')).to_have_count(0)
    step('no cleanup in the catalog: no removal controls')
    late=browser.new_page(viewport={'width':390,'height':844})
    watch(late);late.clock.install();late.goto(URL)
    expect(late.locator('.card').first).to_be_visible()
    late.get_by_role('button',name='Hacer hueco').click()
    card(late,'Vega').scroll_into_view_if_needed();card(late,'Vega').click()
    def grown(route):
        data=route.fetch().json()
        for item in data['items']:
            if item['title']=='Vega':item['size']+=10**9
        route.fulfill(json=data)
    late.route('**/catalog.json',grown);late.clock.fast_forward(91000)
    chosen=late.get_by_role('complementary',name='Selección')
    expect(chosen.get_by_text('La biblioteca ha cambiado: Vega')).to_be_visible()
    expect(chosen).to_contain_text('ocupan 9 GB')
    expect(chosen.get_by_role('button',name='Revisar',exact=True)).to_be_disabled()
    chosen.get_by_role('button',name='Actualizar selección').click()
    expect(chosen).to_contain_text('ocupan 10 GB')
    step('a catalog refresh never changes the selection silently')

    chosen.get_by_role('button',name='Revisar',exact=True).click()
    late.clock.run_for(1000)
    sheet=late.get_by_role('dialog')
    expect(sheet).to_be_visible()
    late.clock.run_for(2000)
    late.clock.run_for(81000)
    expect(sheet).to_contain_text('Revisión caducada')
    expect(sheet.get_by_role('button',name='Simular')).to_have_count(0)
    step('the review expires at 80 s')

    for label,answer,section in (('different scope',{'token':'t','torrents':1,'requests':1,'extras':9},'Sin tocar'),
            ('partial',{'error':'partial'},'Sin verificar'),('unavailable',{'error':'unavailable'},'Sin verificar'),
            ('unknown answer',{},'Sin verificar')):
        other=browser.new_page(viewport={'width':390,'height':844});watch(other)
        seen=[]
        def fake(route):
            body=json.loads(route.request.post_data);seen.append(body['action'])
            if label=='different scope' and seen.count('prepare')==3:return route.fulfill(json=answer)
            if label!='different scope' and body['action']=='confirm':return route.fulfill(json=answer)
            route.continue_()
        other.route('**/action',fake);other.goto(URL)
        other.get_by_role('button',name='Hacer hueco').click()
        for t in ('Faro','Niebla'):card(other,t).scroll_into_view_if_needed();card(other,t).click()
        other.get_by_role('button',name='Revisar',exact=True).click()
        other.get_by_role('button',name='Simular 2 títulos').click()
        expect(other.get_by_role('region',name=section)).to_contain_text('Faro')
        expect(other.get_by_role('region',name='Sin tocar')).to_contain_text('Niebla')
        assert seen.count('confirm')==(0 if label=='different scope' else 1),(label,seen)
        other.close()
        step(f'queue stops on {label}')
    browser.close()

if errors:sys.exit('console: '+'\n'.join(errors))
print('PASS no console errors')
