# Lost and Found
HTML/CSS/JS frontend, FastAPI backend, Supabase database and photo storage.

## Setup
1. Create a project at supabase.com and run `backend/schema.sql` in its SQL Editor.
2. Copy `backend/.env.example` to `backend/.env` and fill it in (URL and service_role key are in the project's API settings).
3. Run (Python 3.10+):

        cd backend
        python -m venv .venv
        source .venv/bin/activate      # Windows: .venv\Scripts\activate
        pip install -r requirements.txt
        uvicorn main:app --reload

4. Open http://localhost:8000 (API docs: /docs).

Never put the service key in frontend files or commit `.env`.

## Delete a post (admin)
    curl -X DELETE http://localhost:8000/api/items/ITEM_ID -H "X-Admin-Key: YOUR_ADMIN_KEY"

## Before going public
Add rate limiting or login to stop spam, and consider hiding phone and email behind a contact form.
