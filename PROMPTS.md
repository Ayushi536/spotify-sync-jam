# 🎵 Music Sources & Licensing

SyncJam uses original demo compositions, optional Jamendo search results, and user-uploaded tracks. Check the applicable licence and attribution requirements before sharing or deploying audio.

## Track sources

| Source | Playback, attribution, and licence details |
|---|---|
| **JamRoom Originals**<br>45 tracks | 36-second original synthesized compositions generated locally by `backend/src/demoAudio.js`. The demos span Pop, Bollywood-inspired, Indie pop, Dance pop, and Hip-hop instrumental styles. They are instrumental demos—not commercial recordings or vocals. Licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each catalog item stores the licence link, source attribution, and generated cover art. |
| **Jamendo search** | When `JAMENDO_CLIENT_ID` is configured, full-length tracks are streamed through Jamendo. Each result links to its artist and track page for attribution and licence details. This integration is optional; no API key is bundled. |
| **Uploaded tracks** | Uploaders must have permission to share each recording and provide its licence. Deployments need persistent storage if uploads should survive restarts. |

## Jamendo references

- [Jamendo API documentation](https://developer.jamendo.com/v3.0/tracks)
- [Jamendo API terms of use](https://devportal.jamendo.com/api_terms_of_use)

Jamendo’s terms require creator/provider attribution and a direct backlink for each track. The default API terms limit use to non-commercial projects. Check each track’s own licence, and use a separately licensed source for commercial deployments.