"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    def ready():
        expect(L('#circle')).to_contain_text('49')
        expect(L('#start')).to_contain_text('17')
        expect(L('#rows tr')).to_have_count(47)
        expect(L('#results tr')).to_have_count(3)
        expect(L('#pitch')).to_contain_text('858.18')
        expect(L('#position')).to_contain_text('745.64')
        expect(L('#csv')).to_be_enabled()
        layout()

    def download(id):
        page.wait_for_timeout(180)
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="input" else click(id)
        return d.value.path().read_bytes()

    def verify(index,small=False):
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'input.json'
            f=Path(tmp)/'report.json'
            j.write_bytes(download('input'))
            f.write_bytes(download('report'))
            data=json.loads(f.read_bytes())
            assert data['job']==json.loads(j.read_bytes()) and data['selected']==index
            def cli(*args):
                return subprocess.check_output(['node','cli.mjs',*args],cwd=ROOT)
            assert cli('verify',j,f)==b'Verified\n'
            if index is not None:
                raw=download('csv')
                assert raw==cli('csv',j)
                assert len(raw.splitlines())==data['job']['marks']+1
                assert b',return,' in raw.splitlines()[-1]
                ring=data['job']['rings'][index]
                at=data['results'][index]['limited']['start']
                for row in data['rows']:
                    assert at==row['from'] and at not in ring['skip']
                    at=(at+row['spaces'])%ring['holes']
                    assert at==row['to']
                assert at==data['rows'][0]['from']
            if small:
                from reference import oracle
                actual={k:v for k,v in data.items() if k!='rows'}
                assert actual==oracle(data['job'])

    page.goto(url,wait_until='networkidle')
    ready()
    for lang in ('en','zh'):
        if w<=390:
            L('h1').tap()
        page.mouse.move(1,1)
        page.wait_for_timeout(250)
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)
        if lang=='en':
            if w<=390:
                L('#lang').tap()
            else:
                L('#lang').press('Enter')
            expect(L('h1')).to_have_text('分度头划线规划')
            layout()
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    click('lang')
    verify(2)
    L('#serve').press('Enter')
    expect(L('#spaces')).to_have_text('42')
    click('back')
    expect(L('#spaces')).to_have_text('41')
    L('#move').press('End')
    expect(L('#action')).to_have_text('Return only')
    expect(L('#landing')).to_contain_text('17')
    click('serve')
    L('#rows button').nth(2).click()
    expect(L('#move')).to_have_value('3')
    click('edit')
    L('#q').fill('900')
    click('apply')
    expect(L('#circle')).to_contain_text('43')
    click('edit')
    L('#rings').fill('21:21')
    click('apply')
    expect(L('#invalid')).to_contain_text('excluded')
    L('#rings').fill('21')
    L('#p').fill('0')
    L('#q').fill('0')
    click('apply')
    expect(L('#empty')).to_be_visible()
    expect(L('#csv')).to_be_disabled()
    expect(L('#rows tr')).to_have_count(0)
    click('edit')
    L('#marks').fill('7')
    click('apply')
    expect(L('#turns')).to_have_text('5')
    expect(L('#spaces')).to_have_text('15')
    expect(L('#chart rect').first).to_have_attribute('y','46')
    click('edit')
    L('#marks').fill('79')
    L('#rings').fill('17')
    L('#p').fill('1158')
    L('#q').fill('1296000')
    click('apply')
    expect(L('#empty')).to_be_visible()
    expect(L('#results')).to_contain_text('1158.004468')
    click('edit')
    L('#ratio').fill('1')
    L('#marks').fill('5')
    L('#rings').fill('13:0,1,2,5')
    L('#p').fill('160000')
    L('#q').fill('80000')
    click('apply')
    verify(0,True)
    click('edit')
    job=json.loads((ROOT/'evidence/benchmark.json').read_bytes())['stress']['job']
    for k,key in [('p','pitchLimit'),('q','positionLimit'),('ratio','ratio'),('marks','marks')]:
        L('#'+k).fill(str(job[key]))
    L('#rings').fill('\n'.join(str(r['holes'])+':'+','.join(map(str,r['skip'])) for r in job['rings']))
    click('apply')
    expect(L('#rows tr')).to_have_count(120)
    verify(5)
    layout()
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print("PASS",w,h,"EN ZH, cap switch, return, keyboard, CSV, report, invalid, maximum size, reload, console",flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/pitchdial/'
        else:
            stage=Path(temp)/'pitchdial'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/pitchdial/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/rosette.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Example unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/rosette.json')
            p.reload()
            expect(p.locator('#spaces')).to_have_text("41")
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
