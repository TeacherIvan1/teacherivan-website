"""Checks the packaged configuration and embedded web files before store submission."""

import argparse
import os
from pathlib import Path, PurePosixPath
import plistlib
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent.parent
MANIFEST_VALIDATOR = ROOT / 'reference-repos/app-store-compliance/scripts/validate-privacy-manifest.py'
ANDROID = '{http://schemas.android.com/apk/res/android}'
SECRET_NAME = re.compile(r'^(?:\.env(?:\.|$)|credentials.*\.json$)|\.(?:jks|keystore|p8|p12|key|pem)$', re.I)
SECRET_BYTES = re.compile(
    rb'AIzaSy[A-Za-z0-9_-]{33}|ghp_[A-Za-z0-9]{36}|sk-[A-Za-z0-9]{32,}'
    rb'|AKIA[0-9A-Z]{16}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----(?:\r?\n|\\n)[A-Za-z0-9+/=]{12,}'
)
LOCAL_BACKEND = re.compile(rb'https?://(?:localhost|127\.0\.0\.1):\d+')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def scan_assets(names, read):
    for name in names:
        require(not SECRET_NAME.search(PurePosixPath(name).name), f'Secret filename in {name}')
        require(not name.endswith('.mobileconfig'), f'Website installation profile bundled in {name}')
        if PurePosixPath(name).suffix.lower() in {'.js', '.html', '.json', '.xml', '.plist', '.css', '.svg', '.dex'}:
            content = read(name)
            require(not SECRET_BYTES.search(content), f'Credential pattern in {name}')
            if name.endswith(('.js', '.html')) and '/public/' in f'/{name}':
                require(not LOCAL_BACKEND.search(content), f'Local development address bundled in {name}')


def verify_android(args):
    require(args.bundletool and args.bundletool.is_file(), 'Pass --bundletool with the path to bundletool-all.jar')
    java = str(Path(os.environ['JAVA_HOME']) / 'bin' / 'java') if 'JAVA_HOME' in os.environ else 'java'
    command = [java, '-jar', str(args.bundletool)]
    subprocess.run([*command, 'validate', f'--bundle={args.artifact}'], check=True, stdout=subprocess.DEVNULL)
    raw = subprocess.check_output([*command, 'dump', 'manifest', f'--bundle={args.artifact}', '--module=base'])
    manifest = ET.fromstring(raw)
    require(manifest.get('package') == 'com.teacherivan.app', 'Unexpected Android package')
    require(int(manifest.get(ANDROID + 'versionCode', '0')) > 0 and manifest.get(ANDROID + 'versionName'), 'Missing release versions')
    sdk = manifest.find('uses-sdk')
    require(sdk is not None and int(sdk.get(ANDROID + 'targetSdkVersion', '0')) >= 36, 'Target API below 36')
    permissions = {node.get(ANDROID + 'name') for node in manifest.findall('uses-permission')}
    require({'android.permission.INTERNET', 'android.permission.RECORD_AUDIO'} <= permissions, 'Expected network and mic permissions')
    require('android.permission.POST_NOTIFICATIONS' not in permissions, 'Unexpected notification permission')
    application = manifest.find('application')
    require(application is not None and application.get(ANDROID + 'usesCleartextTraffic') == 'false', 'Cleartext traffic policy missing')
    with ZipFile(args.artifact) as bundle:
        entries = bundle.namelist()
        scan_assets(entries, bundle.read)
        require('base/assets/public/index.html' in entries, 'Bundled app entry point missing')
        config = bundle.read('base/assets/capacitor.config.json')
        require(b'https://teacherivan.com' not in config, 'Remote shell configured in Android bundle')
        native_libraries = [entry for entry in entries if entry.endswith('.so')]
        if native_libraries:
            raise ValueError('Native libraries require manual 16 KB ELF and APK alignment verification')
        signed = any(re.fullmatch(r'META-INF/[^/]+\.(?:RSA|DSA|EC)', item, re.I) for item in entries)
    if args.release:
        require(signed, 'Google Play requires an upload-signed AAB')
        jarsigner = str(Path(os.environ['JAVA_HOME']) / 'bin' / 'jarsigner') if 'JAVA_HOME' in os.environ else 'jarsigner'
        subprocess.run([jarsigner, '-verify', str(args.artifact)], check=True, stdout=subprocess.DEVNULL)
    print(f'Android bundle validated (package com.teacherivan.app, API {sdk.get(ANDROID + "targetSdkVersion")}, signed={signed}, 0 native libraries)')


def verify_ios(args):
    require(args.artifact.is_dir() and args.artifact.suffix == '.xcarchive', 'Pass an Xcode .xcarchive directory')
    apps = list(args.artifact.glob('Products/Applications/*.app'))
    require(len(apps) == 1, 'Expected one app in the archive')
    app = apps[0]
    info = plistlib.loads((app / 'Info.plist').read_bytes())
    require(info.get('CFBundleIdentifier') == 'com.teacherivan.app', 'Unexpected iOS bundle ID')
    require(info.get('CFBundleVersion') and info.get('CFBundleShortVersionString'), 'Missing release versions')
    require(info.get('NSMicrophoneUsageDescription'), 'Missing mic purpose string')
    require(info.get('DTSDKName', '').startswith('iphoneos') and int(info['DTSDKName'][8:].split('.')[0]) >= 26, 'iOS SDK below 26')
    require((app / 'public/index.html').is_file(), 'Bundled app entry point missing')
    for lang in ('en', 'es'):
        require((app / f'{lang}.lproj/InfoPlist.strings').is_file(), f'Missing {lang} permission strings')
    subprocess.run([sys.executable, str(MANIFEST_VALIDATOR), str(app / 'PrivacyInfo.xcprivacy')], check=True)
    scan_assets((file.relative_to(app).as_posix() for file in app.rglob('*') if file.is_file()),
                lambda name: (app / name).read_bytes())
    if args.release:
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    print('iOS archive configuration and packaged privacy manifest validated')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('platform', choices=['android', 'ios'])
    parser.add_argument('artifact', type=Path)
    parser.add_argument('--bundletool', type=Path)
    parser.add_argument('--release', action='store_true')
    args = parser.parse_args()
    (verify_android if args.platform == 'android' else verify_ios)(args)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
