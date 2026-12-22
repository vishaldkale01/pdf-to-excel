import tempfile
import unittest
from pathlib import Path

from openpyxl import load_workbook

from utils.pdf_parser import LEGACY_HEADERS, create_excel, update_master_file


class WorkbookTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.master = self.folder / "FIR_Master_Consolidated.xlsx"
        self.district = self.folder / "Demo_Master.xlsx"
        self.record = dict(
            district="Demo", police_station="North", fir_no="101/2025",
            date="01/02/2025 12:30", property_value="1,234", cattle_desc="7",
            pdf_source="one.pdf"
        )

    def upload(self, mode, **changes):
        return update_master_file([{**self.record, **changes}], self.folder, mode)

    def check_headers(self, sheet):
        self.assertEqual(sheet.max_column, 17)
        self.assertTrue(all(cell.value for cell in sheet[1]))
        self.assertEqual(sheet["F1"].value, "तक्रारदार मोबाईल क्र.")
        self.assertEqual(sheet["M1"].value, "मुद्देमाल किंमत (रु.)")
        self.assertEqual(sheet["Q1"].value, "PDF संदर्भ")
        self.assertEqual(sheet["Q2"].hyperlink.target, "one.pdf")

    def test_new_single_sheet(self):
        self.assertEqual(self.upload("single"), 1)
        self.check_headers(load_workbook(self.master)["ALL FIR"])

    def test_switch_from_district_tabs(self):
        self.upload("sheet")
        self.upload("single")
        wb = load_workbook(self.master)
        for name in ("Demo", "ALL FIR"):
            self.check_headers(wb[name])
            self.assertEqual(wb[name].max_row, 2)

    def test_repair_legacy_and_blank_headers_without_changing_records(self):
        self.upload("single")
        for old in (LEGACY_HEADERS, ()):
            with self.subTest(header_count=len(old)):
                wb = load_workbook(self.master)
                sheet = wb["ALL FIR"]
                original = tuple(cell.value for cell in sheet[2])
                for index, cell in enumerate(sheet[1]):
                    cell.value = old[index] if index < len(old) else None
                wb.save(self.master)
                self.assertEqual(self.upload("single"), 0)
                sheet = load_workbook(self.master)["ALL FIR"]
                self.check_headers(sheet)
                self.assertEqual(sheet.max_row, 2)
                self.assertEqual(tuple(cell.value for cell in sheet[2]), original)

    def test_keep_custom_header(self):
        self.upload("single")
        wb = load_workbook(self.master)
        wb["ALL FIR"]["A1"] = "Custom"
        wb.save(self.master)
        self.upload("single")
        self.assertEqual(load_workbook(self.master)["ALL FIR"]["A1"].value, "Custom")

    def test_district_summary_tracks_appends_and_duplicates(self):
        self.upload("file")
        wb = load_workbook(self.district)
        self.assertEqual(wb["Summary"]["B3"].value, "=SUM('ALL FIR'!M2:M2)")
        wb.active = wb["Summary"]
        wb.save(self.district)
        self.assertEqual(self.upload("file", fir_no="102/2025", police_station="South",
                                     date="02/02/2025 13:30", property_value=2500), 1)
        self.assertEqual(self.upload("file"), 0)
        wb = load_workbook(self.district)
        self.check_headers(wb["ALL FIR"])
        self.assertEqual([c.value for c in wb["ALL FIR"]["M"][1:]], [1234, 2500])
        self.assertEqual([c.value for c in wb["Summary"]["B"]], [
            2, "North, South", "=SUM('ALL FIR'!M2:M3)", "01/02/2025 12:30 ते 02/02/2025 13:30"
        ])

    def test_duplicate_repairs_old_summary(self):
        self.upload("file")
        wb = load_workbook(self.district)
        wb["Summary"]["B3"] = "=SUM('ALL FIR'!J2:J2)"
        wb.save(self.district)
        self.assertEqual(self.upload("file"), 0)
        wb = load_workbook(self.district)
        self.assertEqual(wb["Summary"]["B3"].value, "=SUM('ALL FIR'!M2:M2)")
        self.assertEqual(wb["ALL FIR"].max_row, 2)

    def test_empty_standalone_export(self):
        create_excel([], self.district)
        self.assertEqual(load_workbook(self.district)["Summary"]["B3"].value, 0)
