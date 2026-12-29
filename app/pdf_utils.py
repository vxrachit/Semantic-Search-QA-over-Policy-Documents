import pymupdf

from .config import MAX_PDF_PAGES, MAX_PDF_TEXT


class InvalidPDF(ValueError):
    pass


def extract_pages(data: bytes, *, max_pages=MAX_PDF_PAGES, max_text=MAX_PDF_TEXT) -> list[tuple[int, str]]:
    try:
        with pymupdf.open(stream=data, filetype="pdf") as document:
            if not document.is_pdf:
                raise InvalidPDF("File is not a PDF")
            if document.needs_pass:
                raise InvalidPDF("PDF is password-protected")
            if max_pages is not None and document.page_count > max_pages:
                raise InvalidPDF(f"PDF exceeds the {max_pages}-page limit")
            pages = []
            text_length = 0
            for number, page in enumerate(document, 1):
                text = page.get_text("text").strip()
                text_length += len(text)
                if max_text is not None and text_length > max_text:
                    raise InvalidPDF("PDF exceeds the extracted text limit")
                pages.append((number, text))
            return pages
    except (pymupdf.FileDataError, RuntimeError) as exc:
        raise InvalidPDF("PDF could not be read") from exc
