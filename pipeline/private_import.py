"""Search and import official Census ACS cells into the workstation without AI."""
import argparse
import json
import uuid
from pathlib import Path

from . import release
from .private_copilot import ResearchTurn
from .private_store import Store


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--private-dir", type=Path, default=release.WORK/"private-research")
    parser.add_argument("--offline", action="store_true", help="Replay previously acquired files and verify their checksums.")
    commands = parser.add_subparsers(dest="action", required=True)
    search = commands.add_parser("search", help="Search published table definitions by topic, table or variable code.")
    search.add_argument("query")
    search.add_argument("--year", type=int)
    collect = commands.add_parser("import", help="Fetch, verify and save an exact variable for selected places and editions.")
    collect.add_argument("variable")
    collect.add_argument("--geography", nargs="+", required=True, help="Atlas IDs, or all_states, all_cities or all_geographies.")
    collect.add_argument("--year", type=int, nargs="+", required=True)
    args = parser.parse_args(argv)
    if args.private_dir.resolve().is_relative_to((release.ROOT/"dist").resolve()):
        parser.error("Keep private records outside the static site directory.")
    store = Store(args.private_dir)
    pointer = release.read(release.DATA/"current.json")
    tid = str(uuid.uuid4())
    importing = args.action == "import"
    question = (f"Manual import of {args.variable} for {', '.join(args.geography)}, years {', '.join(map(str,args.year))}."
                if importing else args.query)
    req = dict(id=tid,thread=tid,locale="en",mode="manual",release=pointer["release"],question=question)
    session = ResearchTurn(store,release.DATA,req)
    session.census.bulk.offline = args.offline
    if not importing:
        print(json.dumps(session.search_census(args.query,args.year),ensure_ascii=False,indent=2))
        return
    store.start(req)
    try:
        fields = dict(variable=args.variable,geography_ids=args.geography,years=args.year)
        fetch = store.step(tid,"collect_census",fields)
        evidence = session.collect_census(**fields)
        store.step_done(fetch,True,evidence)
        if release.read(release.DATA/"current.json")["release"] != req["release"]:
            raise ValueError("The active snapshot changed during collection. Run the import again.")
        apply = store.step(tid,"save_observations",{"candidate":evidence["candidate"]})
        receipt = store.save_observations(evidence,tid,apply)
        store.finish(tid,"completed",f"Added {receipt['added']}, revised {receipt['revised']}, unchanged {receipt['unchanged']}.")
        print(json.dumps(receipt,ensure_ascii=False,indent=2))
    except (OSError, ValueError, KeyError) as error:
        store.finish(tid,"failed",error=str(error)[:450])
        raise SystemExit("Import failed: "+str(error)) from None


if __name__ == "__main__":
    main()
