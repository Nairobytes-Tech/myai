# Release checklist

## Before making source public

- Get agreement from the copyright holders on the project license. Include the approved LICENSE and matching package metadata. Review the rights to artwork and third-party dependencies. Read the [audio publisher’s licensing notes](https://github.com/ExistentialAudio/BlackHole#license) before distribution.
- Review history, tags, branches, commit identities, pull requests, issues, Actions logs and attached files for personal information and invitations. Scan all Git refs and the final archive for secrets. Rotate any exposed credentials before publishing. Use a reviewed source snapshot if old history needs to stay private.
- Enable private vulnerability reporting and secret scanning where available. Verify the reporting link from a non-maintainer account. Keep deployment secrets isolated from forks and previews.
- Run the checks in [CONTRIBUTING.md](CONTRIBUTING.md), regenerate notices and verify the working tree. Review the archive from a clean checkout. Exclude build directories, local preferences, environment files and vendor packages.
- After the repository is actually public, update the website’s project link and test to reflect the new status.

## Before distributing a Mac release

1. Run the [Web test matrix](Web/README.md) with a fresh browser profile and exercise wrong-code rejection, cancellation, timeout, copying encrypted tab data, reconnect and revocation. Test a physical iPhone over Wi-Fi and cellular, Mac lock, both display orientations, camera and voice in Skydive.
2. Use a Developer ID Application identity in POCKETDIVE_SIGNER and run setup-mac.sh on a trusted build machine. The default ad hoc ZIP is for development only. Check both signatures, the hardened runtime, timestamps, the license and third-party notices. Confirm no installer or enrollment token ships in the archive.
3. Submit the signed ZIP with Apple notarytool. Wait for acceptance. Staple and validate the app, repackage it with ditto and assess a quarantined copy on a clean Mac. Verify that first-use voice setup downloads only the pinned, publisher-signed package after approval.
4. Publish the matching source, release notes and SHA-256 checksums alongside the verified binary. Recheck the live download from a clean Mac.

## Hosting

Deploy only the Web tree. Review origin checks in Host/webvoice.go and Mac/PocketdiveMac.swift before changing domains. Keep the previous origin serving compatible clients. Do not forward private QR fragments between websites. Use independent keys and a separate TURN budget for your own deployment. The [Web guide](Web/README.md) covers enrollment and direct-only operation.
