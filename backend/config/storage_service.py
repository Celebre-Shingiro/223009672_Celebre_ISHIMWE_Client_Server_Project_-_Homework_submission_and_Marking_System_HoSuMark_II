
from config.supabase_storage import get_supabase


BUCKET_NAME = "hosumark-documents"

MAX_PDF_SIZE = 20 * 1024 * 1024  # 20 MB

SIGNED_URL_EXPIRY = 300  # 5 minutes


def validate_pdf(uploaded_file):
    """
    Validate the uploaded file before sending it to Supabase.
    """

    if uploaded_file.size > MAX_PDF_SIZE:
        raise ValueError("PDF file must not exceed 20 MB.")

    if not uploaded_file.name.lower().endswith(".pdf"):
        raise ValueError("Only PDF files are allowed.")

    uploaded_file.seek(0)
    file_header = uploaded_file.read(5)
    uploaded_file.seek(0)

    if file_header != b"%PDF-":
        raise ValueError("The uploaded file is not a valid PDF.")

    return True


def upload_pdf(uploaded_file, storage_path):
    """
    Upload a validated PDF to the private Supabase bucket.
    """

    validate_pdf(uploaded_file)

    if (
        not storage_path.startswith(("assignments/", "submissions/"))
        or ".." in storage_path.split("/")
    ):
        raise ValueError("Invalid storage path.")

    uploaded_file.seek(0)
    file_content = uploaded_file.read()

    response = get_supabase().storage.from_(BUCKET_NAME).upload(
        path=storage_path,
        file=file_content,
        file_options={
            "content-type": "application/pdf",
            "upsert": "false"
        }
    )

    return storage_path


def create_download_url(storage_path):
    """
    Generate a temporary private download URL.
    """

    response = get_supabase().storage.from_(BUCKET_NAME).create_signed_url(
        storage_path,
        SIGNED_URL_EXPIRY,
        {"download": True}
    )

    signed_url = (
        response.get("signedURL")
        or response.get("signedUrl")
    )

    if not signed_url:
        raise RuntimeError("Could not generate the download URL.")

    return signed_url


def delete_pdf(storage_path):
    """
    Delete a PDF from Supabase Storage.
    """

    if (
        not storage_path.startswith(("assignments/", "submissions/"))
        or ".." in storage_path.split("/")
    ):
        raise ValueError("Invalid storage path.")

    return get_supabase().storage.from_(BUCKET_NAME).remove(
        [storage_path]
    )
