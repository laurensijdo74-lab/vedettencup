"""Run actual WebKitGTK browser tests with a temporary local display/server.

Optional environment dependencies: MiniBrowser, Xorg with dummy driver,
ImageMagick import (screenshots only). No downloads or external servers.
Launch all processes here: the execution host may isolate loopback between
separate tool calls. Exit 77 means unavailable dependencies, not a pass.
"""
import argparse
import http.server
import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import threading
import time

parser = argparse.ArgumentParser()
parser.add_argument('--script', default='tests/integration-webkit.js')
parser.add_argument('--url', default='/qa-fixture')
parser.add_argument('--timeout', type=int, default=80)
args = parser.parse_args()
root = pathlib.Path(__file__).resolve().parents[1]
out = root / 'qa'
out.mkdir(exist_ok=True)
mini = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'
if not pathlib.Path(mini).exists() or not shutil.which('Xorg'):
    print('SKIP: optional WebKitGTK/Xorg dependencies unavailable')
    sys.exit(77)
conf = out / 'xorg-dummy.conf'
if not conf.exists():
    conf.write_text('''Section "ServerFlags"
 Option "AutoAddDevices" "false"
 Option "DontVTSwitch" "true"
EndSection
Section "Device"
 Identifier "dummy"
 Driver "dummy"
 VideoRam 256000
EndSection
Section "Monitor"
 Identifier "monitor"
 HorizSync 5.0-1000.0
 VertRefresh 5.0-200.0
 Modeline "1440x1000" 149.78 1440 1544 1696 1952 1000 1001 1004 1030
EndSection
Section "Screen"
 Identifier "screen"
 Device "dummy"
 Monitor "monitor"
 DefaultDepth 24
 SubSection "Display"
  Depth 24
  Modes "1440x1000"
 EndSubSection
EndSection
''')
report = {'browser':'WebKitGTK', 'finished':False}
display_num = 90
display = '127.0.0.1:' + str(display_num)

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(root), **k)

    def do_GET(self):
        if self.path.split('?')[0] == '/qa-fixture':
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(b'''<!doctype html><meta charset="utf-8"><title>Vedettencup browser integration</title>
<script src="/src/engine.js"></script><script src="/src/store.js"></script><script src="/src/qrcode.js"></script>
<body><h1>Vedettencup browser integration</h1><p>Temporary local test fixture.</p></body>''')
        else:
            super().do_GET()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin','*')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.send_header('Access-Control-Allow-Methods','POST, OPTIONS')
        self.end_headers()

    def do_POST(self):
        if self.path != '/qa-result':
            self.send_error(404)
            return
        data = json.loads(self.rfile.read(int(self.headers['content-length'])))
        if '_screenshot' in data:
            name = re.sub(r'[^A-Za-z0-9_-]', '', str(data['_screenshot']))
            if name and shutil.which('import'):
                tree = subprocess.run(['xwininfo','-display',display,'-root','-tree'],capture_output=True,text=True,timeout=5).stdout
                (out/'webkit-window-tree.txt').write_text(tree)
                windows = re.findall(r'(0x[0-9a-f]+).*\([^\n]*[Mm]ini[Bb]rowser[^\n]*\)',tree)
                target=windows[0] if windows else 'root'
                result = subprocess.run(['import','-display',display,'-window',target,str(out/(name+'.png'))],capture_output=True,timeout=15)
                print('SCREENSHOT',name,result.returncode,flush=True)
        elif data.get('progress'):
            print('PASS:',data['progress'],flush=True)
        else:
            report.update(data)
            report['finished']=True
            print('FINAL REPORT:',json.dumps(data,ensure_ascii=False),flush=True)
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin','*')
        self.end_headers()
        self.wfile.write(b'OK')

    def log_message(self, fmt, *a):
        if len(a)>1 and str(a[1]).startswith(('4','5')):
            print('HTTP:',fmt%a,flush=True)

server = http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base_url='http://127.0.0.1:'+str(server.server_address[1])
injected=out/'webkit-active-test.js'
injected.write_text('window.__VC_QA_REPORT_URL='+json.dumps(base_url+'/qa-result')+';\n'+(root/args.script).read_text())
xlog=(out/'webkit-display-stderr.txt').open('w')
blog=(out/'webkit-browser-stderr.txt').open('w')
x = subprocess.Popen(['Xorg',':'+str(display_num),'-config',str(conf),'-noreset','-nolisten','local','-nolisten','unix','-listen','tcp','-ac','-logfile',str(out/'webkit-display.log')],stdout=xlog,stderr=xlog)
browser = None
try:
    for i in range(50):
        try:
            s=socket.create_connection(('127.0.0.1',6000+display_num),timeout=.2)
            s.close()
            break
        except Exception:
            time.sleep(.1)
    browser=subprocess.Popen([mini,'--private','--full-screen','--user-script-at-end='+str(injected),args.url if args.url.startswith('file://') else base_url+args.url],
        env={**os.environ,'DISPLAY':display,'WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS':'1'},stdout=blog,stderr=blog)
    deadline=time.monotonic()+args.timeout
    while time.monotonic()<deadline and not report['finished'] and browser.poll() is None:
        time.sleep(.1)
    if not report['finished']:
        report['error']='Browser test did not report completion within timeout'
        report['exitCode']=browser.poll()
    (out/'webkit-report.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
finally:
    if browser:
        browser.terminate()
        try: browser.wait(timeout=5)
        except subprocess.TimeoutExpired: browser.kill();browser.wait()
    x.terminate()
    try:x.wait(timeout=5)
    except subprocess.TimeoutExpired:x.kill();x.wait()
    server.shutdown()
    xlog.close();blog.close()
if not report.get('ok'):
    print(json.dumps(report,indent=2,ensure_ascii=False))
    print((out/'webkit-browser-stderr.txt').read_text()[-3000:])
    sys.exit(1)
