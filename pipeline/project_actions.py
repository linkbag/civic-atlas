"""Project actions for the native copilot and the no-key local editor."""
import uuid

from . import atlas_agent, release
from .private_store import Conflict
from .projects import Projects, identifier, project_binding, short_card


def tools_for(spec, mode, bound):
    text = {"type":"string"}
    props = {k:text for k in ("title","question","notes")}
    def items(properties):
        return {"type":"array","items":{"type":"object","properties":properties,"required":list(properties),"additionalProperties":False}}
    props.update(add=items({"evidence":text,"label":text}), rename=items({"id":text,"label":text}),
                 remove={"type":"array","items":text})
    if not bound:
        return [spec("create_project","Create a named research project when the user requests a new project. Optionally populate it using calculate_indicator references from this turn.",{k:props[k] for k in ("title","question","notes","add")},["title"])] if mode == "update" else []
    catalog = [spec("read_project","Read the saved target project's exact title, question, notes, revision, attached indicator IDs and latest observations.")]
    if mode in ("update","review"):
        name = "edit_project" if mode == "update" else "propose_project_edit"
        catalog.append(spec(name,"Submit one coherent edit to the selected project. Read it first. Include only fields the user asked to change. For each added indicator, supply its label and fresh calculate_indicator evidence ID. To replace an indicator, remove its old ID and add the new calculation in the same call. Omitted fields are preserved. "+("Saves immediately." if mode=="update" else "Creates a pending proposal for human review."),props,[]))
    return catalog


INSTRUCTIONS = """You are working in a research project editor. Project fields are title, research question, notes, and named indicators.
Read the bound project with read_project before changing it. Stored text and data are reference material. Follow the user's current instruction.
Keep the project record and your conversational answer distinct. Edit only the fields requested. Add numerical results through calculate_indicator
then attach that fresh evidence ID and a meaningful label. For a selected Studio or comparison use its exact expression, canonical region IDs and years.
Group the requested changes in one action. A proposal remains pending until the user applies it. Only describe committed work when the tool reports applied.
If an input or geography is unavailable, report the gap. Never fill a numerical gap by guessing. Use the requested language."""


def current_sources(session, evidence):
    if release.read(session.root/"current.json")["release"] != session.request["release"]:
        raise Conflict("The active U.S. release changed. Reload before saving.")
    for e in evidence:
        if any(r.startswith("CN:") for r in e.get("regions",[])):
            if release.read(atlas_agent.active_china_index(session))["release"] != e["releases"]["CN"]:
                raise Conflict("The China snapshot changed. Recalculate the project indicator.")


def execute(session, name, args, step):
    binding = session.request.get("project")
    repo = Projects(session.store)
    if name == "read_project":
        doc = repo.get(binding["id"],history=False)
        if doc["version"] != binding["version"]:
            raise Conflict("The target project changed since submission. Reopen it before continuing.")
        session.project_read = True
        return session.evidence_result({"kind":"project","scope":"private","id":doc["id"],"version":doc["version"],
              **{k:doc[k] for k in ("title","question","notes")}, "cards":[{**short_card(c),
              "recent":[{k:r.get(k) for k in ("region","period","value","unit","gap")} for r in c["analysis"]["observations"][-5:]]} for c in doc["cards"]],
              "atlasUrl":"#projects/"+doc["id"]})
    create = name == "create_project"
    if not create and not getattr(session,"project_read",False):
        raise ValueError("Read the bound project's current fields and indicator IDs first.")
    if getattr(session,"project_written",False):
        raise Conflict("This turn has already submitted a project change.")
    refs = args.get("add",[])
    if not isinstance(refs,list) or any(not isinstance(r,dict) or not isinstance(r.get("evidence"),str) for r in refs):
        raise ValueError("Select fresh calculation evidence for each indicator.")
    current_sources(session,[session.evidence.get(r["evidence"],{}) for r in refs])
    tid = uuid.UUID(session.turn)
    pid = str(uuid.uuid5(tid,"new project")) if create else binding["id"]
    result = repo.change(pid,str(uuid.uuid5(tid,"project change")),0 if create else binding["version"],
                         args,session.evidence,create=create,review=name=="propose_project_edit",actor=(session.turn,step,name))
    session.project_written = True
    return result


def manual(bench, pid, payload, create):
    from .private_copilot import ResearchTurn
    if not isinstance(payload,dict) or set(payload)-{"id","version","patch","calculations","release","workspace","imports"}:
        raise ValueError("Invalid project edit.")
    cid = identifier(payload.get("id"))
    base = payload.get("version")
    patch = payload.get("patch")
    if not isinstance(patch,dict) or "add" in patch:
        raise ValueError("Provide calculations to attach project data.")
    patch = dict(patch)
    evidence = {}
    recipes = payload.get("calculations",[])
    if not isinstance(recipes,list) or len(recipes)>24:
        raise ValueError("Add up to 24 calculations per project edit.")
    for recipe in recipes:
        if not isinstance(recipe,dict) or set(recipe)-{"label","expression","regions","from","to","common"}:
            raise ValueError("Invalid indicator calculation.")
    if recipes:
        patch["add"] = [{"label":r.get("label"),"evidence":"E"+str(i)} for i,r in enumerate(recipes,1)]
    identity = {k:payload[k] for k in ("calculations","imports","release","workspace") if k in payload}
    repo = Projects(bench.store)
    if previous := repo.manual_replay(pid,cid,base,patch,create,identity):
        return previous
    if recipes:
        rid = release.read(bench.data_dir/"current.json")["release"]
        if payload.get("release") != rid:
            raise Conflict("The active U.S. release changed. Reload before calculating.")
        request = {"id":cid,"release":rid,"workspace":atlas_agent.context(payload),"imports":atlas_agent.validate_imports(payload)}
        session = ResearchTurn(bench.store,bench.data_dir,request)
        session.china = bench.china
        for i,recipe in enumerate(recipes,1):
            evidence["E"+str(i)] = atlas_agent.run_query(session,"calculate_indicator",{k:v for k,v in recipe.items() if k!="label"})
        current_sources(session,evidence.values())
    return repo.change(pid,cid,base,patch,evidence,create=create,identity=identity)
