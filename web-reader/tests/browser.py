"""Shared local Chromium / WebKit launcher for the HTTPS test suite."""
import os
from pathlib import Path
import shutil


def browser(browser_type, local_spki=None):
    if browser_type.name == 'chromium':
        args=['--disable-background-networking']
        if local_spki:
            # Chromium's service-worker process needs explicit trust for the
            # transient loopback test certificate even in an isolated context.
            args.append('--ignore-certificate-errors-spki-list='+local_spki)
        return browser_type.launch(executable_path=shutil.which('chromium'),args=args)
    # The Linux WPE launcher resets LD_LIBRARY_PATH. Retain libraries from
    # a user-supplied sysroot without modifying the downloaded WebKit files.
    w = Path(browser_type.executable_path).parent / 'minibrowser-wpe'
    if (w / 'bin/MiniBrowser').exists() and os.getenv('LD_LIBRARY_PATH'):
        env = dict(os.environ, WEBKIT_EXEC_PATH=str(w / 'bin'),
                   WEBKIT_INJECTED_BUNDLE_PATH=str(w / 'lib'),
                   WEBKIT_INSPECTOR_RESOURCES_PATH=str(w / 'share'),
                   LD_LIBRARY_PATH=f"{w}/lib:{w}/sys/lib:" + os.environ['LD_LIBRARY_PATH'])
        return browser_type.launch(executable_path=w / 'bin/MiniBrowser', env=env)
    return browser_type.launch()
