# Privacy Policy & Defaults — Keepsake

Keepsake is designed as a **private, family-scale digital holiday keepsake**. Privacy is built into the architecture by default rather than bolted on afterward.

## Core Privacy Commitments

- **Private by default**: Keepsakes are never listed publicly, indexed by search engines (`noindex, nofollow` metadata plus `X-Robots-Tag`), or searchable.
- **No guest accounts**: Participating requires no email address, phone number, birth date, password, or social login. Guests may optionally type a short display nickname (saved only in their browser for convenience).
- **Original camera files never leave the browser**: Before upload, the browser decodes the selected photo onto fresh offscreen canvases to produce a compressed display image (<= 1,600 px long edge) and a 512 px thumbnail. Re-encoding drops original EXIF metadata (including camera model and GPS coordinates).
- **No geolocation**: Keepsake never requests GPS or precise device location.
- **No AI or facial analysis**: Keepsake does not run AI captions, facial detection, face recognition, or biometric clustering on your photos.
- **No third-party ads or behavioral tracking**: There are no advertising SDKs or cross-site trackers.
- **Private object storage**: In Shared Mode, media is stored in a private Cloudflare R2 bucket with no public bucket URL. Every media read goes through the Worker API and requires a valid capability token.

## Disclosure Before Upload

Before placing any photo into a Keepsake snow globe, guests are shown:

> *“This photo will be shared with everyone who has this Keepsake link.”*

## Retention & Deletion

- **Demo / Local Mode**: Photos and event metadata are stored exclusively inside your own browser's IndexedDB. Nothing is transmitted to any remote server. Clearing browser site data or deleting the event removes it immediately.
- **Shared Mode**: Photos remain stored in the host's configured Cloudflare D1 database and private R2 bucket until removed.
  - Guests who upload a photo receive a per-memory delete token stored in their own browser so they can remove their own upload later.
  - Hosts (holding the private Host link) can hide individual photos, permanently delete individual photos (deleting both D1 records and R2 display/thumbnail objects), close uploads, or permanently delete an entire event and all of its photos.

## Families & Children (COPPA Notice)

Photographs containing children are sensitive personal information under laws such as COPPA. Keepsake is framed as an adult-created private family keepsake rather than a child-directed service, and does not ask children to create independent accounts. **If you adapt Keepsake into a public or commercial service, seek independent legal review before launch.**
