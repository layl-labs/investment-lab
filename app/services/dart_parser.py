import re
import warnings
from dataclasses import dataclass

from bs4 import BeautifulSoup, XMLParsedAsHTMLWarning

warnings.filterwarnings("ignore", category=XMLParsedAsHTMLWarning)


@dataclass
class ParsedDocument:
    filename: str
    title: str
    text: str
    tables: list[list[list[str]]]


class DartDocumentParser:
    """Normalizes DART's HTML/XML filing documents into bounded LLM context."""

    def parse(self, filename: str, raw: bytes) -> ParsedDocument:
        decoded = self._decode(raw)
        soup = BeautifulSoup(decoded, "html.parser")
        for node in soup(["script", "style", "noscript", "iframe", "svg"]):
            node.decompose()
        title_node = soup.find(["title", "document-name", "document_name"])
        title = self._clean(title_node.get_text(" ", strip=True)) if title_node else filename
        tables = []
        for table in soup.find_all("table")[:40]:
            rows = []
            for tr in table.find_all("tr")[:80]:
                cells = [self._clean(td.get_text(" ", strip=True)) for td in tr.find_all(["th", "td"])]
                if any(cells):
                    rows.append(cells)
            if rows:
                tables.append(rows)
        for br in soup.find_all("br"):
            br.replace_with("\n")
        for block in soup.find_all(["p", "div", "section", "title", "h1", "h2", "h3", "h4", "tr"]):
            block.append("\n")
        lines = []
        previous = ""
        for line in soup.get_text(" ").splitlines():
            cleaned = self._clean(line)
            if len(cleaned) < 2 or cleaned == previous:
                continue
            previous = cleaned
            lines.append(cleaned)
        return ParsedDocument(filename=filename, title=title, text="\n".join(lines), tables=tables)

    def to_context(self, document: ParsedDocument, max_chars: int = 4500) -> str:
        table_lines = []
        for table in document.tables[:12]:
            for row in table[:30]:
                line = " | ".join(cell for cell in row if cell)
                if line and len(line) <= 500:
                    table_lines.append(line)
        combined = f"문서: {document.title}\n본문:\n{document.text}\n주요 표:\n" + "\n".join(table_lines)
        return combined[:max_chars]

    @staticmethod
    def _decode(raw: bytes) -> str:
        for encoding in ("utf-8", "euc-kr", "cp949"):
            try:
                return raw.decode(encoding)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", errors="replace")

    @staticmethod
    def _clean(value: str) -> str:
        value = value.replace("\xa0", " ").replace("\u200b", "")
        return re.sub(r"[ \t\r\f\v]+", " ", value).strip()
