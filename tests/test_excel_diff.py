from pathlib import Path
import sys
import tempfile
from shutil import copyfile, rmtree
from uuid import uuid4
import openpyxl

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import build

work=ROOT/'tests'/uuid4().hex
work.mkdir()
try:
    tempfile.tempdir=str(work)
    (work/'site').mkdir()
    copyfile(ROOT/'site/data.json',work/'site/data.json')
    excel=work/'changed.xlsx'
    copyfile(ROOT/'data/source/全誌FMカレンダー20261223.xlsx',excel)
    book=openpyxl.load_workbook(excel)
    cell=book['2026下']['L71']
    assert cell.value=='1/15(12/25)'
    cell.value='1/14(12/25)'
    book.save(excel)
    book.close()
    build.build(excel,ROOT/'data/source/guide/2026AG_all_1202-1.pdf','2026-12-23',work)
    changes=build.read(work/'reports/diff.md').splitlines()[1:]
    assert len(changes)==1,changes
    for name in ['くれよん江南・大口・扶桑版','くれよん岩倉・北名古屋版','くれよん清須・あま版']:
        assert name in changes[0],changes
    assert '2027-02' in changes[0] and '校了日 2027-01-15 → 2027-01-14（前倒し）' in changes[0],changes
    print('Excel一時コピー OK:',changes[0])
finally:
    rmtree(work)

