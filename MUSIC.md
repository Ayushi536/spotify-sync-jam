# Music sources and licences

| Track source | Playback and attribution |
|---|---|
| Mango Sky, Daylight Drive, Sunday Chai, Golden Hour Pop, Bright Side | Five original, 36-second synthesized tracks generated locally by `backend/src/demoAudio.js`; CC0. They are mood demos, not recordings of commercial songs. |
| Jamendo search | Full-length tracks streamed through Jamendo when `JAMENDO_CLIENT_ID` is configured. Each result links to its artist/track page for attribution and licence details. |
| Uploaded tracks | The uploader must have permission to share the recording and enter its licence. |

Jamendo API docs: https://developer.jamendo.com/v3.0/tracks
Jamendo API terms: https://devportal.jamendo.com/api_terms_of_use

Jamendo terms require creator/provider attribution and a direct backlink per track. The default API terms limit use to non-commercial projects. Verify each track's own licence; use a separately licensed source for commercial deployment.
