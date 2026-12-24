from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import run
import time
import sys

start=time.monotonic()
root=Path(__file__).resolve().parents[1]
commands=[[sys.executable,'-I','-B','-X','utf8','tests/test_build.py'],['node','tests/search.js'],['node','tests/ui.js'],['node','tests/colors.js'],['node','tests/desktop.js'],['node','tests/add5.js'],[sys.executable,'-I','-B','-X','utf8','tests/test_excel_diff.py']]
commands.append(['node','tests/map.js'])
commands.append(['node','tests/map_ui.js'])
commands.append(['node','tests/quote.js'])
commands.append(['node','tests/plan.js'])
commands.append(['node','tests/quote_sheet.js'])
with ThreadPoolExecutor(max_workers=len(commands)) as pool:
    jobs=[pool.submit(run,cmd,cwd=root,check=True) for cmd in commands]
    for job in jobs:
        job.result()
print(f'全テスト合格 {time.monotonic()-start:.2f}秒')
