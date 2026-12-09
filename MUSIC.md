# Music sources and licences

| Track source                  | Playback and attribution                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JamRoom Originals (45 tracks) | 36-second original synthesized compositions generated locally by `backend/src/demoAudio.js`, across Pop, Bollywood-inspired, Indie pop, Dance pop, and Hip-hop instrumental. Licensed CC0 1.0; each catalog item stores the license link, source attribution, and generated cover art. They are instrumental demos, not commercial recordings or vocals. |
| Jamendo search                | Full-length tracks streamed through Jamendo when `JAMENDO_CLIENT_ID` is configured. Each result links to its artist/track page for attribution and licence details. This integration is optional; no API key is bundled.                                                                                                                                 |
| Uploaded tracks               | The uploader must have permission to share the recording and enter its licence. The deployment must provide persistent storage if uploads need to survive restarts.                                                                                                                                                                                      |

Jamendo API docs: https://developer.jamendo.com/v3.0/tracks
Jamendo API terms: https://devportal.jamendo.com/api_terms_of_use

Jamendo terms require creator/provider attribution and a direct backlink per track. The default API terms limit use to non-commercial projects. Verify each track's own licence; use a separately licensed source for commercial deployment.
