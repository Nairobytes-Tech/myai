# Release checklist

## Prepare source for review

Source publication, web deployment and distributing a signed Mac app are separate decisions. The checks below only create local files. Get owner approval for each publication.

Pocketdive uses [GPL-3.0-only](LICENSE). Keep the version and SPDX identifier consistent in first-party source, web metadata and documentation. Check the app bundles and web build for the full license. Preserve the [host](ThirdParty.txt) and [web](Web/public/third-party.txt) notices. Review new artwork and dependencies for redistribution rights. Read the [audio publisher’s licensing notes](https://github.com/ExistentialAudio/BlackHole#license) before changing how the optional driver is obtained.

1. Run the [contributor checks](CONTRIBUTING.md), regenerate notices and confirm a clean checkout at the reviewed commit. Use a fresh fetch of all branches and tags for the history scan. Review additional pull request refs separately.
2. Run the following from that checkout with [Gitleaks](https://github.com/gitleaks/gitleaks) installed. Keep scan output private. Investigate any finding and revoke exposed credentials before proceeding.

```sh
gitleaks git . --log-opts='--all --full-history' --redact=100
review=$(mktemp -d)
python3 scripts/source.py --output "$review/Pocketdive-source.zip"
(cd "$review" && shasum -a 256 Pocketdive-source.zip > SHA256SUMS.txt)
unzip -q "$review/Pocketdive-source.zip" -d "$review"
gitleaks dir "$review/Pocketdive" --redact=100
```

3. Inspect the extracted files and images for real invitations, screenshots and personal data. Build from the extracted folder. The exporter reads committed Git objects, checks Pocketdive pairing formats and license metadata, and omits history. Automated scans cannot establish that all content is safe to publish.
4. Review author and committer identities, commit messages, branches, tags, issues, pull requests, attachments and Actions logs before any [visibility change](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility). If history needs to stay private, keep the original repository private and use the reviewed tree for a new initial commit with contributor credit. Extracting a ZIP into an existing repository does not remove its history.

## At an approved public launch

- Confirm the final repository URL, contributor credits and a working private contact method. Keep secrets out of fork and preview builds. Review workflow permissions, default branch protections and deployment access.
- Have an administrator [enable private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository) when public and enable secret scanning where available. Verify the link in [SECURITY.md](SECURITY.md) from a non-maintainer account.
- Verify a clean anonymous clone and the license, then update the website’s project link, visibility copy and matching tests. Keep metered TURN credentials restricted to enrolled hosts.

## Before distributing a Mac release

1. Run the [Web test matrix](Web/README.md) with a fresh browser profile and exercise wrong-code rejection, cancellation, timeout, copying encrypted tab data, reconnect and revocation. Test a physical iPhone over Wi-Fi and cellular, Mac lock, both display orientations, camera and voice in Skydive.
2. Use a Developer ID Application identity in POCKETDIVE_SIGNER and run setup-mac.sh on a trusted build machine. The default ad hoc ZIP is for development only. Check both signatures, the hardened runtime, timestamps, the license and third-party notices. Confirm no installer or enrollment token ships in the archive.
3. Submit the signed ZIP with Apple notarytool. Wait for acceptance. Staple and validate the app, repackage it with ditto and assess a quarantined copy on a clean Mac. Verify that first-use voice setup downloads only the pinned, publisher-signed package after approval.
4. Publish the matching source, release notes and SHA-256 checksums alongside the verified binary. Recheck the live download from a clean Mac.

## Hosting

Deploy only the Web tree. Review origin checks in Host/webvoice.go and Mac/PocketdiveMac.swift before changing domains. Keep the previous origin serving compatible clients. Do not forward private QR fragments between websites. Use independent keys and a separate TURN budget for your own deployment. The [Web guide](Web/README.md) covers enrollment and direct-only operation.
