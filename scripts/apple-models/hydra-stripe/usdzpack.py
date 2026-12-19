import sys, zipfile, struct
out=sys.argv[1]; entries=sys.argv[2:]   # name=path pairs, root layer first
with zipfile.ZipFile(out,'w',zipfile.ZIP_STORED) as z:
    for e in entries:
        name,path=e.split('=',1); data=open(path,'rb').read()
        zi=zipfile.ZipInfo(name,date_time=(2026,12,18,12,0,0)); zi.compress_type=zipfile.ZIP_STORED
        # data starts after the 30-byte local header, the name and the extra field: pad the extra field to 64-byte alignment
        off=z.fp.tell()+30+len(name.encode())
        pad=(64-(off+4)%64)%64
        zi.extra=struct.pack('<HH',0x1986,pad)+b'\0'*pad
        z.writestr(zi,data)
with zipfile.ZipFile(out) as z:
    for i in z.infolist():
        start=i.header_offset+30+len(i.filename.encode())+len(i.extra)
        print(i.filename,i.file_size,"data offset",start,"aligned",start%64==0,"stored",i.compress_type==0)
