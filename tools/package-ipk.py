#!/usr/bin/env python3
"""Builds the webOS .ipk for Reel TV without the LG CLI.
An .ipk is an ar archive: debian-binary, control.tar.gz, data.tar.gz.
data.tar.gz holds usr/palm/applications/<app>, usr/palm/services/<service>, usr/palm/packages/<app>/packageinfo.json.
usage: python3 tools/package-ipk.py            -> dist/com.reeltv.app_<version>_all.ipk
"""
import io, json, os, tarfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR, SVC_DIR = os.path.join(ROOT, 'app'), os.path.join(ROOT, 'service')
info = json.load(open(os.path.join(APP_DIR, 'appinfo.json')))
APP, VER = info['id'], info['version']
SVC = APP + '.service'
NOW = int(time.time())


def add_dir(tar, name):
    t = tarfile.TarInfo(name); t.type = tarfile.DIRTYPE; t.mode = 0o755; t.mtime = NOW; t.uname = t.gname = 'root'; tar.addfile(t)


def add_bytes(tar, name, data, mode=0o644):
    t = tarfile.TarInfo(name); t.size = len(data); t.mode = mode; t.mtime = NOW; t.uname = t.gname = 'root'; tar.addfile(t, io.BytesIO(data))


def add_tree(tar, src, dest, size):
    add_dir(tar, dest)
    for base, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        rel = os.path.relpath(base, src)
        d = dest if rel == '.' else dest + '/' + rel.replace(os.sep, '/')
        if rel != '.':
            add_dir(tar, d)
        for f in sorted(files):
            if f.startswith('.'):
                continue
            data = open(os.path.join(base, f), 'rb').read(); size[0] += len(data)
            add_bytes(tar, d + '/' + f, data)


size = [0]
data_buf = io.BytesIO()
with tarfile.open(fileobj=data_buf, mode='w:gz', format=tarfile.GNU_FORMAT) as tar:
    for d in ['./usr', './usr/palm', './usr/palm/applications', './usr/palm/services', './usr/palm/packages']:
        add_dir(tar, d)
    add_tree(tar, APP_DIR, './usr/palm/applications/' + APP, size)
    add_tree(tar, SVC_DIR, './usr/palm/services/' + SVC, size)
    add_dir(tar, './usr/palm/packages/' + APP)
    pkginfo = {"app": APP, "id": APP, "loc_name": info['title'], "package_format_version": 2, "vendor": info['vendor'], "version": VER, "services": [SVC]}
    add_bytes(tar, './usr/palm/packages/%s/packageinfo.json' % APP, json.dumps(pkginfo, indent=2).encode())

control = ("Package: %s\nVersion: %s\nSection: misc\nPriority: optional\nArchitecture: all\nInstalled-Size: %d\n"
           "Maintainer: N/A <nomail@example.com>\nDescription: %s\nwebOS-Package-Format-Version: 2\nwebOS-Packager-Version: x.y.x\n") % (APP, VER, size[0], info['title'])
ctrl_buf = io.BytesIO()
with tarfile.open(fileobj=ctrl_buf, mode='w:gz', format=tarfile.GNU_FORMAT) as tar:
    add_dir(tar, '.')
    add_bytes(tar, './control', control.encode())


def ar_entry(name, data):
    h = name.ljust(16) + str(NOW).ljust(12) + '0'.ljust(6) + '0'.ljust(6) + '100644'.ljust(8) + str(len(data)).ljust(10) + '`\n'
    return h.encode() + data + (b'\n' if len(data) % 2 else b'')


ipk = b'!<arch>\n' + ar_entry('debian-binary', b'2.0\n') + ar_entry('control.tar.gz', ctrl_buf.getvalue()) + ar_entry('data.tar.gz', data_buf.getvalue())
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
out = os.path.join(ROOT, 'dist', '%s_%s_all.ipk' % (APP, VER))
open(out, 'wb').write(ipk)
print(out, len(ipk), 'bytes')
