import re, subprocess, sys, time, xml.etree.ElementTree as ET
def adb(*args):
    return subprocess.check_output(['adb','shell',*map(str,args)])
w,h=map(int,re.findall(r'(\d+)x(\d+)',adb('wm','size').decode())[-1])
for label in ('Create a hostel','Create hostel'):
    for attempt in range(8):
        time.sleep(1)
        adb('uiautomator','dump','/sdcard/ui.xml')
        nodes=ET.fromstring(adb('cat','/sdcard/ui.xml')).iter('node')
        match=next((n for n in nodes if label in [n.get('text'),n.get('content-desc')]),None)
        if match is not None:
            x,y,r,b=map(int,re.findall(r'\d+',match.get('bounds')))
            if b>y and r>x and y<h*0.93:
                print('Tap',label)
                adb('input','tap',(x+r)//2,(y+b)//2)
                break
        adb('input','swipe',w//2,int(h*.8),w//2,int(h*.33),380)
    else:
        sys.exit('Could not tap '+label)
