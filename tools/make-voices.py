"""Records the game's voice packs with Kokoro, a free text-to-speech model (Apache 2.0). Only needed to change the voices.

Setup: pip install kokoro-onnx, install ffmpeg, and put kokoro-v1.0.onnx and voices-v1.0.bin from
https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0) in the current folder.
Run:   python3 tools/make-voices.py            records everything (slow): clips go to out/, packs to ui/voices/
       ONLY=t python3 tools/make-voices.py     records only one voice, here the commentator's
       python3 tools/make-voices.py names      records only the names of the virtual players and adds them to the packs
       python3 tools/make-voices.py common     records only the common names of tools/names.txt (ONLY works here too)
       python3 tools/make-voices.py Asha Ravi=ɹˈʌvi  adds the names of people at your table to ui/voices/local.bin: "Asha, your bid" and
                                               "Asha" in every voice. The part after = is optional and gives the sounds, when the spelling is read wrongly.
"""
import sys,os,json,struct,subprocess,numpy as np,onnxruntime as ort
from kokoro_onnx import Kokoro
# "0" to "5" are the virtual players (men 1 2 4 5, women 0 3). People get the others first: men 6 7, women 8 9 a b.
# Voice (a mix of two sounds smoother than one), accent, speed and pitch, picked so that they are as far apart as possible in pitch and colour. bm_daniel is left out: it adds a vowel after a final s ("passu").
V={"0":("af_heart","en-us",.92,1),"1":("am_fenrir","en-us",.92,1),"2":("am_onyx+am_michael","en-us",.9,1),"3":("af_sarah+af_alloy","en-us",.92,1),
   "4":("am_puck+am_eric","en-us",.93,1.08),"5":("bm_fable","en-us",.95,.92),"6":("am_echo+am_michael","en-us",.95,1),"7":("bm_george+bm_lewis","en-us",.98,1),
   "8":("af_bella","en-us",.92,1),"9":("af_aoede","en-us",.92,1.07),"a":("af_kore","en-us",.93,.93),"b":("af_aoede+af_nova","en-us",.93,.93),"t":("bf_emma+bf_lily","en-gb",.95,1)}
