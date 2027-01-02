"""Run after build:firefox with selenium, websocket-client and geckodriver on PATH.
Fresh profile, dead HTTP(S) proxy, local BiDi responses. No store account.
"""
import itertools
import json
import shutil
import threading
import time
from pathlib import Path

import websocket
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

root = Path("dist/firefox-mv2").resolve()
options = webdriver.FirefoxOptions()
options.add_argument("-headless")
options.set_capability("webSocketUrl", True)
options.set_preference("network.proxy.type", 1)
for protocol in ("http", "ssl"):
    options.set_preference("network.proxy." + protocol, "127.0.0.1")
    options.set_preference("network.proxy." + protocol + "_port", 1)

owned = ('<div id="global_actions"><span id="account_pulldown">Account</span></div>'
         '<div class="game_area_purchase_game"><div class="game_purchase_status">'
         '<span class="owned">In library</span></div></div>')
visits = []
writes = []
ids = itertools.count(1)


def send(method, **params):
    ws.send(json.dumps(dict(id=next(ids), method=method, params=params)))


def serve():
    try:
        while True:
            raw = ws.recv()
            if not raw:
                return
            event = json.loads(raw)
            params = event.get("params", {})
            if not params.get("isBlocked"):
                continue
            request = params["request"]
            if request["method"] != "GET":
                writes.append(request["method"])
                send("network.failRequest", request=request["request"])
                continue
            if "/app/" in request["url"]:
                visits.append(request["url"].split("/app/")[1].split("/")[0])
            send("network.provideResponse", request=request["request"], statusCode=200,
                 headers=[dict(name="Content-Type", value=dict(type="string", value="text/html"))],
                 body=dict(type="string", value=owned))
    except websocket.WebSocketConnectionClosedException:
        return


def js(code):
    return driver.execute_async_script("""
        const done=arguments[arguments.length-1];
        (async()=>{""" + code + """})().then(done,e=>done('ERROR '+e))""")


def verify(expected):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        state = js("""
          const {library,claimState}=await browser.storage.local.get(['library','claimState']);
          return [library?.map(g=>g.key).sort(),!!claimState?.active,claimState?.phase];
        """)
        if state[0] == expected and not state[1]:
            assert visits == expected and not writes, (visits, writes)
            return
        time.sleep(.25)
    raise AssertionError((state, visits, writes))


with webdriver.Firefox(service=Service(shutil.which("geckodriver")), options=options) as driver:
    ws = websocket.create_connection(driver.capabilities["webSocketUrl"], suppress_origin=True)
    send("session.subscribe", events=["network.beforeRequestSent"])
    send("network.addIntercept", phases=["beforeRequestSent"],
         urlPatterns=[dict(type="pattern", protocol="https", hostname="store.steampowered.com")])
    threading.Thread(target=serve, daemon=True).start()
    try:
        original = driver.current_window_handle
        driver.install_addon(str(root), temporary=True)
        wait = WebDriverWait(driver, 12)
        wait.until(lambda d: len(d.window_handles) == 2)
        driver.switch_to.window(next(w for w in driver.window_handles if w != original))
        wait.until(lambda d: d.current_url.startswith("moz-extension://") and d.current_url.endswith("/welcome.html"))
        wait.until(lambda d: d.find_element(By.CSS_SELECTOR, "a.donate").is_displayed())
        driver.switch_to.frame(driver.find_element(By.TAG_NAME, "iframe"))
        wait.until(lambda d: d.find_element(By.ID, "panel-settings").is_displayed())
        driver.find_element(By.CSS_SELECTOR, '[aria-label="Enable Steam"]').click()
        driver.switch_to.default_content()
        wait.until(lambda d: "1 store enabled" in d.find_element(By.CSS_SELECTOR, '[role="status"]').text)
        print("PASS Firefox first install, Donate and live store settings", flush=True)
        wait.until(lambda d: js("return !!(await browser.storage.local.get('installedVersion')).installedVersion") is True)
        assert js("""
          const {settings}=await browser.storage.local.get('settings');
          const current=['101','102'].map(key=>({key,title:'Game '+key,
            url:'https://store.steampowered.com/app/'+key+'/',platform:'steam'}));
          await browser.storage.local.set({settings:{...settings,autoClaim:false},enabled:{steam:true},
            loginState:{steam:true},games:{steam:{current,upcoming:[],fetchedAt:Date.now()}}});
          return true;
        """) is True
        driver.switch_to.frame(driver.find_element(By.TAG_NAME, "iframe"))
        driver.find_element(By.ID, "tab-games").click()
        wait.until(lambda d: d.find_element(By.XPATH, "//button[normalize-space(.)='Claim all']")).click()
        driver.switch_to.default_content()
        verify(["101", "102"])
        print("PASS Firefox Claim all, two already-owned fixtures", flush=True)
        assert js("""
          const bg=await browser.runtime.getBackgroundPage();
          const rows=['103','104'].map(id=>'<a class="search_result_row" href="https://store.steampowered.com/app/'+id+
            '/" data-price-final="0"><span class="discount_pct">-100%</span><span class="title">Test '+id+'</span></a>').join('');
          bg.fetch=async()=>new bg.Response('<div id="global_actions"><span id="account_pulldown">Account</span></div>'+
            '<div id="search_result_container">'+rows+'</div>');
          const {settings}=await browser.storage.local.get('settings');
          await browser.storage.local.set({settings:{...settings,autoClaim:true},gracePending:false});
          browser.alarms.create('lootclaimer-offline-retry',{when:Date.now()+1000});
          return true;
        """) is True
        verify(["101", "102", "103", "104"])
        wait.until(lambda d: len(d.window_handles) == 2)
        print("PASS Firefox scheduled queue, two more already-owned fixtures, no duplicate visits or leftover tasks")
    finally:
        ws.close()
