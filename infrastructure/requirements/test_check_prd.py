"""Tests for the read-only SRS v4 / PRD v2 completeness gate."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from check_prd import ROOT, TRACKER, CFG_REGISTER, validate, CoverageError


class CoverageTests(unittest.TestCase):
    def copy_sources(self, root):
        (root / 'docs').mkdir()
        for relative in (
            'docs/AI_Health_Wallet_Revised_SRS_v4_0.docx',
            'docs/AI_Health_Wallet_Module_Wise_PRD_v2_0.docx',
        ):
            destination = root / relative
            destination.write_bytes((ROOT / relative).read_bytes())
        tracker = root / TRACKER
        tracker.parent.mkdir(parents=True, exist_ok=True)
        tracker.write_text((ROOT / TRACKER).read_text(encoding='utf-8'), encoding='utf-8')
        register = root / CFG_REGISTER
        register.write_text((ROOT / CFG_REGISTER).read_text(encoding='utf-8'), encoding='utf-8')

    def test_current_sources_and_tracker_pass(self):
        result = validate()
        self.assertTrue(result['passed'])
        self.assertEqual(result['counts']['features'], 232)
        self.assertEqual(result['status_counts'], {
            'IMPLEMENTED': 119,
            'PARTIAL': 88,
            'MISSING': 1,
            'BLOCKED': 18,
            'NEEDS_REVERIFICATION': 6,
        })

    def test_source_change_is_rejected(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.copy_sources(root)
            source = root / 'docs/AI_Health_Wallet_Revised_SRS_v4_0.docx'
            source.write_bytes(source.read_bytes() + b'changed')
            with self.assertRaisesRegex(CoverageError, '^SOURCE_CHANGED$'):
                validate(root=root)

    def test_tracker_requirement_text_cannot_drift(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.copy_sources(root)
            tracker = root / TRACKER
            text = tracker.read_text(encoding='utf-8')
            tracker.write_text(text.replace(
                '| M01-001 | The system shall support patient account registration. |',
                '| M01-001 | Changed requirement. |',
                1,
            ), encoding='utf-8')
            with self.assertRaisesRegex(CoverageError, '^TRACKER_SOURCE$'):
                validate(root=root)

    def edit_register(self, root, old, new):
        register = root / CFG_REGISTER
        text = register.read_text(encoding='utf-8')
        self.assertIn(old, text)
        register.write_text(text.replace(old, new, 1), encoding='utf-8')

    def test_all_18_cfg_items_are_registered_and_none_approved(self):
        result = validate()
        self.assertEqual(sum(result['cfg_register'].values()), 18)
        self.assertEqual(result['cfg_register']['APPROVED'], 0)

    def test_missing_cfg_row_is_rejected(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.copy_sources(root)
            register = root / CFG_REGISTER
            lines = [l for l in register.read_text(encoding='utf-8').splitlines() if not l.startswith('| CFG-18 |')]
            register.write_text('\n'.join(lines) + '\n', encoding='utf-8')
            with self.assertRaisesRegex(CoverageError, '^CFG_REGISTER_COVERAGE$'):
                validate(root=root)

    def test_unknown_cfg_status_is_rejected(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.copy_sources(root)
            self.edit_register(root, '| CFG-01 | Hosted LLM provider, model, data handling | OPEN |', '| CFG-01 | Hosted LLM provider, model, data handling | DONE |')
            with self.assertRaisesRegex(CoverageError, '^CFG_STATUS$'):
                validate(root=root)

    def test_approved_without_evidence_is_rejected(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            self.copy_sources(root)
            self.edit_register(root, '| CFG-01 | Hosted LLM provider, model, data handling | OPEN |', '| CFG-01 | Hosted LLM provider, model, data handling | APPROVED |')
            with self.assertRaisesRegex(CoverageError, '^CFG_APPROVAL_EVIDENCE$'):
                validate(root=root)

    def test_complete_status_is_rejected(self):
        tracker = ROOT / TRACKER
        original = tracker.read_text(encoding='utf-8')
        try:
            mutated = '\n'.join(
                line.replace('| IMPLEMENTED |', '| COMPLETE |', 1)
                if line.startswith('| M01-001 |') else line
                for line in original.splitlines()
            ) + '\n'
            tracker.write_text(mutated, encoding='utf-8')
            with self.assertRaisesRegex(CoverageError, '^TRACKER_STATUS$'):
                validate()
        finally:
            tracker.write_text(original, encoding='utf-8')


if __name__ == '__main__':
    unittest.main()