# What each voice calls itself, before it says a bid or a card. In sounds, since the English reading of the spelling is wrong for most of them.
NAMES={"0":("Valli","vˈʌli"),"1":("Murugan","mˈʊɾʊɡən"),"2":("Perumal","pˈɛɾʊmɑːl"),"3":("Selvi","sˈɛlviː"),"4":("Kathir","kˈʌðɪɹ"),"5":("Anbu","ˈʌnbuː")}
O=["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen"]
def w(n): return O[n] if n<19 else {2:"twenty",3:"thirty",4:"forty",5:"fifty"}[n//10]+("" if n%10==0 else "-"+O[n%10])
S=["Spades","Hearts","Clubs","Diamonds"]
def lines(v):
    if v=="t": return {"Your bid":"Your bid.","Voices on":"Voices on.",**{f"{t} wins the {x}":f"{t} wins the {x}." for t in("Red","Blue") for x in("hand","match")},
        # the commentary of the shared screen; names are put in front of "deals" and "takes"
        "New hand":"New hand.","deals":"deals.","That is a trump":"That's a trump.","doubled":"doubled!","takes 0":"takes the round, but no points.","takes 1":"takes one point.",**{f"takes {n}":f"takes {w(n)} points." for n in range(2,19)},
        "The bid is made":"The bid is made!","The bid has failed":"The bid has failed!","The score is level":"The score is level.",
        **{f"{t} plays":f"{t} plays" for t in("Red","Blue")},**{f"{n} {x}":f"{w(n)} {x.lower()}.".capitalize() for n in range(28,57) for x in S+["No trump"]},
        **{f"{t} needs {n} more":f"{t} needs only {w(n)} more." for t in("Red","Blue") for n in range(1,7)},**{f"{t} leads by {n}":f"{t} leads by {w(n)}." for t in("Red","Blue") for n in range(1,12)}}
    d={"Pass":"Pass!" if v=="9" else "Pass.","Double":"Double."} # voice 9 is clearer this way
    for n in range(28,57):
        for s in S: d[f"{n} {s}"]=f"{w(n)} {s.lower()}.".capitalize()
        d[f"{n} No trump"]=f"{w(n)}, no trump.".capitalize()
    for s in S: d[f"Plus 1 {s}"]=f"Plus one {s.lower()}."; d[f"Plus 2 {s}"]=f"Plus two {s.lower()}."; d[f"Plus 1 only {s}"]=f"Plus one only, {s.lower()}."
    for r,x in (("Jack","Jack"),("9","Nine"),("Ace","Ace"),("10","Ten"),("King","King"),("Queen","Queen")):
        for s in S: d[f"{r} of {s}"]=f"{x} of {s.lower()}."
    for n in range(5,19): d[f"{n} points for us"]=f"{w(n)} points for us.".capitalize()
    return d
def engine(th):
    o=ort.SessionOptions();o.intra_op_num_threads=th
    return Kokoro.from_session(ort.InferenceSession("kokoro-v1.0.onnx",o,providers=["CPUExecutionProvider"]),"voices-v1.0.bin")
def mp3(a,sr):
    a=a/max(1e-6,np.sqrt(np.mean(a**2)))*0.09; a=np.clip(a,-.98,.98).astype(np.float32)
    return subprocess.run(["ffmpeg","-v","error","-f","f32le","-ar",str(sr),"-ac","1","-i","-","-af","apad=pad_dur=0.05","-b:a","64k","-write_xing","0","-id3v2_version","0","-f","mp3","-"],input=a.tobytes(),capture_output=True,check=True).stdout
def pack(src,dst):
    ix={};b=b""
    for f in sorted(os.listdir(src)):
        if f.endswith(".mp3"): d=open(f"{src}/{f}","rb").read();ix[f[:-4]]=[len(b),len(d)];b+=d
    h=json.dumps(ix,separators=(",",":")).encode();open(dst,"wb").write(struct.pack("<I",len(h))+h+b);print(dst,len(ix),len(b))
def style(k,name): return np.mean([k.get_voice_style(n) for n in name.split("+")],axis=0)
def trim(a,sr,hush):
    """Ends a line on its final s, since the model sometimes adds a short vowel after it. hush: an s as in "pass", so nothing voiced may sound in it."""
    h=sr//100;f=np.fft.rfftfreq(3*h,1/sr);P=np.array([np.abs(np.fft.rfft(a[i:i+3*h]*np.hanning(3*h)))**2 for i in range(0,len(a)-3*h,h)])
    hiss=P[:,f>3000].sum(1);loud=np.where((hiss>.1*P.sum(1))&(P.sum(1)>1e-3*3*h))[0]
    if not len(loud) or len(a)-(loud[-1]+3)*h>(.7 if hush else .35)*sr: return a
    end=loud[-1]+3
    if hush:
        s=np.where(hiss>P.sum(1)*.5)[0];s=s[s>loud[-1]-30]
        if len(s):
            keep=s[hiss[s]>hiss[s].max()*.12];start=s[0]+2;end=max(keep[-1]+1,start+7)
            S=np.fft.rfft(a);F=np.fft.rfftfreq(len(a),1/sr);thin=np.fft.irfft(S*np.clip((F-1800)/800,0,1),len(a)) # the hiss without any hum
            mix=np.clip((np.arange(len(a))-start*h)/(2*h),0,1);a=a*(1-mix)+thin*mix
    a=a[:min(len(a),(end+2)*h)].copy();n=min(5*h,len(a));a[-n:]*=np.linspace(1,0,n);return a
def create(k,v,text,**o):
    """Speaks in voice v. A pitch other than 1 plays the sound faster or slower, spoken slower or faster to make up for it."""
    name,lang,speed,pitch=V[v];a,sr=k.create(text,voice=style(k,name),speed=speed/pitch,lang=lang,**o)
    return (a if pitch==1 else np.interp(np.arange(0,len(a)-1,pitch),np.arange(len(a)),a).astype(np.float32)),sr
def record(k,key,text,v,folder):
    os.makedirs(folder,exist_ok=True);f=f"{folder}/{key}.mp3"
    if not os.path.exists(f):
        a,sr=create(k,v,text)
        if text.rstrip(".").endswith("s"): a=trim(a,sr,text.rstrip(".").endswith(("ss","ts","us")))
        n=int(sr*.012);a=a.copy();a[:n]*=np.linspace(0,1,n);a[-n:]*=np.linspace(1,0,n)
        with open(f,"wb") as o: o.write(mp3(a,sr))
def unpack(f):
    if not os.path.exists(f): return {}
    b=open(f,"rb").read();n=struct.unpack("<I",b[:4])[0];return {t:b[4+n+a:4+n+a+l] for t,(a,l) in json.loads(b[4:4+n]).items()}
def add(f,clips):
    clips={**unpack(f),**clips};ix={};b=b""
    seen={}
    for t in sorted(clips):
        if clips[t] not in seen: seen[clips[t]]=[len(b),len(clips[t])];b+=clips[t] # other spellings of a name share its clip
        ix[t]=seen[clips[t]]
    h=json.dumps(ix,separators=(",",":"),ensure_ascii=False).encode();open(f,"wb").write(struct.pack("<I",len(h))+h+b);print(f,len(ix),len(b))
def said(k,v,sounds,rest=""):
    """A name as it is called out before an action: no silence around it, so that the action can follow at once."""
    a,sr=create(k,v,sounds+(","+rest if rest else ","),is_phonemes=True)
    h=sr//100;e=np.array([np.sqrt(np.mean(a[i:i+h]**2)) for i in range(0,len(a)-h,h)]);on=np.where(e>e.max()*.03)[0]
    a=a[max(0,on[0]-2)*h:(on[-1]+4)*h].copy();n=2*h;a[:h]*=np.linspace(0,1,h);a[-n:]*=np.linspace(1,0,n);return mp3(a,sr)
def common(k,v):
    """The names of tools/names.txt in voice v, under "~" and the spelling in small letters."""
    d={}
    for x in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"names.txt"),encoding="utf-8"):
        if x.strip() and x[0]!="#":
            n,_,sounds=x.strip().partition("=");c=said(k,v,sounds or k.tokenizer.phonemize(n.split(",")[0],"en-us"))
            for y in n.split(","): d["~"+y.lower()]=c
    return d
