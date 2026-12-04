"""Install the reviewed public China collectors, or select an existing Jingwei workstation."""
import argparse
import hashlib
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import venv
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from pipeline.china_bridge import REVIEWED_ZIP_SHA256

PUBLIC_REPO = "https://github.com/linkbag/jingwei-macro.git"
COMMIT = "bc9d5aa21ab49715c23a81b22c288c3099d9ee6c"


def git(directory,*args):
    return subprocess.check_output(["git","-C",str(directory),*args],text=True).strip()


def checkout(directory):
    if not directory.exists():
        # A failed network fetch leaves no half-installed checkout at the target.
        with tempfile.TemporaryDirectory(dir=directory.parent) as temporary:
            project=Path(temporary)/"jingwei"
            project.mkdir()
            git(project,"init","--quiet")
            git(project,"remote","add","origin",PUBLIC_REPO)
            git(project,"fetch","--quiet","--depth","1","origin",COMMIT)
            git(project,"checkout","--quiet","--detach","FETCH_HEAD")
            if git(project,"rev-parse","HEAD")!=COMMIT:
                raise ValueError("The public commit does not match the reviewed version.")
            project.rename(directory)
    if (not (directory/".git").is_dir() or git(directory,"rev-parse","HEAD")!=COMMIT or
            git(directory,"status","--porcelain","--untracked-files=no")):
        raise ValueError("The managed checkout contains a different version or local edits. Select it with --existing to preserve your installation.")
    with (directory/"datasets"/"public-data.zip").open("rb") as bundle:
        if hashlib.file_digest(bundle,"sha256").hexdigest()!=REVIEWED_ZIP_SHA256:
            raise ValueError("The Jingwei archive differs from the reviewed public dataset.")


def prepare(directory):
    checkout(directory)
    envdir=directory/".venv"
    python=envdir/("Scripts/python.exe" if os.name=="nt" else "bin/python")
    if not python.is_file():
        venv.EnvBuilder(with_pip=True).create(envdir)
    run=[str(python),"-m","pip","--disable-pip-version-check"]
    available=subprocess.check_output([str(python),"-c",
        "from importlib.metadata import distributions; print('\\n'.join(d.metadata['Name'].lower()+'=='+d.version for d in distributions()))"],
        text=True).lower().splitlines()
    requirements=(directory/"requirements.txt").read_text(encoding="utf-8").lower().splitlines()
    missing=any(line.strip() and line.strip() not in available for line in requirements)
    if missing or subprocess.run([*run,"check"],stdout=subprocess.DEVNULL).returncode:
        subprocess.run([*run,"install","-r",str(directory/"requirements.txt")],check=True)
        subprocess.run([*run,"check"],check=True)
    # Native initialization verifies the ZIP and seeds only an absent ledger.
    env={**os.environ,"MACRO_DATA_DIR":str(directory/"data"),"MACRO_AI_DISABLED":"1"}
    subprocess.run([str(python),"-c","import store; store.init()"],cwd=directory,env=env,check=True)


def install(work,existing=None,use_public=False):
    work=Path(work).resolve()
    work.mkdir(parents=True,exist_ok=True)
    settings=work/"jingwei-settings.json"
    managed=work/"jingwei"
    with closing(sqlite3.connect(work/"jingwei-setup.sqlite3",timeout=60)) as lock:
        lock.execute("BEGIN IMMEDIATE")
        configured=existing or os.environ.get("JINGWEI_ROOT")
        if not configured and settings.is_file() and not use_public:
            configured=json.loads(settings.read_text(encoding="utf-8-sig")).get("root")
        if configured and not use_public:
            project=Path(configured).expanduser().resolve()
        else:
            project=managed
        if project==managed and existing is None:
            if managed.is_symlink() or getattr(managed,"is_junction",lambda:False)():
                raise ValueError("Select the linked installation explicitly with --existing PATH.")
            prepare(project)
        if not (project/"app.py").is_file() or not (project/"data"/"macro.sqlite3").is_file():
            raise ValueError("The selected installation needs app.py and data/macro.sqlite3. Use --existing PATH or --public.")
        # Set the unified workstation's selection only after the ledger is ready.
        with tempfile.NamedTemporaryFile(dir=work,mode="w",encoding="utf-8",delete=False) as staged:
            json.dump({"root":str(project)},staged,ensure_ascii=False)
            tmp=Path(staged.name)
        try:
            os.replace(tmp,settings)
        finally:
            tmp.unlink(missing_ok=True)
    return project


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    selection=parser.add_mutually_exclusive_group()
    selection.add_argument("--existing",type=Path,help="Use an existing installation and ledger without changing them.")
    selection.add_argument("--public",action="store_true",help="Select the managed public checkout even if another root is saved.")
    args=parser.parse_args()
    try:
        project=install(ROOT/".work",args.existing,args.public)
    except (OSError,ValueError,sqlite3.Error,subprocess.CalledProcessError) as error:
        parser.exit(1,f"China setup: {error}\n")
    print(f"China acquisition workspace ready: {project}\nStart or restart Civic Atlas and open the China collection console.")


if __name__=="__main__":
    main()
