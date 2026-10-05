import os

from pypdf import PdfReader
from docx import Document


# =====================================
# Extract Text From Document
# =====================================

def extract_text(file_path):

    text = ""

    extension = os.path.splitext(
        file_path
    )[1].lower()


    # =================================
    # PDF
    # =================================

    if extension == ".pdf":

        reader = PdfReader(
            file_path
        )

        for page in reader.pages:

            page_text = page.extract_text()

            if page_text:

                text += (
                    page_text +
                    "\n"
                )


    # =================================
    # DOCX
    # =================================

    elif extension == ".docx":

        doc = Document(
            file_path
        )

        for paragraph in doc.paragraphs:

            if paragraph.text.strip():

                text += (
                    paragraph.text +
                    "\n"
                )


    # =================================
    # TXT
    # =================================

    elif extension == ".txt":

        with open(
            file_path,
            "r",
            encoding="utf-8"
        ) as file:

            text = file.read()


    # =================================
    # Unsupported file
    # =================================

    else:

        raise ValueError(
            f"Unsupported file type: {extension}"
        )


    return text.strip()