if __name__=="__main__":
    k=engine(int(os.environ.get("THREADS",0)));os.makedirs("ui/voices",exist_ok=True);names=sys.argv[1:]
    if names==["names"]:
        for v,(n,sounds) in NAMES.items(): add(f"ui/voices/{v}.bin",{n:said(k,v,sounds)})
        add("ui/voices/t.bin",{n:said(k,"t",x) for n,x in NAMES.values()})
    elif names==["common"]:
        for v in V:
            if os.environ.get("ONLY",v)==v: add(f"ui/voices/{v}.bin",common(k,v))
    elif names:
        for x in names:
            n,_,sounds=x.partition("=");sounds=sounds or k.tokenizer.phonemize(n,"en-us")
            add("ui/voices/local.bin",{f"{n}, your bid":said(k,"t",sounds," "+k.tokenizer.phonemize("your bid.","en-gb")),**{f"{v}|{n.lower()}":said(k,v,sounds) for v in V}})
    else:
        for v in V:
            if os.environ.get("ONLY",v)!=v: continue
            for key,text in lines(v).items(): record(k,key,text,v,f"out/{v}")
            pack(f"out/{v}",f"ui/voices/{v}.bin")
            add(f"ui/voices/{v}.bin",{n:said(k,v,x) for u,(n,x) in NAMES.items() if v in(u,"t")});add(f"ui/voices/{v}.bin",common(k,v))
