import json, subprocess, os
R="/home/user/demo-video/raw"; m=json.load(open(f"{R}/marks.json"))
END=m["marks"][-1]["t"]
def concat(name):
    fr=m[name]; lines=[]
    for i,f in enumerate(fr):
        start=0 if i==0 else f["t"]
        nxt=fr[i+1]["t"] if i+1<len(fr) else END
        d=max(nxt-start,0.001)
        lines.append(f"file '{R}/{name}/{f['n']:05d}.jpg'\nduration {d:.3f}")
    lines.append(f"file '{R}/{name}/{fr[-1]['n']:05d}.jpg'")
    open(f"{R}/{name}.txt","w").write("\n".join(lines)+"\n")
    subprocess.run(["ffmpeg","-v","error","-y","-f","concat","-safe","0","-i",f"{R}/{name}.txt","-vf","fps=30,format=yuv420p,pad=ceil(iw/2)*2:ceil(ih/2)*2","-c:v","libx264","-crf","18",f"{R}/{name}.mp4"],check=True)
concat("view"); concat("popup")
caps=[(0.3,"Tab Session Saver, the real extension running in Chrome.  Left: its popup.  Right: a live view of Chrome's windows."),
(4.8,"A busy window: 21 tabs, 3 named tab groups and 1 pinned tab (local test pages, as this machine is offline)."),
(8.9,"Give the session a name and click Save window."),
(11.2,"Saved: 21 tabs, 3 groups and 1 pinned tab, with the group names and colours."),
(16.4,"Tabs lists every saved tab. Click one to reopen just that tab."),
(23.7,"Now close the whole window."),
(28.5,"The window is gone. Autosave also kept a copy, marked Autosaved."),
(34.8,"Open window brings it all back: same order, same groups and colours, same pinned tab."),
(42.4,"Search matches session names, tab titles and URLs."),
(48.3,"Rename a session in place."),
(52.0,"Delete a session, then Undo."),
(59.0,"Export saves every session as JSON, for backup or another computer.")]
os.makedirs(f"{R}/caps",exist_ok=True)
F="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"; FB="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
dt=[]
for i,(t,txt) in enumerate(caps):
    e=caps[i+1][0] if i+1<len(caps) else END
    p=f"{R}/caps/{i}.txt"; open(p,"w").write(txt)
    dt.append(f"drawtext=fontfile={F}:textfile={p}:fontsize=34:fontcolor=white:x=(w-tw)/2:y=1010:enable='between(t,{t},{e})'")
open(f"{R}/title.txt","w").write("Tab Session Saver  ·  EAG V4 Assignment 1")
fc=(f"color=c=0x17181b:s=1920x1080:d={END:.2f}:r=30[bg];"
    f"[0:v]scale=420:860[p];[1:v]scale=1340:-2[v];"
    f"[bg][p]overlay=60:110:shortest=1[a];[a][v]overlay=520:110:shortest=1[b];"
    f"[b]drawtext=fontfile={FB}:textfile={R}/title.txt:fontsize=38:fontcolor=white:x=60:y=40,"
    f"drawbox=x=0:y=990:w=1920:h=90:color=black@0.55:t=fill,"+",".join(dt)+"[out]")
subprocess.run(["ffmpeg","-v","error","-y","-i",f"{R}/popup.mp4","-i",f"{R}/view.mp4","-filter_complex",fc,"-map","[out]","-t",f"{END:.2f}","-c:v","libx264","-crf","20","-pix_fmt","yuv420p",f"{R}/main.mp4"],check=True)
card="/home/user/tab-sessions/docs/results-card.png"
subprocess.run(["ffmpeg","-v","error","-y","-i",f"{R}/main.mp4","-loop","1","-t","8","-i",card,"-f","lavfi","-t",f"{END+8:.2f}","-i","anullsrc=r=48000:cl=stereo",
 "-filter_complex","[1:v]scale=1920:1080,fps=30,format=yuv420p,setsar=1[c];[0:v]setsar=1,fps=30[m];[m][c]concat=n=2:v=1:a=0[v]",
 "-map","[v]","-map","2:a","-shortest","-c:v","libx264","-crf","20","-c:a","aac","-movflags","+faststart","/home/user/demo-video/tab-session-saver-demo-real.mp4"],check=True)
print("ok")
