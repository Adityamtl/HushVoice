# HushVoice call service

HushVoice lets someone who lost their voice box talk on the phone again, in their own voice, without making a sound.

The call service connects the silent-speech pipeline to a real phone call: the speaker's locked words are spoken into the call in a cloned voice, and the other party's speech is transcribed into the captions and conversation context.

```mermaid
flowchart LR
    C["Caller's phone"] <-- "call audio" --> T["Twilio"]
    T -- "mu-law 8 kHz" --> M["/media websocket"]
    M -- "mu-law 8 kHz, no conversion" --> I["Cartesia Ink<br/>ink-2, turn detection"]
    I -- "partner.text" --> B(("bus"))
    B -- "voice.say, emotion" --> V["Cartesia Sonic 3.6<br/>voice clone"]
    V -- "mu-law 8 kHz, streamed" --> M
    M --> T
```

## Cartesia features used

| Feature | Role in HushVoice |
| --- | --- |
| **Instant Voice Clone** | Speaks in the speaker's own cloned voice, built from a short recording. |
| **Sonic 3.6 over the WebSocket, continuations** | One context per sentence. Locked words are pushed as natural phrases (`continue: true`, one flush each, no server buffer): at the speaker's pauses or every ~4 words, so speech starts while the speaker is still mouthing. Sonic pads each flush with ~0.5 s of silence; it is trimmed to a natural pause (`call/audio.py`). |
| **`generation_config` + inline tags** | At sentence start, facial expression selects `emotion` (neutral, happy, sad, surprised), mouthing pace sets `speed`, and effort sets `volume`. Sonic keeps a context's settings, so mid-sentence changes go inline as `<emotion value/>`, `<speed ratio/>` or `<volume ratio/>`. |
| **`pcm_s16le` 8 kHz output** (phrases; `pcm_mulaw` with `CARTESIA_PACED=0`) | Phone rate, so no resampling; linear so each phrase can be trimmed as it streams, then encoded to Twilio's mu-law here. |
| **Ink (ink-2) with turn detection** | Transcribes the caller from the call audio (also `pcm_mulaw` 8 kHz) into live captions and Claude's context. |

## Setup

1. Environment (in `$RECLAIM_WORKDIR`, the folder that holds the virtualenvs and data):
   `uv venv --python 3.11 "$RECLAIM_WORKDIR/venv-call" && uv pip install --python "$RECLAIM_WORKDIR/venv-call/bin/python" -r requirements-call.txt`
2. Keys: copy `call/.env.example` to `call/keys.env`, then fill in `ANTHROPIC_API_KEY`, `CARTESIA_API_KEY`,
   `CARTESIA_VOICE_ID` (or create it with `python -m call.clone_voice sample.wav --write`), the Twilio account SID,
   auth token and number. `demo.launch` needs all six; standalone `call.server` only needs the Cartesia and Twilio ones.
3. Public HTTPS tunnel to `PORT` (default 8787), e.g. `cloudflared tunnel --url http://127.0.0.1:8787` or ngrok;
   put its host in `PUBLIC_HOST`.
4. Run:
   - Outbound call: `venv-call/bin/python -m call.server --dial +14155550142`
   - Inbound call: point the number's voice webhook at `https://PUBLIC_HOST/twiml` (POST), then
     `venv-call/bin/python -m call.server`
5. Tests (no network, fake Cartesia and Twilio): `venv-call/bin/python -m pytest tests/call -q` (the root `pytest.ini` sets
   `asyncio_mode = auto`).

## Bus

ZeroMQ over TCP on the loopback (no `ipc://`, which Windows lacks). Each variable in `call/keys.env` or the
environment overrides its address.

| Address | Bound by | Used for |
| --- | --- | --- |
| `tcp://127.0.0.1:5556` (`RECLAIM_CAM_PUB`) | camera reader (`lipread.run`) | `cam.tick`: only its `emotion` |
| `tcp://127.0.0.1:5557` (`RECLAIM_DEC_PUB`) | decoder | `voice.say`: `utt_id`, `words`, `final`, `pace`, `effort`, `offset`; `dec.hyp`: whether a word is being mouthed now (`mouthing`; older decoder: `unlocked`), so a phrase ends on a pause |
| `tcp://127.0.0.1:5559` (`RECLAIM_CALL_PUB`) | this service | publishes `partner.text`, `timing.voice`, `call.state` |

Times on the bus are `time.perf_counter()`.

## Operational notes

- Use voices only with the speaker's permission; a voice clone is tied to a person's identity.
- Keys stay in `call/keys.env` (git-ignored); nothing calls Cartesia from a browser.
- Only Twilio can reach the call audio: the media websocket path holds a random token that appears only in TwiML,
  and `/twiml` answers only requests with a valid `X-Twilio-Signature`.
- The voice speaks only words the decoder locked; when it isn't sure, the screen says "Please repeat" instead of guessing.
- One call at a time.
- If streaming fails even after a reconnect, those words are spoken with one whole-sentence request at the end of the
  sentence; that path adds ~1-2 s.
- Noisy rooms: the gate passes only audio near the caller's speaking level; if the caller gets quieter, the gate
  follows within a few seconds (`NOISE_GATE=0` turns it off). Ink is given keyterms (`keyterm`: HushVoice, Cartesia,
  Claude, ...) and a turn-start threshold (`INK_TURN_START`, default 0.8).
- The caller's speech is transcribed but is not barge-in aware: the synthesized voice is not cut off if the caller
  talks over it.
- Phrases (default): first sound starts while the speaker is still mouthing. `CARTESIA_PACED=0` returns to the older
  buffered behaviour (`CARTESIA_MAX_BUFFER_MS`, `CARTESIA_PHRASE_WORDS`).
- Each phrase publishes `timing.voice` `{stage: 'voice_phrase', words, ms, emotion, speed, volume}`.
- Pace and effort are relative to the speaker's normal (1.0 = normal, as `svr/live.py` computes effort): speed = pace, volume =
  effort, clamped to Sonic's 0.6-1.5 and 0.5-2.0.
- Emotion comes from the camera's face label; below 0.5 confidence the voice stays neutral.
