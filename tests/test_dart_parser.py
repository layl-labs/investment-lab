from app.services.dart_parser import DartDocumentParser


def test_parses_text_and_tables():
    raw = """<html><head><title>자기주식 처분결정</title></head><body>
    <script>ignore()</script><h2>1. 처분 목적</h2><p>임직원 보상</p>
    <table><tr><th>수량</th><th>금액</th></tr><tr><td>100주</td><td>1,000원</td></tr></table>
    </body></html>""".encode()
    parser = DartDocumentParser()
    document = parser.parse("sample.xml", raw)
    context = parser.to_context(document)
    assert "자기주식 처분결정" in context
    assert "임직원 보상" in context
    assert "100주 | 1,000원" in context
    assert "ignore" not in context
