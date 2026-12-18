import bpy, numpy as np
def load(path):
    im=bpy.data.images.load(path); im.colorspace_settings.name='Non-Color'
    w,h=im.size; a=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,im.channels)[::-1]
    return a
def classes(c):
    r,g,b=c[...,0],c[...,1],c[...,2]
    mx=c[...,:3].max(-1); mn=c[...,:3].min(-1); sat=(mx-mn)/np.maximum(mx,1e-4)
    orange=(r>0.55)&(r-b>0.35)&(g>0.2)&(g<0.65)&(r>g+0.15)
    purple=(b>g+0.12)&(r>g+0.08)
    grey=(sat<0.18)&(mx>0.25)
    dark=mx<0.08
    hull=(~orange)&(~purple)&(~grey)&(~dark)&(b>=r)   # navy, teal, azure paint
    return orange,purple,grey,hull
