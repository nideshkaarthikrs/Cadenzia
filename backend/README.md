# Backend

Minimal FastAPI scaffold. Requires Python 3.12+.

From this directory, run in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

API documentation: http://localhost:8000/docs

Application routes will use the `/api/v1` prefix. Business endpoints,
database configuration, and integrations will be added in the next steps.
