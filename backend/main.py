import os, re, uuid
from pathlib import Path
from typing import Literal, Optional
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from supabase import create_client

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
app = FastAPI(title="Lost and Found API")

PUBLIC = "id,kind,title,description,place,lat,lng,image_url,created_at"
TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
STOP = {"the", "and", "lost", "found", "with", "near", "have", "my", "a", "an", "i"}


def words(text: str) -> set:
    return {w for w in re.findall(r"\w+", text.lower()) if len(w) > 1 and w not in STOP}


@app.get("/api/items")
def list_items(q: str = "", kind: Optional[Literal["lost", "found"]] = None):
    query = db.table("items").select(PUBLIC).order("created_at", desc=True).limit(200)
    if kind:
        query = query.eq("kind", kind)
    rows = query.execute().data
    wanted = words(q)
    if q:
        scored = [(len(wanted & words(f"{r['title']} {r['description']} {r['place']}")), r) for r in rows]
        rows = [r for s, r in sorted(scored, key=lambda x: -x[0]) if s]
    return rows


@app.get("/api/items/{item_id}")
def get_item(item_id: uuid.UUID):
    rows = db.table("items").select("*").eq("id", str(item_id)).execute().data
    if not rows:
        raise HTTPException(404, "Item not found")
    return rows[0]


@app.post("/api/items", status_code=201)
def create_item(
    kind: Literal["lost", "found"] = Form(...),
    title: str = Form(..., min_length=2, max_length=100),
    description: str = Form(..., min_length=3, max_length=1000),
    place: str = Form(..., min_length=2, max_length=150),
    name: str = Form(..., min_length=2, max_length=80),
    email: str = Form(..., pattern=r"^[^@\s?&]+@[^@\s?&]+\.[^@\s?&]+$", max_length=120),
    phone: str = Form(..., pattern=r"^\+?[0-9 \-]{7,18}$"),
    lat: Optional[float] = Form(None, ge=-90, le=90),
    lng: Optional[float] = Form(None, ge=-180, le=180),
    file: Optional[UploadFile] = File(None),
):
    row = dict(kind=kind, title=title.strip(), description=description.strip(), place=place.strip(),
               name=name.strip(), email=email.strip(), phone=phone.strip(), lat=lat, lng=lng)
    if file and file.filename:
        data = file.file.read(5 * 1024 * 1024 + 1)
        if file.content_type not in TYPES or len(data) > 5 * 1024 * 1024:
            raise HTTPException(400, "Use a JPG, PNG or WebP photo under 5 MB")
        path = f"{uuid.uuid4()}.{TYPES[file.content_type]}"
        bucket = db.storage.from_("items")
        try:
            bucket.upload(path, data, {"content-type": file.content_type})
        except Exception as e:
            msg = getattr(e, "message", str(e))
            raise HTTPException(400, f"Photo upload failed: {msg}. Make sure the 'items' storage bucket exists in Supabase.")
        url = bucket.get_public_url(path)
        row["image_url"] = url if isinstance(url, str) else (url.get("publicUrl") or url.get("publicURL") or str(url))
    try:
        result = db.table("items").insert(row).execute()
    except Exception as e:
        raise HTTPException(500, f"Could not save the item: {getattr(e, 'message', str(e))}")
    if not result.data:
        raise HTTPException(500, "Could not save the item. Please try again.")
    return {"id": result.data[0]["id"]}


@app.delete("/api/items/{item_id}")
def delete_item(item_id: uuid.UUID, x_admin_key: str = Header(""), confirm: str = ""):
    key = os.getenv("ADMIN_KEY")
    allowed = (key and x_admin_key == key) or confirm.strip().upper() == "DELETE"
    if not allowed:
        raise HTTPException(403, "Type DELETE to confirm, or provide the admin key")
    row = db.table("items").select("id").eq("id", str(item_id)).execute().data
    if not row:
        raise HTTPException(404, "Item not found")
    db.table("items").delete().eq("id", str(item_id)).execute()
    return {"deleted": True}


app.mount("/", StaticFiles(directory=ROOT.parent / "frontend", html=True), name="site")
