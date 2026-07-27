import io
import zipfile
from datetime import date
from typing import Any
from xml.etree import ElementTree

import httpx

from app.config import Settings
from app.services.dart_parser import DartDocumentParser


class DartClient:
    def __init__(self, settings: Settings) -> None:
        self.api_key = settings.dart_api_key
        self.base_url = "https://opendart.fss.or.kr/api"
        self._corp_by_stock: dict[str, str] = {}
        self._parser = DartDocumentParser()

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    async def _load_corp_codes(self) -> None:
        if self._corp_by_stock:
            return
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.get(f"{self.base_url}/corpCode.xml", params={"crtfc_key": self.api_key})
            response.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            xml = archive.read("CORPCODE.xml")
        root = ElementTree.fromstring(xml)
        for item in root.findall("list"):
            stock_code = (item.findtext("stock_code") or "").strip()
            corp_code = (item.findtext("corp_code") or "").strip()
            if stock_code and corp_code:
                self._corp_by_stock[stock_code] = corp_code

    async def _get(self, endpoint: str, **params) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.get(
                f"{self.base_url}/{endpoint}", params={"crtfc_key": self.api_key, **params}
            )
            response.raise_for_status()
            data = response.json()
        if data.get("status") not in (None, "000", "013"):
            raise RuntimeError(f"DART {endpoint}: {data.get('status')} {data.get('message')}")
        return data

    async def document_context(self, receipt_no: str, max_chars: int = 4500) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.get(
                f"{self.base_url}/document.xml",
                params={"crtfc_key": self.api_key, "rcept_no": receipt_no},
            )
            response.raise_for_status()
        if response.content[:2] != b"PK":
            return {"receipt_no": receipt_no, "error": "DART 원문 ZIP을 받지 못했습니다."}
        candidates = []
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            for info in archive.infolist():
                if info.is_dir() or not info.filename.lower().endswith((".xml", ".html", ".htm")):
                    continue
                raw = archive.read(info)
                parsed = self._parser.parse(info.filename, raw)
                candidates.append((len(parsed.text), parsed))
        if not candidates:
            return {"receipt_no": receipt_no, "error": "파싱 가능한 HTML/XML 문서가 없습니다."}
        candidates.sort(key=lambda item: item[0], reverse=True)
        parsed = candidates[0][1]
        return {
            "receipt_no": receipt_no,
            "filename": parsed.filename,
            "title": parsed.title,
            "content": self._parser.to_context(parsed, max_chars=max_chars),
            "table_count": len(parsed.tables),
        }

    async def recent_filings(self, stock_code: str, count: int = 8) -> list[dict[str, Any]]:
        """공시 목록만 가볍게 조회한다 (원문 파싱·재무 조회 없음). 대시보드 시세 패널용."""
        if not self.configured:
            return []
        await self._load_corp_codes()
        corp_code = self._corp_by_stock.get(stock_code)
        if not corp_code:
            return []
        current_year = date.today().year
        filings = await self._get(
            "list.json", corp_code=corp_code,
            bgn_de=f"{current_year - 1}0101", end_de=date.today().strftime("%Y%m%d"),
            page_count=count, sort="date", sort_mth="desc",
        )
        return [
            {k: row.get(k) for k in ("report_nm", "rcept_no", "flr_nm", "rcept_dt")}
            for row in filings.get("list", [])[:count]
        ]

    async def snapshot(self, stock_code: str) -> dict[str, Any]:
        if not self.configured:
            return {"status": "DART_API_KEY 미설정"}
        await self._load_corp_codes()
        corp_code = self._corp_by_stock.get(stock_code)
        if not corp_code:
            return {"status": "DART 상장사 고유번호를 찾지 못함"}
        current_year = date.today().year
        company = await self._get("company.json", corp_code=corp_code)
        filings = await self._get(
            "list.json", corp_code=corp_code,
            bgn_de=f"{current_year - 1}0101", end_de=date.today().strftime("%Y%m%d"),
            page_count=30, sort="date", sort_mth="desc",
        )
        filing_rows = filings.get("list", [])[:20]
        priority_terms = ("잠정", "사업보고서", "분기보고서", "반기보고서", "주요사항", "자기주식", "유상증자", "무상증자", "합병", "IR")
        selected = [row for row in filing_rows if any(term in row.get("report_nm", "") for term in priority_terms)][:4]
        if len(selected) < 3:
            selected_ids = {row.get("rcept_no") for row in selected}
            selected.extend(row for row in filing_rows if row.get("rcept_no") not in selected_ids)
            selected = selected[:3]
        filing_documents = []
        for row in selected:
            try:
                parsed = await self.document_context(row["rcept_no"])
                parsed["report_nm"] = row.get("report_nm")
                parsed["receipt_date"] = row.get("rcept_dt")
                filing_documents.append(parsed)
            except Exception as exc:
                filing_documents.append({
                    "receipt_no": row.get("rcept_no"), "report_nm": row.get("report_nm"),
                    "error": f"{type(exc).__name__}: {exc}",
                })
        financials: dict[str, Any] = {"status": "not_available"}
        for year, report in ((current_year - 1, "11011"), (current_year, "11013"), (current_year, "11012")):
            data = await self._get(
                "fnlttSinglAcntAll.json", corp_code=corp_code,
                bsns_year=str(year), reprt_code=report, fs_div="CFS",
            )
            if data.get("list"):
                wanted = {"매출액", "영업이익", "당기순이익", "자산총계", "부채총계", "자본총계", "영업활동현금흐름"}
                rows = [
                    {k: row.get(k) for k in ("sj_nm", "account_nm", "thstrm_nm", "thstrm_amount", "frmtrm_amount")}
                    for row in data["list"] if row.get("account_nm") in wanted
                ]
                financials = {"business_year": year, "report_code": report, "accounts": rows[:30]}
                break
        return {
            "company": {k: company.get(k) for k in ("corp_name", "corp_name_eng", "stock_code", "ceo_nm", "induty_code", "est_dt", "acc_mt")},
            "recent_filings": [
                {k: row.get(k) for k in ("report_nm", "rcept_no", "flr_nm", "rcept_dt", "rm")}
                for row in filing_rows
            ],
            "parsed_filing_documents": filing_documents,
            "financials": financials,
        }
