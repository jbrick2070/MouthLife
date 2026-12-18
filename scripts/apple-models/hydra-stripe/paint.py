import sys, numpy as np, bpy
args=sys.argv[sys.argv.index("--")+1:]; d,src,dst=args[0],args[1],args[2]
sys.path.insert(0,d); from common import *
P=np.load(d+"/pos.npy"); cov=np.load(d+"/cov.npy")>0.5
valid=np.abs(P).sum(-1)>1e-6          # baked texels, with a 3-texel margin
c=load(src); H,W,C=c.shape
o,pu,gr,hu=classes(c)
x,y,z=P[...,0],P[...,1],P[...,2]
def ss(e0,e1,v): t=np.clip((v-e0)/(e1-e0),0,1); return t*t*(3-2*t)
soft=0.003
# the band's radius around the hull at each azimuth (from the stripe that is there)
q=P[o&cov]; q=q[(q[:,2]>0.285)&(q[:,2]<0.315)]
cx,cy=q[:,0].mean(),q[:,1].mean()
bins=np.linspace(-np.pi,np.pi,37)
th_q=np.arctan2(q[:,1]-cy,q[:,0]-cx); r_q=np.hypot(q[:,0]-cx,q[:,1]-cy)
rb=np.array([np.median(r_q[(th_q>=bins[i])&(th_q<bins[i+1])]) for i in range(36)])
mid=(bins[:-1]+bins[1:])/2
ok=~np.isnan(rb); rb=np.interp(mid,np.concatenate([mid[ok]-2*np.pi,mid[ok],mid[ok]+2*np.pi]),np.concatenate([rb[ok],rb[ok],rb[ok]]))
print('BAND radius by angle',rb.round(3))
th=np.arctan2(y-cy,x-cx); r=np.hypot(x-cx,y-cy)
rband=np.interp(th,np.concatenate([mid-2*np.pi,mid,mid+2*np.pi]),np.concatenate([rb,rb,rb]))
dark_seam=c[...,:3].max(-1)<0.06
paintable=valid&~pu&~dark_seam&~(gr&(z>0.40))
# 1) the waist band, about twice as wide (0.02 -> 0.042), grown mostly upward so the teal under it stays
z0,z1=0.284,0.326
band=ss(z0-soft,z0+soft,z)*(1-ss(z1-soft,z1+soft,z))*((r-rband)<0.015)*((rband-r)<0.05)
# 2) a centre stripe over the top, nose to tail, from the band up, passing under the dome and tank
g=P[gr&cov]; g=g[g[:,2]>0.42]
dc=np.array([np.median(g[:,0]),np.median(g[:,1])])
for _ in range(3):
    gd=np.hypot(g[:,0]-dc[0],g[:,1]-dc[1]); near=g[gd<0.22]; dc=np.array([np.median(near[:,0]),np.median(near[:,1])])
gd=np.hypot(near[:,0]-dc[0],near[:,1]-dc[1]); print("DOME radial p50/80/90/95/99",np.percentile(gd,[50,80,90,95,99]).round(3))
dr=np.percentile(gd,90)
ring=np.hypot(x-dc[0],y-dc[1])<dr+0.022
half=0.026
top=(1-ss(half-soft,half+soft,np.abs(y-cy)))*ss(0.31-soft,0.31+soft,z)*(r<rband+0.005)*(~ring)
sel=valid&(np.abs(y-cy)<half)&(z>0.31)
print("TOP candidates",int(sel.sum()),"paintable",int((sel&paintable).sum()),"inside hull",int((sel&paintable&(r<rband+0.005)).sum()),"outside ring",int((sel&paintable&(r<rband+0.005)&~ring).sum()))
xs=x[sel&paintable&(r<rband+0.005)&~ring]; print("TOP x spread",np.percentile(xs,[0,10,50,90,100]).round(3) if len(xs) else None)
tail=valid&(np.abs(y-cy)<half)&(z>0.31)&(x>0.30)
print("TAIL all",int(tail.sum()),"paintable",int((tail&paintable).sum()),"inside",int((tail&paintable&(r<rband+0.005)).sum()),"z range",np.percentile(z[tail],[0,50,100]).round(3) if tail.sum() else None,"x range",np.percentile(x[tail],[0,50,100]).round(3) if tail.sum() else None)
tt=tail&~(r<rband+0.005); print("TAIL outside: r-rband",np.percentile((r-rband)[tt],[0,50,100]).round(3) if tt.sum() else None)
print("TAIL colours",np.median(c[tail][:,:3],0).round(3) if tail.sum() else None, "purple",int((tail&pu).sum()),"grey",int((tail&gr).sum()))
cs=c[sel&~paintable][:, :3]; print("TOP not paintable colours median",np.median(cs,0).round(3) if len(cs) else None, len(cs))
m=np.clip(np.maximum(band,top),0,1)*paintable
# keep the paint's own fine detail: the original's brightness against its local average
lum=c[...,:3]@np.array([0.299,0.587,0.114],dtype=np.float32)
def box(a,k):
    a=np.cumsum(np.pad(a,((k+1,k),(0,0)),mode='edge'),0); a=a[2*k+1:]-a[:-2*k-1]
    a=np.cumsum(np.pad(a,((0,0),(k+1,k)),mode='edge'),1); return a[:,2*k+1:]-a[:,:-2*k-1]
vm=valid.astype(np.float32)
avg=box(lum*vm,6)/np.maximum(box(vm,6),1e-3)
detail=np.clip(lum/np.maximum(avg,1e-3),0.86,1.06)
orange=np.array([0.863,0.412,0.086],dtype=np.float32)
new=c.copy()
paint=orange[None,None,:]*detail[...,None]
new[...,:3]=c[...,:3]*(1-m[...,None])+paint*m[...,None]
print("PAINTED texels",int((m>0.5).sum()),"was orange",int((o&valid).sum()),"dome",dc.round(3),round(float(dr),3),"centre",round(float(cx),3),round(float(cy),3))
out=bpy.data.images.new("new",W,H,alpha=(C==4)); out.colorspace_settings.name='Non-Color'
px=np.ones((H,W,4),dtype=np.float32); px[...,:C]=new[...,:C] if C>=3 else new
out.pixels[:]=px[::-1].ravel()
out.filepath_raw=dst; out.file_format='PNG'; out.save()
