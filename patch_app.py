# Run once from the project root:  python patch_app.py
import pathlib

NEW = '''@app.post("/upload")
async def upload_documents(files: List[UploadFile] = File(...), user: dict = Depends(get_current_user)):
    cfg = get_user_settings(user["id"])
    existing = {d["name"] for d in list_documents(user["id"])}
    uploaded, skipped = [], []

    try:
        for file in files:
            if not file.filename:
                continue

            filename = os.path.basename(file.filename)
            ext = os.path.splitext(filename)[1].lower()

            if ext not in (".pdf", ".docx", ".txt"):
                skipped.append({"filename": filename, "reason": "Invalid file type"})
                continue

            if filename in existing:
                skipped.append({"filename": filename, "reason": "Document already exists"})
                continue

            with tempfile.TemporaryDirectory() as folder:
                path = os.path.join(folder, "upload" + ext)
                with open(path, "wb") as buffer:
                    shutil.copyfileobj(file.file, buffer)
                size = os.path.getsize(path)
                text = extract_text(path)

            if not text or not text.strip():
                skipped.append({"filename": filename, "reason": "No text found"})
                continue

            create_vector_store(text, filename, cfg, user["id"], size)
            existing.add(filename)
            uploaded.append(filename)

        return {"message": "Upload completed.", "uploaded": uploaded, "skipped": skipped}

    except Exception as e:
        print("Upload error:", e)
        raise HTTPException(500, str(e))


@app.get("/documents")
def get_documents(user: dict = Depends(get_current_user)):
    return {"documents": list_documents(user["id"])}


@app.delete("/delete-document/{filename}")
def delete_uploaded_document(filename: str, user: dict = Depends(get_current_user)):
    if filename not in {d["name"] for d in list_documents(user["id"])}:
        raise HTTPException(404, "Document not found.")

    delete_document(filename, user["id"])
    return {"message": f"{filename} deleted successfully."}


'''

path = pathlib.Path("backend/app.py")
code = path.read_text(encoding="utf-8")
start = code.index('@app.post("/upload")')
end = code.index('@app.get("/websites")')
code = code[:start] + NEW + code[end:]
code = code.replace("import shutil\n", "import shutil\nimport tempfile\n", 1)
code = code.replace("delete_document, list_websites, search", "delete_document, list_documents, list_websites, search")
code = code.replace('"vector_database": "ChromaDB"', '"vector_database": "pgvector"')
path.write_text(code, encoding="utf-8")
print("app.py updated")
