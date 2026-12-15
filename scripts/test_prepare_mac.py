# SPDX-License-Identifier: GPL-3.0-only
import os
import unittest
from unittest.mock import patch

import prepare_mac


class MacDistributionTests(unittest.TestCase):
    signer = "Developer ID Application: Example (" + "X" * 10 + ")"

    def test_cannot_use_adhoc_or_development_signing(self):
        for name in ("", "-", "Apple Development: Example"):
            with patch.dict(os.environ, {"POCKETDIVE_SIGNER": name}), self.assertRaises(ValueError):
                prepare_mac.signing_config()

    def test_signature_requires_every_property(self):
        fields = [
            "Authority=" + self.signer,
            "TeamIdentifier=" + "X" * 10,
            "Timestamp=test",
            "CodeDirectory v=20500 flags=0x10000(runtime)",
        ]
        prepare_mac.check_signature("\n".join(fields), self.signer)
        for i in range(len(fields)):
            with self.assertRaises(ValueError):
                prepare_mac.check_signature("\n".join(fields[:i] + fields[i + 1 :]), self.signer)

    @patch("prepare_mac.run")
    @patch("prepare_mac.subprocess.check_output")
    def test_rejected_or_pending_submission_stops_before_staple(self, submit, run):
        for result in [b'{"status":"Invalid"}', b'{"status":"In Progress"}', b"{}"]:
            submit.return_value = result
            with self.assertRaises(ValueError):
                prepare_mac.notarize("test.zip", "test.app", "profile")
            run.assert_not_called()
        submit.return_value = b'{"status":"Accepted"}'
        prepare_mac.notarize("test.zip", "test.app", "profile")
        run.assert_called_once_with("xcrun", "stapler", "staple", "test.app")
        self.assertIn("--keychain-profile", submit.call_args.args[0])

    @patch("prepare_mac.run")
    def test_assess_download(self, run):
        prepare_mac.assess("test.app")
        self.assertEqual(
            [c.args[0] for c in run.call_args_list], ["xcrun", "spctl", "syspolicy_check"]
        )
